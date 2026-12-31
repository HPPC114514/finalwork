import { resolveCurrentUser, type User } from '../lib/auth';
import { ApiError, fail, type Issue, ok, readJsonBody, readString, throwIfIssues } from '../lib/http';
import { coverUrl } from '../lib/records';
import type { Router } from '../lib/router';

interface ChatThreadJoinRow {
  id: string;
  item_id: string;
  buyer_id: string;
  seller_id: string;
  last_message: string | null;
  last_message_at: string | null;
  buyer_unread: number;
  seller_unread: number;
  created_at: string;
  item_title: string;
  item_category: string | null;
  item_price: number;
  item_status: string;
  item_cover_key: string | null;
  buyer_username: string;
  buyer_display_name: string | null;
  buyer_avatar_key: string | null;
  seller_username: string;
  seller_display_name: string | null;
  seller_avatar_key: string | null;
}

const SELECT_THREAD = `
  SELECT t.id, t.item_id, t.buyer_id, t.seller_id,
    t.last_message, t.last_message_at, t.buyer_unread, t.seller_unread, t.created_at,
    b.title AS item_title, b.category AS item_category, b.price AS item_price,
    b.status AS item_status, b.cover_key AS item_cover_key,
    ub.username AS buyer_username, ub.display_name AS buyer_display_name, ub.avatar_key AS buyer_avatar_key,
    us.username AS seller_username, us.display_name AS seller_display_name, us.avatar_key AS seller_avatar_key
  FROM chat_threads t
  JOIN books b ON b.id = t.item_id
  JOIN users ub ON ub.id = t.buyer_id
  JOIN users us ON us.id = t.seller_id`;

function mapThread(row: ChatThreadJoinRow, viewerId: string) {
  const isBuyer = row.buyer_id === viewerId;
  const peerUsername = isBuyer ? row.seller_username : row.buyer_username;
  const peerDisplayName = isBuyer ? row.seller_display_name : row.buyer_display_name;
  const peerAvatarKey = isBuyer ? row.seller_avatar_key : row.buyer_avatar_key;
  return {
    id: row.id,
    itemId: row.item_id,
    itemTitle: row.item_title,
    itemCategory: row.item_category || 'book',
    itemPrice: row.item_price,
    itemStatus: row.item_status,
    itemCoverUrl: coverUrl(row.item_cover_key),
    role: isBuyer ? 'buyer' : 'seller',
    peerUsername,
    peerDisplayName: peerDisplayName || peerUsername,
    peerAvatarUrl: coverUrl(peerAvatarKey),
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at,
    unreadCount: isBuyer ? row.buyer_unread : row.seller_unread,
    createdAt: row.created_at,
  };
}

function requireSignedIn(user: User): void {
  if (user.isDemo) {
    throw new ApiError(401, 'AUTH_REQUIRED', '请先登录个人账号后使用在线私聊');
  }
}

export async function authenticateChatConnection(
  request: Request,
  env: Env,
  threadId: string,
): Promise<Request | Response> {
  let user: User;
  try {
    ({ user } = await resolveCurrentUser(request, env));
    requireSignedIn(user);
  } catch (error) {
    return fail(error);
  }

  const thread = await env.DB.prepare('SELECT id, buyer_id, seller_id FROM chat_threads WHERE id = ?')
    .bind(threadId)
    .first<{ id: string; buyer_id: string; seller_id: string }>();
  if (!thread) return fail(new ApiError(404, 'NOT_FOUND', '会话不存在'));
  if (thread.buyer_id !== user.id && thread.seller_id !== user.id) {
    return fail(new ApiError(403, 'FORBIDDEN', '无权访问该私聊会话'));
  }

  // 清除客户端可能伪造的内部身份头，仅信任后端鉴权结果
  const headers = new Headers(request.headers);
  for (const key of Array.from(headers.keys())) {
    if (key.toLowerCase().startsWith('x-chat-')) headers.delete(key);
  }
  headers.set('x-chat-user-id', user.id);
  headers.set('x-chat-username', user.username);
  headers.set('x-chat-display-name', encodeURIComponent(user.displayName || user.username));
  headers.set('x-chat-avatar-url', encodeURIComponent(coverUrl(user.avatarKey) ?? ''));
  headers.set('x-chat-role', user.id === thread.buyer_id ? 'buyer' : 'seller');
  return new Request(request.url, { method: request.method, headers });
}

export function registerChatRoutes(router: Router): void {
  router.get('/api/chat/threads', async ({ env, user }) => {
    if (user.isDemo) {
      return ok({ authenticated: false, items: [], unreadTotal: 0 });
    }
    const rows = await env.DB.prepare(
      `${SELECT_THREAD}
       WHERE t.buyer_id = ? OR t.seller_id = ?
       ORDER BY COALESCE(t.last_message_at, t.created_at) DESC
       LIMIT 100`,
    )
      .bind(user.id, user.id)
      .all<ChatThreadJoinRow>();

    const items = rows.results.map((row) => mapThread(row, user.id));
    const unreadTotal = items.reduce((sum, item) => sum + item.unreadCount, 0);
    return ok({ authenticated: true, items, unreadTotal });
  });

  router.post('/api/chat/threads', async ({ request, env, user }) => {
    requireSignedIn(user);
    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    const itemId = readString(body, 'itemId', issues, { required: true, max: 100, label: '商品 ID' });
    throwIfIssues(issues);

    const item = await env.DB.prepare('SELECT id, user_id, status FROM books WHERE id = ?')
      .bind(itemId)
      .first<{ id: string; user_id: string; status: string }>();
    if (!item || (item.status === 'off_shelf' && item.user_id !== user.id)) {
      throw new ApiError(404, 'NOT_FOUND', '物品不存在或已下架');
    }
    if (item.user_id === user.id) {
      throw new ApiError(400, 'BAD_REQUEST', '不能和自己发起私聊');
    }

    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO chat_threads (id, item_id, buyer_id, seller_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind(crypto.randomUUID(), item.id, user.id, item.user_id, now, now)
      .run();

    const row = await env.DB.prepare(`${SELECT_THREAD} WHERE t.item_id = ? AND t.buyer_id = ?`)
      .bind(item.id, user.id)
      .first<ChatThreadJoinRow>();
    if (!row) throw new ApiError(500, 'INTERNAL_ERROR', '创建会话失败');
    return ok(mapThread(row, user.id));
  });

  router.post('/api/chat/threads/:id/read', async ({ env, params, user }) => {
    requireSignedIn(user);
    const thread = await env.DB.prepare('SELECT id, buyer_id, seller_id FROM chat_threads WHERE id = ?')
      .bind(params.id)
      .first<{ id: string; buyer_id: string; seller_id: string }>();
    if (!thread) throw new ApiError(404, 'NOT_FOUND', '会话不存在');
    if (thread.buyer_id !== user.id && thread.seller_id !== user.id) {
      throw new ApiError(403, 'FORBIDDEN', '无权操作该私聊会话');
    }
    const column = thread.buyer_id === user.id ? 'buyer_unread' : 'seller_unread';
    await env.DB.prepare(`UPDATE chat_threads SET ${column} = 0 WHERE id = ?`).bind(thread.id).run();
    return ok({ ok: true });
  });
}
