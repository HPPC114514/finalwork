import { DEMO_USER_ID } from '../lib/auth';
import { getSemesterConfig } from '../lib/config';
import { ApiError, type Issue, ok, readEnum, readJsonBody, readString, throwIfIssues } from '../lib/http';
import {
  type BookRow,
  countOf,
  type CourseRow,
  type FavoriteRow,
  insertBook,
  insertCourse,
  mapCourse,
  mapFavorite,
  mapPreferences,
  type PreferencesRow,
  upsertPreferences,
} from '../lib/records';
import type { Router } from '../lib/router';
import {
  BOOK_STATUSES,
  readBookInput,
  readCourseInput,
  readPreferencesInput,
  readProfileInput,
  TARGET_TYPES,
} from '../lib/validators';
import { ensurePublicData, seedSampleData } from '../seed';
import { DEFAULT_PREFERENCES } from './preferences';
import { DEFAULT_DEMO_PROFILE } from './profiles';
import { deleteCover } from './uploads';

const BACKUP_VERSION = 1;
const RESET_MODES = ['empty', 'sample'] as const;

// 单次导入上限：清空与重建必须落在同一个 D1 批次（单事务）内，超出上限直接拒绝
const IMPORT_LIMITS = { courses: 300, books: 500, favorites: 500 } as const;
// 每个账号保留的导出快照份数
const SNAPSHOT_KEEP = 5;
// 未绑定书目的封面超过该时长才回收，避免删掉刚上传尚未发布的封面
const ORPHAN_COVER_TTL_MS = 24 * 60 * 60 * 1000;
const R2_DELETE_CHUNK = 1000;

function mapBookForBackup(row: BookRow) {
  return {
    id: row.id,
    category: row.category || 'book',
    title: row.title,
    author: row.author,
    courseName: row.course_name,
    price: row.price,
    condition: row.condition,
    contact: row.contact,
    description: row.description,
    coverKey: row.cover_key,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function readArray(body: Record<string, unknown>, field: string, issues: Issue[]): Record<string, unknown>[] {
  const raw = body[field];
  if (!Array.isArray(raw)) {
    issues.push({ field, message: `${field} 必须是数组` });
    return [];
  }
  raw.forEach((item, index) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      issues.push({ field: `${field}[${index}]`, message: '条目必须是对象' });
    }
  });
  return raw as Record<string, unknown>[];
}

// 备份条目校验失败时补上集合名与下标，便于定位具体条目
function withPath<T>(path: string, read: () => T): T {
  try {
    return read();
  } catch (error) {
    if (error instanceof ApiError && error.details) {
      throw new ApiError(
        error.status,
        error.code,
        error.message,
        error.details.map((issue) => ({ field: `${path}${issue.field}`, message: issue.message })),
      );
    }
    throw error;
  }
}

function readTime(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : fallback;
}

async function listObjects(bucket: R2Bucket, prefix: string): Promise<R2Object[]> {
  const objects: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list(cursor ? { prefix, cursor } : { prefix });
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return objects;
}

async function deleteObjects(env: Env, keys: string[]): Promise<void> {
  for (let index = 0; index < keys.length; index += R2_DELETE_CHUNK) {
    await env.BUCKET.delete(keys.slice(index, index + R2_DELETE_CHUNK));
  }
}

async function hasOwnAsset(env: Env, key: string, prefix: 'covers' | 'avatars', userId: string): Promise<boolean> {
  if (!key.startsWith(`${prefix}/${userId}/`)) return false;
  return (await env.BUCKET.head(key)) !== null;
}

async function listOwnCovers(env: Env, userId: string): Promise<string[]> {
  const rows = await env.DB.prepare('SELECT cover_key FROM books WHERE user_id = ? AND cover_key IS NOT NULL')
    .bind(userId)
    .all<{ cover_key: string }>();
  return rows.results.map((row) => row.cover_key);
}

async function getOwnAvatar(env: Env, userId: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT avatar_key FROM users WHERE id = ?')
    .bind(userId)
    .first<{ avatar_key: string | null }>();
  return row?.avatar_key ?? null;
}

