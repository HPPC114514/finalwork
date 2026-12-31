import {
  adminSessionCookie,
  clearAdminSessionCookie,
  getAdminAuthState,
  getAdminSecret,
  requireAdmin,
  signAdminToken,
  verifyAdminSecret,
} from '../lib/admin';
import { DEMO_USER_ID } from '../lib/auth';
import { CONFIG_KEY, DEFAULT_CONFIG, getSemesterConfig, type SectionTime, type SemesterConfig } from '../lib/config';
import {
  ApiError,
  type Issue,
  ok,
  queryString,
  readEnum,
  readInt,
  readJsonBody,
  readPagination,
  readString,
  throwIfIssues,
} from '../lib/http';
import { type BookRow, countOf, mapBook } from '../lib/records';
import { releaseExpiredReservations } from '../lib/reservations';
import type { Router } from '../lib/router';
import { BOOK_STATUSES, MARKET_CATEGORIES } from '../lib/validators';
import { ensurePublicData } from '../seed';
import { resetUserData } from './backup';
import { deleteBookRecord } from './books';
import { deleteCover } from './uploads';

const STATUS_FILTERS = ['all', ...BOOK_STATUSES] as const;
const CATEGORY_FILTERS = ['all', ...MARKET_CATEGORIES] as const;
const RESET_MODES = ['empty', 'sample'] as const;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const OPEN_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;

async function findBuilding(env: Env, id: string): Promise<{ id: string; name: string }> {
  const building = await env.DB.prepare('SELECT id, name FROM buildings WHERE id = ?')
    .bind(id)
    .first<{ id: string; name: string }>();
  if (!building) throw new ApiError(404, 'NOT_FOUND', '所属教学楼不存在');
  return building;
}

function parseSemesterConfig(body: Record<string, unknown>): SemesterConfig {
  const issues: Issue[] = [];
  const currentWeek = readInt(body, 'currentWeek', issues, { required: true, min: 1, max: 20, label: '当前周次' });
  const rawSections = body.sections;
  const sections: SectionTime[] = [];

  if (!Array.isArray(rawSections) || rawSections.length === 0 || rawSections.length > 20) {
    issues.push({ field: 'sections', message: '作息节次需为 1～20 项的数组' });
  } else {
    rawSections.forEach((item, index) => {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        issues.push({ field: `sections[${index}]`, message: '节次条目必须是对象' });
        return;
      }
      const entry = item as Record<string, unknown>;
      const start = typeof entry.start === 'string' ? entry.start.trim() : '';
      const end = typeof entry.end === 'string' ? entry.end.trim() : '';
      if (!TIME_PATTERN.test(start)) {
        issues.push({ field: `sections[${index}].start`, message: '开始时间格式须为 HH:MM' });
      }
      if (!TIME_PATTERN.test(end)) {
        issues.push({ field: `sections[${index}].end`, message: '结束时间格式须为 HH:MM' });
      }
      if (TIME_PATTERN.test(start) && TIME_PATTERN.test(end) && start >= end) {
        issues.push({ field: `sections[${index}]`, message: '开始时间必须早于结束时间' });
      }
      const prev = sections[sections.length - 1];
      if (prev && TIME_PATTERN.test(start) && prev.end > start) {
        issues.push({ field: `sections[${index}].start`, message: '相邻节次时间不得重叠或倒序' });
      }
      sections.push({ section: index + 1, start, end });
    });
  }

  throwIfIssues(issues);
  return { currentWeek: currentWeek as number, sections };
}

interface ClassroomInput {
  buildingId: string;
  floor: number;
  roomNumber: string;
  capacity: number;
  openTime: string;
  hasSocket: boolean;
  distanceDorm: number;
  distanceLibrary: number;
}

