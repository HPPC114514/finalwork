import {
  ApiError,
  type Issue,
  ok,
  queryBool,
  queryList,
  queryNumber,
  queryString,
  readEnum,
  readJsonBody,
  readPagination,
  throwIfIssues,
} from '../lib/http';
import { type BookRow, insertBook, mapBook } from '../lib/records';
import type { Router } from '../lib/router';
import { BOOK_STATUSES, CONDITIONS, MARKET_CATEGORIES, readBookInput } from '../lib/validators';
import { ensureUserSeeded } from '../seed';
import { deleteCover } from './uploads';

const SORTS = ['newest', 'price_asc', 'price_desc'] as const;
const STATUS_FILTERS = ['all', ...BOOK_STATUSES] as const;
const CATEGORY_FILTERS = ['all', ...MARKET_CATEGORIES] as const;

const FROM_BOOKS = `FROM books b
  JOIN users u ON u.id = b.user_id
  LEFT JOIN favorites f ON f.user_id = ? AND f.target_type = 'book' AND f.target_id = b.id`;
const SELECT_BOOK = `SELECT b.*, u.username AS publisher, u.display_name AS publisher_name,
  u.avatar_key AS publisher_avatar_key,
  CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END AS favorited
  ${FROM_BOOKS}`;
const COUNT_BOOKS = `SELECT COUNT(*) AS total ${FROM_BOOKS}`;

// 已下架条目只对发布者本人可见，对其他人一律按“不存在”处理
async function findBook(env: Env, id: string, userId: string): Promise<BookRow> {
  const row = await env.DB.prepare(`${SELECT_BOOK} WHERE b.id = ?`).bind(userId, id).first<BookRow>();
  if (!row || (row.status === 'off_shelf' && row.user_id !== userId)) {
    throw new ApiError(404, 'NOT_FOUND', '书目不存在');
  }
  return row;
}

function assertPublisher(row: BookRow, userId: string): void {
  if (row.user_id !== userId) throw new ApiError(403, 'FORBIDDEN', '只能操作自己发布的书目');
}

async function assertCover(env: Env, coverKey: string | null, userId: string): Promise<void> {
  if (coverKey === null) return;
  if (!coverKey.startsWith(`covers/${userId}/`)) {
    throw new ApiError(400, 'VALIDATION_ERROR', '提交的数据未通过校验', [
      { field: 'coverKey', message: '封面图不属于当前账号' },
    ]);
  }
  const object = await env.BUCKET.head(coverKey);
  if (!object) {
    throw new ApiError(400, 'VALIDATION_ERROR', '提交的数据未通过校验', [
      { field: 'coverKey', message: '封面图不存在，请重新上传' },
    ]);
  }
}

export async function deleteBookRecord(
  env: Env,
  id: string,
  coverKey: string | null,
  userId?: string,
): Promise<void> {
  const deleteStmt = userId
    ? env.DB.prepare('DELETE FROM books WHERE id = ? AND user_id = ?').bind(id, userId)
    : env.DB.prepare('DELETE FROM books WHERE id = ?').bind(id);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM favorites WHERE target_type = 'book' AND target_id = ?").bind(id),
    env.DB.prepare('DELETE FROM chat_threads WHERE item_id = ?').bind(id),
    deleteStmt,
  ]);
  if (coverKey) await deleteCover(env, coverKey);
}

