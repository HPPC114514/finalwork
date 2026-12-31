import type { User } from '../lib/auth';
import { getSemesterConfig, isWithinOpenTime, type SectionTime } from '../lib/config';
import {
  ApiError,
  type Issue,
  ok,
  queryInt,
  queryString,
  readInt,
  readJsonBody,
  readString,
  throwIfIssues,
} from '../lib/http';
import {
  computeReservationWindow,
  dateDiffDays,
  deriveReservationState,
  formatShanghaiHHMM,
  isValidDateString,
  MAX_RESERVE_DAYS_AHEAD,
  parseShanghaiDateTimeMs,
  shanghaiToday,
  weekdayOfDate,
} from '../lib/reservation-time';
import { releaseExpiredReservations } from '../lib/reservations';
import type { Router } from '../lib/router';
import { ensurePublicData } from '../seed';

interface ReservationJoinRow {
  id: string;
  user_id: string;
  classroom_id: string;
  building_name: string;
  room_number: string;
  floor: number;
  reserve_date: string;
  start_section: number;
  end_section: number;
  seat_no: number;
  status: string;
  start_at: string;
  end_at: string;
  checkin_open_at: string;
  checkin_deadline_at: string;
  checked_in_at: string | null;
  cancelled_at: string | null;
  released_at: string | null;
  created_at: string;
}

interface ClassroomDetailRow {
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
}

const SELECT_RESERVATION = `SELECT r.id, r.user_id, r.classroom_id, b.name AS building_name,
  c.room_number, c.floor, r.reserve_date, r.start_section, r.end_section, r.seat_no,
  r.status, r.start_at, r.end_at, r.checkin_open_at, r.checkin_deadline_at,
  r.checked_in_at, r.cancelled_at, r.released_at, r.created_at
  FROM seat_reservations r
  JOIN classrooms c ON c.id = r.classroom_id
  JOIN buildings b ON b.id = c.building_id`;

function requireSignedIn(user: User): void {
  if (user.isDemo) {
    throw new ApiError(401, 'AUTH_REQUIRED', '请先登录个人账号后预约座位');
  }
}

function assertReserveDate(dateStr: string, nowMs: number): void {
  if (!isValidDateString(dateStr)) {
    throw new ApiError(400, 'BAD_REQUEST', '预约日期格式须为 YYYY-MM-DD');
  }
  const today = shanghaiToday(nowMs);
  const diff = dateDiffDays(today, dateStr);
  if (diff < 0 || diff > MAX_RESERVE_DAYS_AHEAD) {
    throw new ApiError(400, 'BAD_REQUEST', `仅支持预约今天起 ${MAX_RESERVE_DAYS_AHEAD + 1} 天内的座位`);
  }
}

function sectionBounds(sections: SectionTime[], startSection: number, endSection: number) {
  const start = sections[startSection - 1]?.start ?? '';
  const end = sections[endSection - 1]?.end ?? '';
  return { slotStart: start, slotEnd: end };
}

