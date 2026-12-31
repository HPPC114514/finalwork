import {
  clearSessionCookie,
  createSession,
  deleteSession,
  hashPassword,
  randomHex,
  safeEqual,
  sessionCookie,
} from '../lib/auth';
import { ApiError, type Issue, ok, readJsonBody, readString, throwIfIssues } from '../lib/http';
import { coverUrl } from '../lib/records';
import type { Router } from '../lib/router';

const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;

interface LoginRow {
  id: string;
  username: string;
  display_name: string | null;
  avatar_key: string | null;
  password_hash: string | null;
  password_salt: string | null;
  is_demo: number;
}

export function registerAuthRoutes(router: Router): void {
  router.post('/api/auth/register', async ({ request, env, url }) => {
    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    const username = readString(body, 'username', issues, { required: true, max: 32, label: '用户名' });
    const password = readString(body, 'password', issues, { required: true, max: 128, label: '密码' });
    if (username !== null && !USERNAME_PATTERN.test(username)) {
      issues.push({ field: 'username', message: '用户名只能包含字母、数字、下划线与短横线，长度 3～32 位' });
    }
    if (password !== null && password.length < 8) {
      issues.push({ field: 'password', message: '密码长度不能少于 8 位' });
    }
    throwIfIssues(issues);

    const existing = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(username).first();
    if (existing) throw new ApiError(409, 'CONFLICT', '用户名已被占用');

    const salt = randomHex(16);
    const hash = await hashPassword(password as string, salt);
    const id = crypto.randomUUID();
    try {
      await env.DB.prepare(
        `INSERT INTO users (id, username, password_hash, password_salt, is_demo, seeded, created_at)
         VALUES (?, ?, ?, ?, 0, 0, ?)`,
      )
        .bind(id, username, hash, salt, new Date().toISOString())
        .run();
    } catch (error) {
      if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
        throw new ApiError(409, 'CONFLICT', '用户名已被占用');
      }
      throw error;
    }

    const token = await createSession(env, id);
    return ok({ id, username, displayName: null, avatarUrl: null, isDemo: false }, 201, {
      'set-cookie': sessionCookie(token, url),
    });
  });

  router.post('/api/auth/login', async ({ request, env, url }) => {
    const body = await readJsonBody(request);
    const issues: Issue[] = [];
    const username = readString(body, 'username', issues, { required: true, label: '用户名' });
    const password = readString(body, 'password', issues, { required: true, label: '密码' });
    throwIfIssues(issues);

    const row = await env.DB.prepare(
      'SELECT id, username, display_name, avatar_key, password_hash, password_salt, is_demo FROM users WHERE username = ?',
    )
      .bind(username)
      .first<LoginRow>();
    if (!row || row.is_demo === 1 || !row.password_hash || !row.password_salt) {
      throw new ApiError(401, 'UNAUTHORIZED', '账号或密码错误');
    }
    const hash = await hashPassword(password as string, row.password_salt);
    if (!safeEqual(hash, row.password_hash)) throw new ApiError(401, 'UNAUTHORIZED', '账号或密码错误');

    const token = await createSession(env, row.id);
    return ok(
      {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        avatarUrl: coverUrl(row.avatar_key),
        isDemo: false,
      },
      200,
      { 'set-cookie': sessionCookie(token, url) },
    );
  });

  router.post('/api/auth/logout', async ({ env, url, sessionHash }) => {
    if (sessionHash) await deleteSession(env, sessionHash);
    return ok({ loggedOut: true }, 200, { 'set-cookie': clearSessionCookie(url) });
  });

  router.get('/api/auth/me', ({ user }) =>
    ok({
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: coverUrl(user.avatarKey),
      isDemo: user.isDemo,
    }),
  );
}
