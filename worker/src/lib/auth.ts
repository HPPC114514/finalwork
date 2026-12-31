import { ApiError } from './http';

const SESSION_COOKIE = 'session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const PBKDF2_ITERATIONS = 100_000;
export const DEMO_USER_ID = 'demo';

export interface User {
  id: string;
  username: string;
  displayName: string | null;
  avatarKey: string | null;
  isDemo: boolean;
  seeded: boolean;
}

interface UserRow {
  id: string;
  username: string;
  display_name: string | null;
  avatar_key: string | null;
  is_demo: number;
  seeded: number;
}

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarKey: row.avatar_key,
    isDemo: row.is_demo === 1,
    seeded: row.seeded === 1,
  };
}

export function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

export function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toHex(bytes.buffer);
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toHex(digest);
}

export async function hashPassword(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return toHex(bits);
}

export function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return diff === 0;
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

export function buildCookie(name: string, value: string, url: URL, maxAge: number, path = '/'): string {
  const parts = [`${name}=${value}`, 'HttpOnly', `Path=${path}`, 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (url.protocol === 'https:') parts.push('Secure');
  return parts.join('; ');
}

export function sessionCookie(token: string, url: URL): string {
  return buildCookie(SESSION_COOKIE, token, url, SESSION_TTL_SECONDS);
}

export function clearSessionCookie(url: URL): string {
  return buildCookie(SESSION_COOKIE, '', url, 0);
}

export async function createSession(env: Env, userId: string): Promise<string> {
  const token = randomHex(32);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
  await env.DB.prepare('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(token), userId, expiresAt.toISOString(), now.toISOString())
    .run();
  return token;
}

export async function deleteSession(env: Env, sessionHash: string): Promise<void> {
  await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sessionHash).run();
}

export async function resolveCurrentUser(
  request: Request,
  env: Env,
): Promise<{ user: User; sessionHash: string | null }> {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) {
    const sessionHash = await sha256Hex(token);
    const row = await env.DB.prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_key, u.is_demo, u.seeded
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ?`,
    )
      .bind(sessionHash, new Date().toISOString())
      .first<UserRow>();
    if (row) return { user: mapUser(row), sessionHash };
  }
  const demo = await env.DB.prepare(
    'SELECT id, username, display_name, avatar_key, is_demo, seeded FROM users WHERE id = ?',
  )
    .bind(DEMO_USER_ID)
    .first<UserRow>();
  if (!demo) throw new ApiError(500, 'DEMO_ACCOUNT_MISSING', '演示账号未初始化，请先执行 D1 迁移');
  return { user: mapUser(demo), sessionHash: null };
}
