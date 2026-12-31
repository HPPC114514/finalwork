import { currentWeekday, getSemesterConfig, isWithinOpenTime } from '../lib/config';
import { ApiError, ok, queryBool, queryInt, queryString, readPagination } from '../lib/http';
import { isValidDateString } from '../lib/reservation-time';
import { getReservedSeatCounts, releaseExpiredReservations } from '../lib/reservations';
import type { Router } from '../lib/router';
import { ensurePublicData } from '../seed';

const SORTS = ['capacity', 'distanceDorm', 'distanceLibrary'] as const;
type SortKey = (typeof SORTS)[number];
type SlotStatus = 'free' | 'occupied' | 'closed' | null;

interface ClassroomRow {
  id: string;
  building_id: string;
  building_name: string;
  floor: number;
  room_number: string;
  capacity: number;
  open_time: string;
  has_socket: number;
  distance_dorm: number;
  distance_library: number;
  favorited: number;
}

interface OccupancyRow {
  classroom_id: string;
  start_section: number;
  end_section: number;
  title: string | null;
}

// 列表与占用详情共用同一投影：都按当前账号左连接教室收藏，避免两处列集合漂移
const SELECT_CLASSROOM = `SELECT c.id, c.building_id, b.name AS building_name, c.floor, c.room_number, c.capacity,
  c.open_time, c.has_socket, c.distance_dorm, c.distance_library,
  CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END AS favorited
  FROM classrooms c
  JOIN buildings b ON b.id = c.building_id
  LEFT JOIN favorites f ON f.user_id = ? AND f.target_type = 'classroom' AND f.target_id = c.id`;

function mapClassroom(row: ClassroomRow, status: SlotStatus, reservedSeats = 0) {
  const availableSeats = status === 'free' || status === null ? Math.max(0, row.capacity - reservedSeats) : 0;
  return {
    id: row.id,
    buildingId: row.building_id,
    buildingName: row.building_name,
    floor: row.floor,
    roomNumber: row.room_number,
    capacity: row.capacity,
    openTime: row.open_time,
    hasSocket: row.has_socket === 1,
    distanceDorm: row.distance_dorm,
    distanceLibrary: row.distance_library,
    favorited: row.favorited === 1,
    status,
    reservedSeats,
    availableSeats,
  };
}