export function registerBookRoutes(router: Router): void {
  router.get('/api/books', async ({ env, url, user }) => {
    await ensureUserSeeded(env, user);

    const keyword = queryString(url, 'q');
    const minPrice = queryNumber(url, 'minPrice', { min: 0 });
    const maxPrice = queryNumber(url, 'maxPrice', { min: 0 });
    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      throw new ApiError(400, 'BAD_REQUEST', '参数 minPrice 不能大于 maxPrice');
    }
    const conditions = queryList(url, 'condition');
    for (const condition of conditions) {
      if (!(CONDITIONS as readonly string[]).includes(condition)) {
        throw new ApiError(400, 'BAD_REQUEST', `参数 condition 只能是 ${CONDITIONS.join(' / ')} 之一`);
      }
    }
    const status = queryString(url, 'status') ?? 'all';
    if (!(STATUS_FILTERS as readonly string[]).includes(status)) {
      throw new ApiError(400, 'BAD_REQUEST', `参数 status 只能是 ${STATUS_FILTERS.join(' / ')} 之一`);
    }
    const category = queryString(url, 'category') ?? 'all';
    if (!(CATEGORY_FILTERS as readonly string[]).includes(category)) {
      throw new ApiError(400, 'BAD_REQUEST', `参数 category 只能是 ${CATEGORY_FILTERS.join(' / ')} 之一`);
    }
    const onlyFavorites = queryBool(url, 'onlyFavorites');
    const sort = queryString(url, 'sort') ?? 'newest';
    if (!(SORTS as readonly string[]).includes(sort)) {
      throw new ApiError(400, 'BAD_REQUEST', `参数 sort 只能是 ${SORTS.join(' / ')} 之一`);
    }
    const { page, pageSize, offset } = readPagination(url);

    const where: string[] = ["(b.status <> 'off_shelf' OR b.user_id = ?)"];
    const binds: unknown[] = [user.id];
    if (category !== 'all') {
      where.push('b.category = ?');
      binds.push(category);
    }
    if (keyword) {
      where.push('(b.title LIKE ? OR b.author LIKE ? OR b.course_name LIKE ?)');
      binds.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
    }
    if (minPrice !== null) {
      where.push('b.price >= ?');
      binds.push(minPrice);
    }
    if (maxPrice !== null) {
      where.push('b.price <= ?');
      binds.push(maxPrice);
    }
    if (conditions.length > 0) {
      where.push(`b.condition IN (${conditions.map(() => '?').join(', ')})`);
      binds.push(...conditions);
    }
    if (status !== 'all') {
      where.push('b.status = ?');
      binds.push(status);
    }
    if (onlyFavorites) where.push('f.id IS NOT NULL');

    const whereSql = `WHERE ${where.join(' AND ')}`;
    const orderBy =
      sort === 'price_asc'
        ? 'b.price ASC, b.created_at DESC'
        : sort === 'price_desc'
          ? 'b.price DESC, b.created_at DESC'
          : 'b.created_at DESC';

    const total = await env.DB.prepare(`${COUNT_BOOKS} ${whereSql}`)
      .bind(user.id, ...binds)
      .first<{ total: number }>();
    const rows = await env.DB.prepare(`${SELECT_BOOK} ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
      .bind(user.id, ...binds, pageSize, offset)
      .all<BookRow>();

    return ok({ items: rows.results.map(mapBook), total: total?.total ?? 0, page, pageSize });
  });

  router.get('/api/books/:id', async ({ env, params, user }) => {
    return ok(mapBook(await findBook(env, params.id, user.id)));
  });

  router.post('/api/books', async ({ request, env, user }) => {
    const input = readBookInput(await readJsonBody(request));
    await assertCover(env, input.coverKey, user.id);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await insertBook(env, user.id, id, input, 'on_sale', now).run();
    return ok(mapBook(await findBook(env, id, user.id)), 201);
  });

  router.put('/api/books/:id', async ({ request, env, params, user }) => {
    const existing = await findBook(env, params.id, user.id);
    assertPublisher(existing, user.id);
    const input = readBookInput(await readJsonBody(request));
    await assertCover(env, input.coverKey, user.id);

    const now = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE books
       SET category = ?, title = ?, author = ?, course_name = ?, price = ?, condition = ?, contact = ?,
           description = ?, cover_key = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    )
      .bind(
        input.category,
        input.title,
        input.author,
        input.courseName,
        input.price,
        input.condition,
        input.contact,
        input.description,
        input.coverKey,
        now,
        params.id,
        user.id,
      )
      .run();

    if (existing.cover_key && existing.cover_key !== input.coverKey) {
      await deleteCover(env, existing.cover_key);
    }
    return ok(mapBook(await findBook(env, params.id, user.id)));
  });

  router.patch('/api/books/:id/status', async ({ request, env, params, user }) => {
    const existing = await findBook(env, params.id, user.id);
    assertPublisher(existing, user.id);

    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    const status = readEnum(body, 'status', issues, BOOK_STATUSES, { required: true, label: '售卖状态' });
    throwIfIssues(issues);

    await env.DB.prepare('UPDATE books SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .bind(status, new Date().toISOString(), params.id, user.id)
      .run();
    return ok(mapBook(await findBook(env, params.id, user.id)));
  });

  router.delete('/api/books/:id', async ({ env, params, user }) => {
    const existing = await findBook(env, params.id, user.id);
    assertPublisher(existing, user.id);
    await deleteBookRecord(env, params.id, existing.cover_key, user.id);
    return ok({ deleted: true });
  });
}