function mapReservation(row: ReservationJoinRow, sections: SectionTime[], nowMs: number) {
  const { slotStart, slotEnd } = sectionBounds(sections, row.start_section, row.end_section);
  const state = deriveReservationState(row, nowMs);
  return {
    id: row.id,
    classroomId: row.classroom_id,
    buildingName: row.building_name,
    roomNumber: row.room_number,
    floor: row.floor,
    reserveDate: row.reserve_date,
    weekday: weekdayOfDate(row.reserve_date),
    startSection: row.start_section,
    endSection: row.end_section,
    slotStart,
    slotEnd,
    seatNo: row.seat_no,
    status: row.status,
    displayStatus: state.displayStatus,
    startAt: row.start_at,
    endAt: row.end_at,
    checkinOpenAt: row.checkin_open_at,
    checkinDeadlineAt: row.checkin_deadline_at,
    checkedInAt: row.checked_in_at,
    cancelledAt: row.cancelled_at,
    releasedAt: row.released_at,
    createdAt: row.created_at,
    canCheckIn: state.canCheckIn,
    canCancel: state.canCancel,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('UNIQUE constraint failed') || message.includes('SQLITE_CONSTRAINT_UNIQUE');
}

export function registerReservationRoutes(router: Router): void {
  router.get('/api/classrooms/:id/seats', async ({ env, url, params, user }) => {
    await ensurePublicData(env);
    const config = await getSemesterConfig(env);
    const maxSection = config.sections.length;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const date = queryString(url, 'date') ?? shanghaiToday(nowMs);
    assertReserveDate(date, nowMs);

    const startSection = queryInt(url, 'startSection', { min: 1, max: maxSection });
    const endSection = queryInt(url, 'endSection', { min: 1, max: maxSection });
    if (startSection === null || endSection === null) {
      throw new ApiError(400, 'BAD_REQUEST', '缺少参数 startSection 或 endSection');
    }
    if (startSection > endSection) {
      throw new ApiError(400, 'BAD_REQUEST', '参数 startSection 不能大于 endSection');
    }

    await releaseExpiredReservations(env, nowIso);

    const classroom = await env.DB.prepare(
      `SELECT c.id, c.building_id, b.name AS building_name, c.floor, c.room_number,
        c.capacity, c.open_time, c.has_socket, c.distance_dorm, c.distance_library
       FROM classrooms c
       JOIN buildings b ON b.id = c.building_id
       WHERE c.id = ?`,
    )
      .bind(params.id)
      .first<ClassroomDetailRow>();
    if (!classroom) throw new ApiError(404, 'NOT_FOUND', '教室不存在');

    const weekday = weekdayOfDate(date);
    const { slotStart, slotEnd } = sectionBounds(config.sections, startSection, endSection);
    const slotEndMs = parseShanghaiDateTimeMs(date, slotEnd);
    const ended = !Number.isFinite(slotEndMs) || nowMs >= slotEndMs;

    const occupancy = await env.DB.prepare(
      'SELECT 1 AS hit FROM classroom_occupancy WHERE classroom_id = ? AND weekday = ? AND start_section <= ? AND end_section >= ? LIMIT 1',
    )
      .bind(classroom.id, weekday, endSection, startSection)
      .first<{ hit: number }>();

    let status: 'free' | 'occupied' | 'closed';
    if (!isWithinOpenTime(classroom.open_time, slotStart, slotEnd)) status = 'closed';
    else if (occupancy) status = 'occupied';
    else status = 'free';

    const slotRows = await env.DB.prepare(
      `SELECT DISTINCT seat_no FROM seat_reservation_slots
       WHERE classroom_id = ? AND reserve_date = ? AND section >= ? AND section <= ?
       ORDER BY seat_no`,
    )
      .bind(classroom.id, date, startSection, endSection)
      .all<{ seat_no: number }>();
    const occupiedSeats = slotRows.results.map((row) => row.seat_no);

    let myReservation: ReturnType<typeof mapReservation> | null = null;
    let mySlotConflict = false;
    if (!user.isDemo) {
      const mySlot = await env.DB.prepare(
        `SELECT reservation_id, classroom_id, seat_no FROM seat_reservation_slots
         WHERE user_id = ? AND reserve_date = ? AND section >= ? AND section <= ?
         LIMIT 1`,
      )
        .bind(user.id, date, startSection, endSection)
        .first<{ reservation_id: string; classroom_id: string; seat_no: number }>();

      if (mySlot) {
        if (mySlot.classroom_id === classroom.id) {
          const resRow = await env.DB.prepare(`${SELECT_RESERVATION} WHERE r.id = ?`)
            .bind(mySlot.reservation_id)
            .first<ReservationJoinRow>();
          if (resRow) myReservation = mapReservation(resRow, config.sections, nowMs);
        } else {
          mySlotConflict = true;
        }
      }
    }

    const availableSeats = status === 'free' && !ended ? Math.max(0, classroom.capacity - occupiedSeats.length) : 0;
    const canReserve = !user.isDemo && status === 'free' && !ended && !myReservation && !mySlotConflict;

    return ok({
      classroom: {
        id: classroom.id,
        buildingId: classroom.building_id,
        buildingName: classroom.building_name,
        floor: classroom.floor,
        roomNumber: classroom.room_number,
        capacity: classroom.capacity,
        openTime: classroom.open_time,
        hasSocket: classroom.has_socket === 1,
        distanceDorm: classroom.distance_dorm,
        distanceLibrary: classroom.distance_library,
      },
      date,
      weekday,
      startSection,
      endSection,
      slotStart,
      slotEnd,
      status,
      ended,
      capacity: classroom.capacity,
      occupiedSeats,
      availableSeats,
      mySeatNo: myReservation?.seatNo ?? null,
      myReservation,
      mySlotConflict,
      isDemo: user.isDemo,
      canReserve,
    });
  });

  router.get('/api/reservations', async ({ env, user }) => {
    if (user.isDemo) {
      return ok({ authenticated: false, items: [] });
    }
    const config = await getSemesterConfig(env);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    await releaseExpiredReservations(env, nowIso);

    const rows = await env.DB.prepare(
      `${SELECT_RESERVATION}
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC
       LIMIT 50`,
    )
      .bind(user.id)
      .all<ReservationJoinRow>();

    return ok({
      authenticated: true,
      items: rows.results.map((row) => mapReservation(row, config.sections, nowMs)),
    });
  });

  router.post('/api/reservations', async ({ request, env, user }) => {
    requireSignedIn(user);
    await ensurePublicData(env);
    const config = await getSemesterConfig(env);
    const maxSection = config.sections.length;
    const body = await readJsonBody(request);
    const issues: Issue[] = [];

    const classroomId = readString(body, 'classroomId', issues, { required: true, max: 100, label: '教室' });
    const reserveDate = readString(body, 'date', issues, { required: true, max: 10, label: '预约日期' });
    const startSection = readInt(body, 'startSection', issues, {
      required: true,
      min: 1,
      max: maxSection,
      label: '起始节次',
    });
    const endSection = readInt(body, 'endSection', issues, {
      required: true,
      min: 1,
      max: maxSection,
      label: '结束节次',
    });
    const seatNo = readInt(body, 'seatNo', issues, { required: true, min: 1, max: 1000, label: '座位号' });
    if (startSection !== null && endSection !== null && startSection > endSection) {
      issues.push({ field: 'endSection', message: '结束节次不能小于起始节次' });
    }
    throwIfIssues(issues);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    assertReserveDate(reserveDate as string, nowMs);

    const classroom = await env.DB.prepare('SELECT id, capacity, open_time FROM classrooms WHERE id = ?')
      .bind(classroomId)
      .first<{ id: string; capacity: number; open_time: string }>();
    if (!classroom) throw new ApiError(404, 'NOT_FOUND', '教室不存在');
    if ((seatNo as number) > classroom.capacity) {
      throw new ApiError(400, 'VALIDATION_ERROR', `座位号不能超过该教室容量（${classroom.capacity}）`);
    }

    const { slotStart, slotEnd } = sectionBounds(config.sections, startSection as number, endSection as number);
    if (!isWithinOpenTime(classroom.open_time, slotStart, slotEnd)) {
      throw new ApiError(409, 'CLASSROOM_CLOSED', '所选时段超出教室开放时间');
    }

    const window = computeReservationWindow(reserveDate as string, slotStart, slotEnd, nowMs);
    if (window.ended) {
      throw new ApiError(409, 'SLOT_ENDED', '所选时段已结束，无法预约');
    }

    const weekday = weekdayOfDate(reserveDate as string);
    const occupancy = await env.DB.prepare(
      'SELECT 1 AS hit FROM classroom_occupancy WHERE classroom_id = ? AND weekday = ? AND start_section <= ? AND end_section >= ? LIMIT 1',
    )
      .bind(classroom.id, weekday, endSection, startSection)
      .first<{ hit: number }>();
    if (occupancy) {
      throw new ApiError(409, 'CLASSROOM_OCCUPIED', '所选时段该教室有课程占用，无法预约');
    }

    await releaseExpiredReservations(env, nowIso);

    const reservationId = crypto.randomUUID();
    const statements: D1PreparedStatement[] = [
      env.DB.prepare(
        `INSERT INTO seat_reservations (
           id, user_id, classroom_id, reserve_date, start_section, end_section, seat_no,
           status, start_at, end_at, checkin_open_at, checkin_deadline_at, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)`,
      ).bind(
        reservationId,
        user.id,
        classroom.id,
        reserveDate,
        startSection,
        endSection,
        seatNo,
        window.startAt,
        window.endAt,
        window.checkinOpenAt,
        window.checkinDeadlineAt,
        nowIso,
      ),
    ];

    for (let sec = startSection as number; sec <= (endSection as number); sec++) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO seat_reservation_slots (
             reservation_id, classroom_id, reserve_date, section, seat_no, user_id
           ) VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(reservationId, classroom.id, reserveDate, sec, seatNo, user.id),
      );
    }

    try {
      await env.DB.batch(statements);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const selfConflict = await env.DB.prepare(
          `SELECT 1 AS hit FROM seat_reservation_slots
           WHERE user_id = ? AND reserve_date = ? AND section >= ? AND section <= ?
           LIMIT 1`,
        )
          .bind(user.id, reserveDate, startSection, endSection)
          .first<{ hit: number }>();
        if (selfConflict) {
          throw new ApiError(409, 'RESERVATION_USER_CONFLICT', '你在该时段已有座位预约，同一时段不能重复占座');
        }
        throw new ApiError(409, 'SEAT_TAKEN', '该座位刚被其他同学预约，请更换座位');
      }
      throw error;
    }

    const created = await env.DB.prepare(`${SELECT_RESERVATION} WHERE r.id = ?`)
      .bind(reservationId)
      .first<ReservationJoinRow>();
    if (!created) throw new ApiError(500, 'INTERNAL_ERROR', '创建预约失败');
    return ok(mapReservation(created, config.sections, nowMs), 201);
  });

  router.post('/api/reservations/:id/checkin', async ({ env, params, user }) => {
    requireSignedIn(user);
    const config = await getSemesterConfig(env);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    await releaseExpiredReservations(env, nowIso);

    const existing = await env.DB.prepare(`${SELECT_RESERVATION} WHERE r.id = ?`)
      .bind(params.id)
      .first<ReservationJoinRow>();
    if (!existing) throw new ApiError(404, 'NOT_FOUND', '预约记录不存在');
    if (existing.user_id !== user.id) throw new ApiError(403, 'FORBIDDEN', '无权操作他人预约');

    if (existing.status === 'checked_in') {
      if (nowMs >= Date.parse(existing.end_at)) {
        throw new ApiError(409, 'SLOT_ENDED', '该预约已结束');
      }
      return ok(mapReservation(existing, config.sections, nowMs));
    }
    if (existing.status === 'cancelled') {
      throw new ApiError(409, 'RESERVATION_CANCELLED', '该预约已取消');
    }
    if (existing.status === 'expired' || nowMs >= Date.parse(existing.checkin_deadline_at)) {
      throw new ApiError(409, 'RESERVATION_EXPIRED', '已超过签到截止时间，座位已自动释放');
    }
    if (nowMs < Date.parse(existing.checkin_open_at)) {
      throw new ApiError(
        400,
        'CHECKIN_NOT_OPEN',
        `尚未到签到时间，请于 ${formatShanghaiHHMM(existing.checkin_open_at)} 后签到`,
      );
    }

    const updated = await env.DB.prepare(
      `UPDATE seat_reservations
       SET status = 'checked_in', checked_in_at = ?
       WHERE id = ? AND user_id = ? AND status = 'pending' AND checkin_deadline_at > ?`,
    )
      .bind(nowIso, params.id, user.id, nowIso)
      .run();

    if (updated.meta.changes !== 1) {
      await releaseExpiredReservations(env, nowIso);
      throw new ApiError(409, 'RESERVATION_EXPIRED', '签到失败，预约状态已变更或已超时释放');
    }

    const row = await env.DB.prepare(`${SELECT_RESERVATION} WHERE r.id = ?`)
      .bind(params.id)
      .first<ReservationJoinRow>();
    return ok(mapReservation(row as ReservationJoinRow, config.sections, nowMs));
  });

  router.delete('/api/reservations/:id', async ({ env, params, user }) => {
    requireSignedIn(user);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    await releaseExpiredReservations(env, nowIso);

    const existing = await env.DB.prepare(
      'SELECT id, user_id, status, end_at FROM seat_reservations WHERE id = ?',
    )
      .bind(params.id)
      .first<{ id: string; user_id: string; status: string; end_at: string }>();
    if (!existing) throw new ApiError(404, 'NOT_FOUND', '预约记录不存在');
    if (existing.user_id !== user.id) throw new ApiError(403, 'FORBIDDEN', '无权取消他人预约');
    if ((existing.status !== 'pending' && existing.status !== 'checked_in') || nowMs >= Date.parse(existing.end_at)) {
      throw new ApiError(409, 'CONFLICT', '当前预约状态不可取消');
    }

    await env.DB.batch([
      env.DB.prepare('DELETE FROM seat_reservation_slots WHERE reservation_id = ?').bind(params.id),
      env.DB.prepare(
        `UPDATE seat_reservations
         SET status = 'cancelled', cancelled_at = ?
         WHERE id = ? AND user_id = ? AND status IN ('pending', 'checked_in')`,
      ).bind(nowIso, params.id, user.id),
    ]);

    return ok({ id: params.id, cancelled: true });
  });
}