function readClassroomInput(body: Record<string, unknown>): ClassroomInput {
  const issues: Issue[] = [];
  const buildingId = readString(body, 'buildingId', issues, { required: true, max: 100, label: '教学楼' });
  const floor = readInt(body, 'floor', issues, { required: true, min: 1, max: 30, label: '楼层' });
  const roomNumber = readString(body, 'roomNumber', issues, { required: true, max: 20, label: '教室号' });
  const capacity = readInt(body, 'capacity', issues, { required: true, min: 1, max: 1000, label: '座位数' });
  const openTime = readString(body, 'openTime', issues, { required: true, max: 11, label: '开放时间' });
  if (openTime !== null) {
    const match = OPEN_TIME_PATTERN.exec(openTime);
    if (!match) {
      issues.push({ field: 'openTime', message: '开放时间格式须为 HH:MM-HH:MM' });
    } else {
      const [start, end] = openTime.split('-');
      if (start >= end) issues.push({ field: 'openTime', message: '开放开始时间必须早于结束时间' });
    }
  }
  const rawSocket = body.hasSocket;
  if (typeof rawSocket !== 'boolean') {
    issues.push({ field: 'hasSocket', message: 'hasSocket 必须是布尔值' });
  }
  const distanceDorm = readInt(body, 'distanceDorm', issues, {
    required: true,
    min: 0,
    max: 10000,
    label: '距宿舍距离',
  });
  const distanceLibrary = readInt(body, 'distanceLibrary', issues, {
    required: true,
    min: 0,
    max: 10000,
    label: '距图书馆距离',
  });
  throwIfIssues(issues);

  return {
    buildingId: buildingId as string,
    floor: floor as number,
    roomNumber: roomNumber as string,
    capacity: capacity as number,
    openTime: openTime as string,
    hasSocket: rawSocket as boolean,
    distanceDorm: distanceDorm as number,
    distanceLibrary: distanceLibrary as number,
  };
}

interface AdminClassroomRow {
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

function mapAdminClassroom(row: AdminClassroomRow) {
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
  };
}