// R2 回收为尽力而为：清理失败不影响导出结果
async function pruneStorage(env: Env, userId: string): Promise<void> {
  try {
    const [snapshots, covers, avatars, boundCovers, boundAvatar] = await Promise.all([
      listObjects(env.BUCKET, `backups/${userId}/`),
      listObjects(env.BUCKET, `covers/${userId}/`),
      listObjects(env.BUCKET, `avatars/${userId}/`),
      listOwnCovers(env, userId),
      getOwnAvatar(env, userId),
    ]);

    // 快照键名是导出时间戳，字典序即时间序，只保留最近 SNAPSHOT_KEEP 份
    const staleSnapshots = snapshots
      .map((object) => object.key)
      .sort((left, right) => (left < right ? 1 : -1))
      .slice(SNAPSHOT_KEEP);

    const bound = new Set(boundCovers);
    const cutoff = Date.now() - ORPHAN_COVER_TTL_MS;
    const orphanCovers = covers
      .filter((object) => !bound.has(object.key) && object.uploaded.getTime() < cutoff)
      .map((object) => object.key);
    const orphanAvatars = avatars
      .filter((object) => object.key !== boundAvatar && object.uploaded.getTime() < cutoff)
      .map((object) => object.key);

    await deleteObjects(env, [...staleSnapshots, ...orphanCovers, ...orphanAvatars]);
  } catch {
    console.warn(JSON.stringify({ level: 'warn', message: 'R2 回收失败', userId }));
  }
}

export async function resetUserData(env: Env, userId: string, mode: (typeof RESET_MODES)[number]) {
  const [covers, avatarKey] = await Promise.all([listOwnCovers(env, userId), getOwnAvatar(env, userId)]);
  const [courseCount, bookCount, favoriteCount] = await env.DB.batch([
    env.DB.prepare('SELECT COUNT(*) AS total FROM courses WHERE user_id = ?').bind(userId),
    env.DB.prepare('SELECT COUNT(*) AS total FROM books WHERE user_id = ?').bind(userId),
    env.DB.prepare('SELECT COUNT(*) AS total FROM favorites WHERE user_id = ?').bind(userId),
  ]);

  const now = new Date().toISOString();
  const resetUserStmt =
    mode === 'sample' && userId === DEMO_USER_ID
      ? env.DB.prepare(
          `UPDATE users
           SET seeded = 1, display_name = ?, bio = ?, avatar_key = NULL, readme_md = ?, profile_updated_at = ?
           WHERE id = ?`,
        ).bind(
          DEFAULT_DEMO_PROFILE.displayName,
          DEFAULT_DEMO_PROFILE.bio,
          DEFAULT_DEMO_PROFILE.readmeMd,
          now,
          userId,
        )
      : env.DB.prepare(
          `UPDATE users
           SET seeded = 1, display_name = NULL, bio = NULL, avatar_key = NULL, readme_md = NULL, profile_updated_at = NULL
           WHERE id = ?`,
        ).bind(userId);

  // 只清指定账号个人数据；公共基础表不参与；同时释放该用户的有效座位预约
  await env.DB.batch([
    env.DB.prepare('DELETE FROM seat_reservation_slots WHERE user_id = ?').bind(userId),
    env.DB.prepare(
      `UPDATE seat_reservations
       SET status = 'cancelled', cancelled_at = ?
       WHERE user_id = ? AND status IN ('pending', 'checked_in')`,
    ).bind(now, userId),
    env.DB.prepare('DELETE FROM favorites WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM chat_threads WHERE buyer_id = ? OR seller_id = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM books WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM courses WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM preferences WHERE user_id = ?').bind(userId),
    // 清空后不再触发示例数据自动填充，是否恢复示例由 mode 决定
    resetUserStmt,
  ]);

  for (const key of covers) await deleteCover(env, key);
  if (avatarKey) await deleteCover(env, avatarKey);
  const seeded = mode === 'sample' ? await seedSampleData(env, userId) : { courses: 0, books: 0 };

  return {
    mode,
    removed: { courses: countOf(courseCount), books: countOf(bookCount), favorites: countOf(favoriteCount) },
    seeded,
  };
}

