export interface Issue {
  field: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Issue[] | null;

  constructor(status: number, code: string, message: string, details: Issue[] | null = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function json(body: unknown, status: number, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

export function ok<T>(data: T, status = 200, headers?: Record<string, string>): Response {
  return json({ data, error: null }, status, headers);
}

export function fail(error: unknown): Response {
  if (error instanceof ApiError) {
    return json({ data: null, error: { code: error.code, message: error.message, details: error.details } }, error.status);
  }
  console.error(
    JSON.stringify({
      level: 'error',
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : null,
    }),
  );
  return json({ data: null, error: { code: 'INTERNAL_ERROR', message: '服务器内部错误', details: null } }, 500);
}

export function throwIfIssues(issues: Issue[]): void {
  if (issues.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', '提交的数据未通过校验', issues);
  }
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', '请求体必须是 application/json');
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, 'BAD_REQUEST', '请求体不是合法的 JSON');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ApiError(400, 'BAD_REQUEST', '请求体必须是 JSON 对象');
  }
  return body as Record<string, unknown>;
}

interface FieldOptions {
  required?: boolean;
  min?: number;
  max?: number;
  label?: string;
}

function isEmpty(raw: unknown): boolean {
  return raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');
}

export function readString(
  body: Record<string, unknown>,
  field: string,
  issues: Issue[],
  options: FieldOptions = {},
): string | null {
  const label = options.label ?? field;
  const raw = body[field];
  if (isEmpty(raw)) {
    if (options.required) issues.push({ field, message: `${label}不能为空` });
    return null;
  }
  if (typeof raw !== 'string') {
    issues.push({ field, message: `${label}必须是字符串` });
    return null;
  }
  const value = raw.trim();
  if (options.max !== undefined && value.length > options.max) {
    issues.push({ field, message: `${label}不能超过 ${options.max} 个字符` });
  }
  return value;
}

export function readInt(
  body: Record<string, unknown>,
  field: string,
  issues: Issue[],
  options: FieldOptions = {},
): number | null {
  const label = options.label ?? field;
  const raw = body[field];
  if (isEmpty(raw)) {
    if (options.required) issues.push({ field, message: `${label}不能为空` });
    return null;
  }
  // 请求体只接受 JSON number：布尔值、数组与数字字符串不再隐式转换
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    issues.push({ field, message: `${label}必须是整数` });
    return null;
  }
  const value = raw;
  if (options.min !== undefined && value < options.min) {
    issues.push({ field, message: `${label}不能小于 ${options.min}` });
  }
  if (options.max !== undefined && value > options.max) {
    issues.push({ field, message: `${label}不能大于 ${options.max}` });
  }
  return value;
}

export function readNumber(
  body: Record<string, unknown>,
  field: string,
  issues: Issue[],
  options: FieldOptions = {},
): number | null {
  const label = options.label ?? field;
  const raw = body[field];
  if (isEmpty(raw)) {
    if (options.required) issues.push({ field, message: `${label}不能为空` });
    return null;
  }
  // 请求体只接受 JSON number：布尔值、数组与数字字符串不再隐式转换
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    issues.push({ field, message: `${label}必须是数字` });
    return null;
  }
  const value = raw;
  if (options.min !== undefined && value < options.min) {
    issues.push({ field, message: `${label}不能小于 ${options.min}` });
  }
  if (options.max !== undefined && value > options.max) {
    issues.push({ field, message: `${label}不能大于 ${options.max}` });
  }
  return value;
}

export function readEnum(
  body: Record<string, unknown>,
  field: string,
  issues: Issue[],
  allowed: readonly string[],
  options: FieldOptions = {},
): string | null {
  const label = options.label ?? field;
  const raw = body[field];
  if (isEmpty(raw)) {
    if (options.required) issues.push({ field, message: `${label}不能为空` });
    return null;
  }
  if (typeof raw !== 'string' || !allowed.includes(raw)) {
    issues.push({ field, message: `${label}只能是 ${allowed.join(' / ')} 之一` });
    return null;
  }
  return raw;
}

export function queryString(url: URL, key: string): string | null {
  const raw = url.searchParams.get(key);
  if (raw === null) return null;
  const value = raw.trim();
  return value === '' ? null : value;
}

export function queryInt(url: URL, key: string, options: { min?: number; max?: number } = {}): number | null {
  const raw = queryString(url, key);
  if (raw === null) return null;
  const value = Number(raw);
  if (!Number.isInteger(value)) throw new ApiError(400, 'BAD_REQUEST', `参数 ${key} 必须是整数`);
  if (options.min !== undefined && value < options.min) {
    throw new ApiError(400, 'BAD_REQUEST', `参数 ${key} 不能小于 ${options.min}`);
  }
  if (options.max !== undefined && value > options.max) {
    throw new ApiError(400, 'BAD_REQUEST', `参数 ${key} 不能大于 ${options.max}`);
  }
  return value;
}

export function queryNumber(url: URL, key: string, options: { min?: number; max?: number } = {}): number | null {
  const raw = queryString(url, key);
  if (raw === null) return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new ApiError(400, 'BAD_REQUEST', `参数 ${key} 必须是数字`);
  if (options.min !== undefined && value < options.min) {
    throw new ApiError(400, 'BAD_REQUEST', `参数 ${key} 不能小于 ${options.min}`);
  }
  if (options.max !== undefined && value > options.max) {
    throw new ApiError(400, 'BAD_REQUEST', `参数 ${key} 不能大于 ${options.max}`);
  }
  return value;
}

export function queryBool(url: URL, key: string): boolean {
  const raw = queryString(url, key);
  if (raw === null) return false;
  return raw === '1' || raw.toLowerCase() === 'true';
}

export function queryList(url: URL, key: string): string[] {
  return url.searchParams
    .getAll(key)
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter((value) => value !== '');
}

// 页码上限：避免 (page - 1) * pageSize 溢出为非有限值后绑定到 OFFSET
const MAX_PAGE = 10000;

export function readPagination(url: URL): { page: number; pageSize: number; offset: number } {
  const page = queryInt(url, 'page', { min: 1, max: MAX_PAGE }) ?? 1;
  const pageSize = queryInt(url, 'pageSize', { min: 1, max: 100 }) ?? 20;
  return { page, pageSize, offset: (page - 1) * pageSize };
}