export function registerAdminRoutes(router: Router): void {
  router.get('/api/admin/me', async ({ request, env }) => ok(await getAdminAuthState(request, env)));

  router.post('/api/admin/login', async ({ request, env, url }) => {
    const secret = getAdminSecret(env);
    if (!secret) {
      throw new ApiError(503, 'ADMIN_NOT_CONFIGURED', '未配置管理员密钥 ADMIN_SECRET，请先在 Cloudflare 控制台配置 Secret');
    }
    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    const submitted = readString(body, 'secret', issues, { required: true, max: 256, label: '管理员密钥' });
    throwIfIssues(issues);

    if (!(await verifyAdminSecret(submitted as string, secret))) {
      throw new ApiError(401, 'ADMIN_UNAUTHORIZED', '管理员密钥错误');
    }
    const token = await signAdminToken(secret);
    return ok({ authenticated: true }, 200, { 'set-cookie': adminSessionCookie(token, url) });
  });

  router.post('/api/admin/logout', ({ url }) =>
    ok({ loggedOut: true }, 200, { 'set-cookie': clearAdminSessionCookie(url) }),
  );

  router.get('/api/admin/overview', async ({ request, env }) => {
    await requireAdmin(request, env);
    await ensurePublicData(env);
    const nowIso = new Date().toISOString();
    await releaseExpiredReservations(env, nowIso);
    const [users, courses, books, onSale, sold, offShelf, buildings, classrooms, occupancy, activeReservations] =
      await env.DB.batch([
        env.DB.prepare('SELECT COUNT(*) AS total FROM users WHERE is_demo = 0'),
        env.DB.prepare('SELECT COUNT(*) AS total FROM courses'),
        env.DB.prepare('SELECT COUNT(*) AS total FROM books'),
        env.DB.prepare("SELECT COUNT(*) AS total FROM books WHERE status = 'on_sale'"),
        env.DB.prepare("SELECT COUNT(*) AS total FROM books WHERE status = 'sold'"),
        env.DB.prepare("SELECT COUNT(*) AS total FROM books WHERE status = 'off_shelf'"),
        env.DB.prepare('SELECT COUNT(*) AS total FROM buildings'),
        env.DB.prepare('SELECT COUNT(*) AS total FROM classrooms'),
        env.DB.prepare('SELECT COUNT(*) AS total FROM classroom_occupancy'),
        env.DB.prepare(
          "SELECT COUNT(*) AS total FROM seat_reservations WHERE status IN ('pending', 'checked_in') AND end_at > ?",
        ).bind(nowIso),
      ]);
    const storedConfig = await env.CONFIG.get(CONFIG_KEY, 'json');
    const config = await getSemesterConfig(env);
    return ok({
      stats: {
        users: countOf(users),
        courses: countOf(courses),
        books: countOf(books),
        booksOnSale: countOf(onSale),
        booksSold: countOf(sold),
        booksOffShelf: countOf(offShelf),
        buildings: countOf(buildings),
        classrooms: countOf(classrooms),
        occupancy: countOf(occupancy),
        activeReservations: countOf(activeReservations),
      },
      config,
      configCustomized: storedConfig !== null,
    });
  });

  router.put('/api/admin/config', async ({ request, env }) => {
    await requireAdmin(request, env);
    const body = await readJsonBody(request);
    const nextConfig = parseSemesterConfig(body);
    await env.CONFIG.put(CONFIG_KEY, JSON.stringify(nextConfig));
    return ok({ config: nextConfig, configCustomized: true });
  });

  router.delete('/api/admin/config', async ({ request, env }) => {
    await requireAdmin(request, env);
    await env.CONFIG.delete(CONFIG_KEY);
    return ok({ config: DEFAULT_CONFIG, configCustomized: false });
  });

  router.get('/api/admin/books', async ({ request, env, url }) => {
    await requireAdmin(request, env);
    const keyword = queryString(url, 'q');
    const category = queryString(url, 'category') ?? 'all';
    if (!(CATEGORY_FILTERS as readonly string[]).includes(category)) {
      throw new ApiError(400, 'BAD_REQUEST', `参数 category 只能是 ${CATEGORY_FILTERS.join(' / ')} 之一`);
    }
    const status = queryString(url, 'status') ?? 'all';
    if (!(STATUS_FILTERS as readonly string[]).includes(status)) {
      throw new ApiError(400, 'BAD_REQUEST', `参数 status 只能是 ${STATUS_FILTERS.join(' / ')} 之一`);
    }
    const { page, pageSize, offset } = readPagination(url);

    const where: string[] = [];
    const binds: unknown[] = [];
    if (category !== 'all') {
      where.push('b.category = ?');
      binds.push(category);
    }
    if (keyword) {
      where.push('(b.title LIKE ? OR b.author LIKE ? OR b.course_name LIKE ? OR u.username LIKE ?)');
      binds.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
    }
    if (status !== 'all') {
      where.push('b.status = ?');
      binds.push(status);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const fromSql = 'FROM books b JOIN users u ON u.id = b.user_id';
    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`)
      .bind(...binds)
      .first<{ total: number }>();
    const rows = await env.DB.prepare(
      `SELECT b.*, u.username AS publisher, u.display_name AS publisher_name,
        u.avatar_key AS publisher_avatar_key, 0 AS favorited
       ${fromSql} ${whereSql}
       ORDER BY b.created_at DESC
       LIMIT ? OFFSET ?`,
    )
      .bind(...binds, pageSize, offset)
      .all<BookRow>();
    return ok({
      items: rows.results.map(mapBook),
      total: totalRow?.total ?? 0,
      page,
      pageSize,
    });
  });

  router.patch('/api/admin/books/:id/status', async ({ request, env, params }) => {
    await requireAdmin(request, env);
    const existing = await env.DB.prepare(
      `SELECT b.*, u.username AS publisher, u.display_name AS publisher_name,
        u.avatar_key AS publisher_avatar_key, 0 AS favorited
       FROM books b JOIN users u ON u.id = b.user_id WHERE b.id = ?`,
    )
      .bind(params.id)
      .first<BookRow>();
    if (!existing) throw new ApiError(404, 'NOT_FOUND', '书目不存在');

    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    const status = readEnum(body, 'status', issues, BOOK_STATUSES, { required: true, label: '售卖状态' });
    throwIfIssues(issues);

    const now = new Date().toISOString();
    await env.DB.prepare('UPDATE books SET status = ?, updated_at = ? WHERE id = ?')
      .bind(status, now, params.id)
      .run();
    return ok(mapBook({ ...existing, status: status as string, updated_at: now }));
  });

  router.delete('/api/admin/books/:id', async ({ request, env, params }) => {
    await requireAdmin(request, env);
    const existing = await env.DB.prepare('SELECT id, cover_key FROM books WHERE id = ?')
      .bind(params.id)
      .first<{ id: string; cover_key: string | null }>();
    if (!existing) throw new ApiError(404, 'NOT_FOUND', '书目不存在');

    await deleteBookRecord(env, params.id, existing.cover_key);
    return ok({ id: params.id, deleted: true });
  });

  router.get('/api/admin/buildings', async ({ request, env }) => {
    await requireAdmin(request, env);
    await ensurePublicData(env);
    const rows = await env.DB.prepare(
      `SELECT b.id, b.name, b.sort_order,
        (SELECT COUNT(*) FROM classrooms c WHERE c.building_id = b.id) AS classroom_count
       FROM buildings b
       ORDER BY b.sort_order, b.name`,
    ).all<{ id: string; name: string; sort_order: number; classroom_count: number }>();
    return ok(
      rows.results.map((row) => ({
        id: row.id,
        name: row.name,
        sortOrder: row.sort_order,
        classroomCount: row.classroom_count,
      })),
    );
  });

  router.post('/api/admin/buildings', async ({ request, env }) => {
    await requireAdmin(request, env);
    await ensurePublicData(env);
    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    const name = readString(body, 'name', issues, { required: true, max: 40, label: '教学楼名称' });
    const sortOrder = readInt(body, 'sortOrder', issues, { min: 0, max: 999, label: '排序值' }) ?? 0;
    throwIfIssues(issues);

    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO buildings (id, name, sort_order) VALUES (?, ?, ?)')
      .bind(id, name, sortOrder)
      .run();
    return ok({ id, name, sortOrder, classroomCount: 0 }, 201);
  });

  router.delete('/api/admin/buildings/:id', async ({ request, env, params }) => {
    await requireAdmin(request, env);
    await ensurePublicData(env);
    const existing = await env.DB.prepare('SELECT id FROM buildings WHERE id = ?').bind(params.id).first();
    if (!existing) throw new ApiError(404, 'NOT_FOUND', '教学楼不存在');

    const countRow = await env.DB.prepare('SELECT COUNT(*) AS total FROM classrooms WHERE building_id = ?')
      .bind(params.id)
      .first<{ total: number }>();
    if ((countRow?.total ?? 0) > 0) {
      throw new ApiError(409, 'CONFLICT', '该教学楼下仍有教室，无法删除');
    }
    await env.DB.prepare('DELETE FROM buildings WHERE id = ?').bind(params.id).run();
    return ok({ id: params.id, deleted: true });
  });

  router.get('/api/admin/classrooms', async ({ request, env, url }) => {
    await requireAdmin(request, env);
    await ensurePublicData(env);
    const buildingId = queryString(url, 'buildingId');
    const keyword = queryString(url, 'q');

    const where: string[] = [];
    const binds: unknown[] = [];
    if (buildingId) {
      where.push('c.building_id = ?');
      binds.push(buildingId);
    }
    if (keyword) {
      where.push('c.room_number LIKE ?');
      binds.push(`%${keyword}%`);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await env.DB.prepare(
      `SELECT c.id, c.building_id, b.name AS building_name, c.floor, c.room_number,
        c.capacity, c.open_time, c.has_socket, c.distance_dorm, c.distance_library
       FROM classrooms c
       JOIN buildings b ON b.id = c.building_id
       ${whereSql}
       ORDER BY b.sort_order, b.name, c.floor, c.room_number`,
    )
      .bind(...binds)
      .all<AdminClassroomRow>();
    return ok(rows.results.map(mapAdminClassroom));
  });

  router.post('/api/admin/classrooms', async ({ request, env }) => {
    await requireAdmin(request, env);
    await ensurePublicData(env);
    const body = await readJsonBody(request);
    const input = readClassroomInput(body);
    const building = await findBuilding(env, input.buildingId);

    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO classrooms
         (id, building_id, floor, room_number, capacity, open_time, has_socket, distance_dorm, distance_library)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        input.buildingId,
        input.floor,
        input.roomNumber,
        input.capacity,
        input.openTime,
        input.hasSocket ? 1 : 0,
        input.distanceDorm,
        input.distanceLibrary,
      )
      .run();
    return ok({ id, ...input, buildingName: building.name }, 201);
  });

  router.put('/api/admin/classrooms/:id', async ({ request, env, params }) => {
    await requireAdmin(request, env);
    await ensurePublicData(env);
    const existing = await env.DB.prepare('SELECT id FROM classrooms WHERE id = ?').bind(params.id).first();
    if (!existing) throw new ApiError(404, 'NOT_FOUND', '教室不存在');

    const body = await readJsonBody(request);
    const input = readClassroomInput(body);
    const building = await findBuilding(env, input.buildingId);

    await releaseExpiredReservations(env);
    const maxSeatRow = await env.DB.prepare(
      'SELECT MAX(seat_no) AS max_seat FROM seat_reservation_slots WHERE classroom_id = ?',
    )
      .bind(params.id)
      .first<{ max_seat: number | null }>();
    if (maxSeatRow?.max_seat && input.capacity < maxSeatRow.max_seat) {
      throw new ApiError(
        409,
        'CONFLICT',
        `该教室仍有 ${maxSeatRow.max_seat} 号座位的有效预约，座位数不能小于 ${maxSeatRow.max_seat}`,
      );
    }

    await env.DB.prepare(
      `UPDATE classrooms
       SET building_id = ?, floor = ?, room_number = ?, capacity = ?, open_time = ?,
           has_socket = ?, distance_dorm = ?, distance_library = ?
       WHERE id = ?`,
    )
      .bind(
        input.buildingId,
        input.floor,
        input.roomNumber,
        input.capacity,
        input.openTime,
        input.hasSocket ? 1 : 0,
        input.distanceDorm,
        input.distanceLibrary,
        params.id,
      )
      .run();
    return ok({ id: params.id, ...input, buildingName: building.name });
  });

  router.delete('/api/admin/classrooms/:id', async ({ request, env, params }) => {
    await requireAdmin(request, env);
    await ensurePublicData(env);
    const existing = await env.DB.prepare('SELECT id FROM classrooms WHERE id = ?').bind(params.id).first();
    if (!existing) throw new ApiError(404, 'NOT_FOUND', '教室不存在');

    await env.DB.batch([
      env.DB.prepare('DELETE FROM seat_reservation_slots WHERE classroom_id = ?').bind(params.id),
      env.DB.prepare('DELETE FROM seat_reservations WHERE classroom_id = ?').bind(params.id),
      env.DB.prepare("DELETE FROM favorites WHERE target_type = 'classroom' AND target_id = ?").bind(params.id),
      env.DB.prepare('DELETE FROM classrooms WHERE id = ?').bind(params.id),
    ]);
    return ok({ id: params.id, deleted: true });
  });

  router.get('/api/admin/users', async ({ request, env }) => {
    await requireAdmin(request, env);
    const rows = await env.DB.prepare(
      `SELECT u.id, u.username, u.display_name, u.is_demo, u.created_at,
        (SELECT COUNT(*) FROM courses c WHERE c.user_id = u.id) AS courses_count,
        (SELECT COUNT(*) FROM books b WHERE b.user_id = u.id) AS books_count
       FROM users u
       ORDER BY u.is_demo DESC, u.created_at DESC`,
    ).all<{
      id: string;
      username: string;
      display_name: string | null;
      is_demo: number;
      created_at: string;
      courses_count: number;
      books_count: number;
    }>();
    return ok(
      rows.results.map((row) => ({
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        isDemo: row.is_demo === 1,
        createdAt: row.created_at,
        coursesCount: row.courses_count,
        booksCount: row.books_count,
      })),
    );
  });

  router.post('/api/admin/demo/reset', async ({ request, env }) => {
    await requireAdmin(request, env);
    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    const mode = readEnum(body, 'mode', issues, RESET_MODES, { required: true, label: '重置方式' });
    throwIfIssues(issues);

    return ok(await resetUserData(env, DEMO_USER_ID, mode as (typeof RESET_MODES)[number]));
  });

  router.delete('/api/admin/users/:id', async ({ request, env, params }) => {
    await requireAdmin(request, env);
    if (params.id === DEMO_USER_ID) {
      throw new ApiError(400, 'BAD_REQUEST', '内置演示账号不能删除，请使用重置功能');
    }
    const existing = await env.DB.prepare('SELECT id, is_demo, avatar_key FROM users WHERE id = ?')
      .bind(params.id)
      .first<{ id: string; is_demo: number; avatar_key: string | null }>();
    if (!existing) throw new ApiError(404, 'NOT_FOUND', '用户不存在');
    if (existing.is_demo === 1) {
      throw new ApiError(400, 'BAD_REQUEST', '内置演示账号不能删除');
    }

    const books = await env.DB.prepare('SELECT id, cover_key FROM books WHERE user_id = ?')
      .bind(params.id)
      .all<{ id: string; cover_key: string | null }>();
    const statements: D1PreparedStatement[] = [];
    for (const book of books.results) {
      statements.push(
        env.DB.prepare("DELETE FROM favorites WHERE target_type = 'book' AND target_id = ?").bind(book.id),
      );
    }
    statements.push(
      env.DB.prepare('DELETE FROM chat_threads WHERE buyer_id = ? OR seller_id = ?').bind(params.id, params.id),
      env.DB.prepare('DELETE FROM seat_reservation_slots WHERE user_id = ?').bind(params.id),
      env.DB.prepare('DELETE FROM seat_reservations WHERE user_id = ?').bind(params.id),
    );
    statements.push(env.DB.prepare('DELETE FROM users WHERE id = ?').bind(params.id));
    await env.DB.batch(statements);

    for (const book of books.results) {
      if (book.cover_key) await deleteCover(env, book.cover_key);
    }
    if (existing.avatar_key) await deleteCover(env, existing.avatar_key);
    return ok({ id: params.id, deleted: true });
  });
}