export function registerBackupRoutes(router: Router): void {
  router.get('/api/backup/export', async ({ env, user }) => {
    const [courses, books, favorites, preferences, profileResult] = await env.DB.batch([
      env.DB.prepare('SELECT * FROM courses WHERE user_id = ? ORDER BY created_at, id').bind(user.id),
      env.DB.prepare('SELECT * FROM books WHERE user_id = ? ORDER BY created_at, id').bind(user.id),
      env.DB.prepare('SELECT * FROM favorites WHERE user_id = ? ORDER BY created_at, id').bind(user.id),
      env.DB.prepare('SELECT * FROM preferences WHERE user_id = ?').bind(user.id),
      env.DB.prepare('SELECT display_name, bio, avatar_key, readme_md FROM users WHERE id = ?').bind(user.id),
    ]);

    const profileRow = profileResult.results[0] as
      | { display_name: string | null; bio: string | null; avatar_key: string | null; readme_md: string | null }
      | undefined;
    const profile =
      profileRow && (profileRow.display_name || profileRow.bio || profileRow.avatar_key || profileRow.readme_md)
        ? {
            displayName: profileRow.display_name,
            bio: profileRow.bio,
            avatarKey: profileRow.avatar_key,
            readmeMd: profileRow.readme_md,
          }
        : null;

    const payload = {
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      courses: (courses.results as CourseRow[]).map(mapCourse),
      books: (books.results as BookRow[]).map(mapBookForBackup),
      favorites: (favorites.results as FavoriteRow[]).map(mapFavorite),
      preferences: preferences.results.length > 0 ? mapPreferences(preferences.results[0] as PreferencesRow) : null,
      profile,
    };

    // 同步在 R2 留存一份快照，键为 backups/{userId}/{导出时间}.json
    const key = `backups/${user.id}/${payload.exportedAt.replace(/[:.]/g, '-')}.json`;
    await env.BUCKET.put(key, JSON.stringify(payload), { httpMetadata: { contentType: 'application/json' } });
    await pruneStorage(env, user.id);
    return ok(payload);
  });

  router.post('/api/backup/import', async ({ request, env, user }) => {
    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    if (body.version !== BACKUP_VERSION) {
      issues.push({ field: 'version', message: `备份文件版本不受支持，仅支持版本 ${BACKUP_VERSION}` });
    }
    const courses = readArray(body, 'courses', issues);
    const books = readArray(body, 'books', issues);
    const favorites = readArray(body, 'favorites', issues);
    const rawPreferences = body.preferences;
    if (!('preferences' in body)) {
      issues.push({ field: 'preferences', message: '缺少偏好数据' });
    } else if (rawPreferences !== null && (typeof rawPreferences !== 'object' || Array.isArray(rawPreferences))) {
      issues.push({ field: 'preferences', message: '偏好数据必须是对象或 null' });
    }
    const hasProfileField = 'profile' in body;
    const rawProfile = body.profile;
    if (
      hasProfileField &&
      rawProfile !== null &&
      (typeof rawProfile !== 'object' || Array.isArray(rawProfile))
    ) {
      issues.push({ field: 'profile', message: '个人资料必须是对象或 null' });
    }
    throwIfIssues(issues);

    const collections = { courses, books, favorites };
    const oversized: Issue[] = [];
    for (const field of Object.keys(IMPORT_LIMITS) as (keyof typeof IMPORT_LIMITS)[]) {
      const limit = IMPORT_LIMITS[field];
      if (collections[field].length > limit) {
        oversized.push({ field, message: `${field} 最多 ${limit} 条` });
      }
    }
    if (oversized.length > 0) {
      throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '备份数据超出单次导入上限', oversized);
    }

    const config = await getSemesterConfig(env);
    await ensurePublicData(env);
    const now = new Date().toISOString();
    const existingCovers = await listOwnCovers(env, user.id);
    const existingAvatar = await getOwnAvatar(env, user.id);

    // 导入恢复：先清空当前账号个人数据，再按备份重建；公共基础表不参与
    const statements: D1PreparedStatement[] = [
      env.DB.prepare('DELETE FROM favorites WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM chat_threads WHERE item_id IN (SELECT id FROM books WHERE user_id = ?)').bind(
        user.id,
      ),
      env.DB.prepare('DELETE FROM books WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM courses WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM preferences WHERE user_id = ?').bind(user.id),
      // 导入后不再触发示例数据自动填充
      env.DB.prepare('UPDATE users SET seeded = 1 WHERE id = ?').bind(user.id),
    ];

    const bookIds = new Map<string, string>();
    const keptCovers = new Set<string>();
    let skippedCovers = 0;

    for (const [index, raw] of books.entries()) {
      const parsed = withPath(`books[${index}].`, () => {
        const input = readBookInput(raw);
        const itemIssues: Issue[] = [];
        const status = readEnum(raw, 'status', itemIssues, BOOK_STATUSES, { required: true, label: '售卖状态' });
        throwIfIssues(itemIssues);
        return { input, status: status as string };
      });

      // 备份文件不含图片内容：封面对象已不存在或不属于当前账号时丢弃引用
      let coverKey: string | null = null;
      if (parsed.input.coverKey !== null) {
        if (await hasOwnAsset(env, parsed.input.coverKey, 'covers', user.id)) coverKey = parsed.input.coverKey;
        else skippedCovers += 1;
      }
      if (coverKey !== null) keptCovers.add(coverKey);

      const id = crypto.randomUUID();
      if (typeof raw.id === 'string') bookIds.set(raw.id, id);
      const createdAt = readTime(raw.createdAt, now);
      statements.push(
        insertBook(
          env,
          user.id,
          id,
          { ...parsed.input, coverKey },
          parsed.status,
          createdAt,
          readTime(raw.updatedAt, createdAt),
        ),
      );
    }

    for (const [index, raw] of courses.entries()) {
      const input = withPath(`courses[${index}].`, () => readCourseInput(raw, config.sections.length));
      const createdAt = readTime(raw.createdAt, now);
      statements.push(
        insertCourse(env, user.id, crypto.randomUUID(), input, createdAt, readTime(raw.updatedAt, createdAt)),
      );
    }

    const keptFavorites = new Set<string>();
    let skippedFavorites = 0;
    for (const [index, raw] of favorites.entries()) {
      const parsed = withPath(`favorites[${index}].`, () => {
        const itemIssues: Issue[] = [];
        const targetType = readEnum(raw, 'targetType', itemIssues, TARGET_TYPES, { required: true, label: '收藏类型' });
        const targetId = readString(raw, 'targetId', itemIssues, { required: true, max: 100, label: '收藏目标' });
        throwIfIssues(itemIssues);
        return { targetType: targetType as string, targetId: targetId as string };
      });

      let targetId: string | null = null;
      if (parsed.targetType === 'classroom') {
        const classroom = await env.DB.prepare('SELECT id FROM classrooms WHERE id = ?').bind(parsed.targetId).first();
        targetId = classroom ? parsed.targetId : null;
      } else {
        const mapped = bookIds.get(parsed.targetId);
        if (mapped) {
          targetId = mapped;
        } else {
          // 收藏的是他人书目：目标仍在售才保留
          const book = await env.DB.prepare("SELECT id FROM books WHERE id = ? AND status <> 'off_shelf'")
            .bind(parsed.targetId)
            .first();
          targetId = book ? parsed.targetId : null;
        }
      }
      if (targetId === null) {
        skippedFavorites += 1;
        continue;
      }
      const uniqueKey = `${parsed.targetType}:${targetId}`;
      if (keptFavorites.has(uniqueKey)) {
        skippedFavorites += 1;
        continue;
      }
      keptFavorites.add(uniqueKey);
      statements.push(
        env.DB.prepare('INSERT INTO favorites (id, user_id, target_type, target_id, created_at) VALUES (?, ?, ?, ?, ?)').bind(
          crypto.randomUUID(),
          user.id,
          parsed.targetType,
          targetId,
          readTime(raw.createdAt, now),
        ),
      );
    }

    const hasPreferences = rawPreferences !== null && rawPreferences !== undefined;
    if (hasPreferences) {
      const patch = withPath('preferences.', () => readPreferencesInput(rawPreferences as Record<string, unknown>));
      statements.push(upsertPreferences(env, user.id, { ...DEFAULT_PREFERENCES, ...patch }, now));
    }

    let importedProfile = false;
    let keptAvatar: string | null = existingAvatar;
    let skippedAvatars = 0;
    if (hasProfileField) {
      if (rawProfile === null) {
        keptAvatar = null;
        statements.push(
          env.DB.prepare(
            `UPDATE users
             SET display_name = NULL, bio = NULL, avatar_key = NULL, readme_md = NULL, profile_updated_at = NULL
             WHERE id = ?`,
          ).bind(user.id),
        );
      } else {
        const parsedProfile = withPath('profile.', () => readProfileInput(rawProfile as Record<string, unknown>));
        let avatarKey: string | null = null;
        if (parsedProfile.avatarKey !== null) {
          if (await hasOwnAsset(env, parsedProfile.avatarKey, 'avatars', user.id)) avatarKey = parsedProfile.avatarKey;
          else skippedAvatars += 1;
        }
        keptAvatar = avatarKey;
        importedProfile = true;
        statements.push(
          env.DB.prepare(
            `UPDATE users
             SET display_name = ?, bio = ?, avatar_key = ?, readme_md = ?, profile_updated_at = ?
             WHERE id = ?`,
          ).bind(parsedProfile.displayName, parsedProfile.bio, avatarKey, parsedProfile.readmeMd, now, user.id),
        );
      }
    }

    // 清空与重建放在同一个 D1 批次（单事务）内：任一语句失败则整体不生效，不会留下半恢复数据
    await env.DB.batch(statements);
    for (const key of existingCovers) {
      if (!keptCovers.has(key)) await deleteCover(env, key);
    }
    if (existingAvatar && existingAvatar !== keptAvatar) {
      await deleteCover(env, existingAvatar);
    }

    return ok({
      imported: {
        courses: courses.length,
        books: books.length,
        favorites: keptFavorites.size,
        preferences: hasPreferences,
        profile: importedProfile,
      },
      skipped: { favorites: skippedFavorites, covers: skippedCovers, avatars: skippedAvatars },
    });
  });

  router.post('/api/backup/reset', async ({ request, env, user }) => {
    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    const mode = readEnum(body, 'mode', issues, RESET_MODES, { required: true, label: '清空方式' });
    throwIfIssues(issues);
    return ok(await resetUserData(env, user.id, mode as (typeof RESET_MODES)[number]));
  });
}