export function registerClassroomRoutes(router: Router): void {
  router.get('/api/buildings', async ({ env }) => {
    await ensurePublicData(env);
    const rows = await env.DB.prepare('SELECT id, name, sort_order FROM buildings ORDER BY sort_order, name').all<{
      id: string;
      name: string;
      sort_order: number;
    }>();
    return ok(rows.results.map((row) => ({ id: row.id, name: row.name, sortOrder: row.sort_order })));
  });

  router.get('/api/classrooms', async ({ env, url, user }) => {
    await ensurePublicData(env);
    const config = await getSemesterConfig(env);
    const maxSection = config.sections.length;
    const weekday = queryInt(url, 'weekday', { min: 1, max: 7 });
    const startSection = queryInt(url, 'startSection', { min: 1, max: maxSection });
    const endSection = queryInt(url, 'endSection', { min: 1, max: maxSection });
    const date = queryString(url, 'date');
    if (date !== null && !isValidDateString(date)) {
      throw new ApiError(400, 'BAD_REQUEST', '参数 date 格式须为 YYYY-MM-DD');
    }
    const buildingId = queryString(url, 'buildingId');
    const hasSocket = queryBool(url, 'hasSocket');
    const keyword = queryString(url, 'q');
    const sort = (queryString(url, 'sort') ?? 'capacity') as SortKey;
    if (!SORTS.includes(sort)) {
      throw new ApiError(400, 'BAD_REQUEST', `参数 sort 只能是 ${SORTS.join(' / ')} 之一`);
    }
    const onlyFree = url.searchParams.get('onlyFree') === null ? true : queryBool(url, 'onlyFree');
    const { page, pageSize, offset } = readPagination(url);

    const hasSlot = weekday !== null && startSection !== null && endSection !== null;
    if (!hasSlot && (weekday !== null || startSection !== null || endSection !== null)) {
      throw new ApiError(400, 'BAD_REQUEST', '时段筛选需同时提供 weekday、startSection 与 endSection');
    }
    if (hasSlot && (startSection as number) > (endSection as number)) {
      throw new ApiError(400, 'BAD_REQUEST', '参数 startSection 不能大于 endSection');
    }

    const where: string[] = [];
    const binds: unknown[] = [];
    if (buildingId) {
      where.push('c.building_id = ?');
      binds.push(buildingId);
    }
    if (hasSocket) where.push('c.has_socket = 1');
    if (keyword) {
      where.push('c.room_number LIKE ?');
      binds.push(`%${keyword}%`);
    }
    if (hasSlot && onlyFree) {
      where.push(
        `NOT EXISTS (
           SELECT 1 FROM classroom_occupancy o
           WHERE o.classroom_id = c.id AND o.weekday = ? AND o.start_section <= ? AND o.end_section >= ?
         )`,
      );
      binds.push(weekday, endSection, startSection);
    }

    const rows = await env.DB.prepare(
      `${SELECT_CLASSROOM}
       ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}`,
    )
      .bind(user.id, ...binds)
      .all<ClassroomRow>();

    const occupied = new Set<string>();
    if (hasSlot) {
      const occupancy = await env.DB.prepare(
        'SELECT classroom_id FROM classroom_occupancy WHERE weekday = ? AND start_section <= ? AND end_section >= ?',
      )
        .bind(weekday, endSection, startSection)
        .all<{ classroom_id: string }>();
      for (const row of occupancy.results) occupied.add(row.classroom_id);
    }

    const slotStart = hasSlot ? config.sections[(startSection as number) - 1].start : null;
    const slotEnd = hasSlot ? config.sections[(endSection as number) - 1].end : null;

    let reservedCounts = new Map<string, number>();
    if (hasSlot && date !== null) {
      await releaseExpiredReservations(env);
      reservedCounts = await getReservedSeatCounts(env, date, startSection as number, endSection as number);
    }

    const items: ReturnType<typeof mapClassroom>[] = [];
    for (const row of rows.results) {
      let status: SlotStatus = null;
      if (hasSlot && slotStart && slotEnd) {
        if (!isWithinOpenTime(row.open_time, slotStart, slotEnd)) status = 'closed';
        else status = occupied.has(row.id) ? 'occupied' : 'free';
        if (onlyFree && status !== 'free') continue;
      }
      items.push(mapClassroom(row, status, reservedCounts.get(row.id) ?? 0));
    }

    const comparators: Record<SortKey, (left: (typeof items)[number], right: (typeof items)[number]) => number> = {
      capacity: (left, right) => right.capacity - left.capacity,
      distanceDorm: (left, right) => left.distanceDorm - right.distanceDorm,
      distanceLibrary: (left, right) => left.distanceLibrary - right.distanceLibrary,
    };
    items.sort(
      (left, right) => Number(right.favorited) - Number(left.favorited) || comparators[sort](left, right),
    );

    return ok({ items: items.slice(offset, offset + pageSize), total: items.length, page, pageSize });
  });

  router.get('/api/classrooms/:id/occupancy', async ({ env, url, params, user }) => {
    await ensurePublicData(env);
    const config = await getSemesterConfig(env);
    const classroom = await env.DB.prepare(`${SELECT_CLASSROOM} WHERE c.id = ?`)
      .bind(user.id, params.id)
      .first<ClassroomRow>();
    if (!classroom) throw new ApiError(404, 'NOT_FOUND', '教室不存在');

    const weekday = queryInt(url, 'weekday', { min: 1, max: 7 }) ?? currentWeekday();
    const occupancy = await env.DB.prepare(
      'SELECT classroom_id, start_section, end_section, title FROM classroom_occupancy WHERE classroom_id = ? AND weekday = ? ORDER BY start_section',
    )
      .bind(params.id, weekday)
      .all<OccupancyRow>();

    const sections = config.sections.map((section) => {
      const hit = occupancy.results.find(
        (item) => item.start_section <= section.section && item.end_section >= section.section,
      );
      const open = isWithinOpenTime(classroom.open_time, section.start, section.end);
      return {
        section: section.section,
        start: section.start,
        end: section.end,
        status: !open ? 'closed' : hit ? 'occupied' : 'free',
        title: hit?.title ?? null,
      };
    });

    return ok({ classroom: mapClassroom(classroom, null), weekday, sections });
  });
}
