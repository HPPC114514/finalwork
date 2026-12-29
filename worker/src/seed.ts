import publicData from '../seed/classrooms.json';
import sampleBooks from '../seed/sample-books.json';
import sampleCourses from '../seed/sample-courses.json';
import type { User } from './lib/auth';
import { insertBook, insertCourse } from './lib/records';

// 公共基础数据只在本进程内检查一次；后续补充完整教室数据时替换 worker/seed/classrooms.json
let publicDataReady = false;

export async function ensurePublicData(env: Env): Promise<void> {
  if (publicDataReady) return;
  const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM buildings').first<{ total: number }>();
  if (!row || row.total === 0) {
    const statements: D1PreparedStatement[] = [];
    for (const building of publicData.buildings) {
      statements.push(
        env.DB.prepare('INSERT OR IGNORE INTO buildings (id, name, sort_order) VALUES (?, ?, ?)').bind(
          building.id,
          building.name,
          building.sortOrder,
        ),
      );
    }
    for (const classroom of publicData.classrooms) {
      statements.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO classrooms
             (id, building_id, floor, room_number, capacity, open_time, has_socket, distance_dorm, distance_library)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          classroom.id,
          classroom.buildingId,
          classroom.floor,
          classroom.roomNumber,
          classroom.capacity,
          classroom.openTime,
          classroom.hasSocket ? 1 : 0,
          classroom.distanceDorm,
          classroom.distanceLibrary,
        ),
      );
    }
    for (const occupancy of publicData.occupancy) {
      statements.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO classroom_occupancy (id, classroom_id, weekday, start_section, end_section, title)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(
          occupancy.id,
          occupancy.classroomId,
          occupancy.weekday,
          occupancy.startSection,
          occupancy.endSection,
          occupancy.title,
        ),
      );
    }
    if (statements.length > 0) await env.DB.batch(statements);
  }
  publicDataReady = true;
}

export async function seedSampleData(env: Env, userId: string): Promise<{ courses: number; books: number }> {
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  for (const course of sampleCourses) {
    statements.push(insertCourse(env, userId, crypto.randomUUID(), course, now));
  }
  for (const book of sampleBooks) {
    statements.push(insertBook(env, userId, crypto.randomUUID(), book, book.status, now));
  }
  if (statements.length > 0) await env.DB.batch(statements);
  return { courses: sampleCourses.length, books: sampleBooks.length };
}

export async function ensureUserSeeded(env: Env, user: User): Promise<void> {
  if (user.seeded) return;
  // 条件更新原子抢占初始化权：只有把 seeded 从 0 改为 1 的请求才写入示例数据
  const claim = await env.DB.prepare('UPDATE users SET seeded = 1 WHERE id = ? AND seeded = 0')
    .bind(user.id)
    .run();
  user.seeded = true;
  if (claim.meta.changes !== 1) return;
  try {
    await seedSampleData(env, user.id);
  } catch (error) {
    // 写入失败时回滚标记，避免账号被标记为已初始化却没有任何示例数据
    await env.DB.prepare('UPDATE users SET seeded = 0 WHERE id = ?').bind(user.id).run();
    throw error;
  }
}
