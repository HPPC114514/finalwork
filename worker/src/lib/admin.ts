import { randomHex, safeEqual, sha256Hex } from './auth';
import { ApiError } from './http';

const ADMIN_COOKIE = 'admin_session';
const ADMIN_TTL_SECONDS = 60 * 60 * 12;

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

async function hmacHex(payload: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return toHex(signature);
}

export function getAdminSecret(env: Env): string | null {
  const raw = env.ADMIN_SECRET?.trim();
  return raw ? raw : null;
}

export async function verifyAdminSecret(submitted: string, expected: string): Promise<boolean> {
  const [submittedHash, expectedHash] = await Promise.all([sha256Hex(submitted), sha256Hex(expected)]);
  return safeEqual(submittedHash, expectedHash);
}

export async function signAdminToken(secret: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ADMIN_TTL_SECONDS;
  const nonce = randomHex(16);
  const payload = `${exp}.${nonce}`;
  const sig = await hmacHex(payload, secret);
  return `${payload}.${sig}`;
}

export async function verifyAdminToken(token: string, secret: string): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expRaw, nonce, sig] = parts;
  if (!/^\d+$/.test(expRaw) || !/^[0-9a-f]{32}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(sig)) {
    return false;
  }
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;
  const expectedSig = await hmacHex(`${expRaw}.${nonce}`, secret);
  return safeEqual(sig, expectedSig);
}

function buildCookie(value: string, url: URL, maxAge: number): string {
  const parts = [`${ADMIN_COOKIE}=${value}`, 'HttpOnly', 'Path=/api/admin', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (url.protocol === 'https:') parts.push('Secure');
  return parts.join('; ');
}

export function adminSessionCookie(token: string, url: URL): string {
  return buildCookie(token, url, ADMIN_TTL_SECONDS);
}

export function clearAdminSessionCookie(url: URL): string {
  return buildCookie('', url, 0);
}

export function readAdminCookie(request: Request): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === ADMIN_COOKIE) return rest.join('=');
  }
  return null;
}

export async function getAdminAuthState(
  request: Request,
  env: Env,
): Promise<{ configured: boolean; authenticated: boolean }> {
  const secret = getAdminSecret(env);
  if (!secret) return { configured: false, authenticated: false };
  const token = readAdminCookie(request);
  if (!token) return { configured: true, authenticated: false };
  const authenticated = await verifyAdminToken(token, secret);
  return { configured: true, authenticated };
}

export async function requireAdmin(request: Request, env: Env): Promise<void> {
  const secret = getAdminSecret(env);
  if (!secret) {
    throw new ApiError(503, 'ADMIN_NOT_CONFIGURED', '未配置管理员密钥 ADMIN_SECRET，请先在 Cloudflare 控制台配置 Secret');
  }
  const token = readAdminCookie(request);
  if (!token || !(await verifyAdminToken(token, secret))) {
    throw new ApiError(401, 'ADMIN_UNAUTHORIZED', '请先登录管理员后台');
  }
}
