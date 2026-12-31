import { ApiError, type Issue, ok, throwIfIssues } from '../lib/http';
import type { Router } from '../lib/router';
import { UPLOAD_KEY_PATTERN } from '../lib/validators';

const MAX_BYTES = 2 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// 浏览器声明的类型不可信，按文件头签名复核，签名与声明不一致一律拒绝
function sniffType(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF' &&
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

// 封面清理为尽力而为，失败不影响主流程
export async function deleteCover(env: Env, key: string): Promise<void> {
  try {
    await env.BUCKET.delete(key);
  } catch {
    console.warn(JSON.stringify({ level: 'warn', message: '封面删除失败', key }));
  }
}

export function registerUploadRoutes(router: Router): void {
  router.post('/api/uploads', async ({ request, env, url, user }) => {
    const contentType = request.headers.get('content-type') ?? '';
    if (!contentType.includes('multipart/form-data')) {
      throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', '请求体必须是 multipart/form-data');
    }
    if (!/;\s*boundary\s*=\s*(?:"[^"]+"|[^;\s]+)/i.test(contentType)) {
      throw new ApiError(400, 'BAD_REQUEST', 'multipart/form-data 缺少 boundary 参数');
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, 'BAD_REQUEST', '请求体不是合法的 multipart/form-data');
    }
    const rawKind = form.get('kind') ?? url.searchParams.get('kind') ?? 'cover';
    const kind = typeof rawKind === 'string' ? rawKind.trim() : '';
    const issues: Issue[] = [];
    if (kind !== 'cover' && kind !== 'avatar') {
      issues.push({ field: 'kind', message: '上传类型只能是 cover 或 avatar' });
    }
    const label = kind === 'avatar' ? '头像' : '封面图';
    const file = form.get('file');
    if (!(file instanceof File)) {
      issues.push({ field: 'file', message: `请选择要上传的${label}` });
    } else {
      if (file.size === 0) issues.push({ field: 'file', message: `${label}不能为空` });
      else if (file.size > MAX_BYTES) issues.push({ field: 'file', message: `${label}不能超过 2MB` });
      if (!Object.hasOwn(EXTENSIONS, file.type)) {
        issues.push({ field: 'file', message: `${label}只能是 JPG、PNG 或 WebP 格式` });
      }
    }
    throwIfIssues(issues);

    const upload = file as File;
    const bytes = new Uint8Array(await upload.arrayBuffer());
    if (sniffType(bytes) !== upload.type) {
      throw new ApiError(400, 'VALIDATION_ERROR', '提交的数据未通过校验', [
        { field: 'file', message: '文件内容与声明的类型不一致' },
      ]);
    }

    const prefix = kind === 'avatar' ? 'avatars' : 'covers';
    const key = `${prefix}/${user.id}/${crypto.randomUUID()}.${EXTENSIONS[upload.type]}`;
    await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: upload.type } });
    return ok({ key, url: `/api/uploads/${key}` }, 201);
  });

  router.get('/api/uploads/*', async ({ env, params }) => {
    const key = params['*'];
    if (!UPLOAD_KEY_PATTERN.test(key)) throw new ApiError(404, 'NOT_FOUND', '图片不存在');
    const object = await env.BUCKET.get(key);
    if (!object) throw new ApiError(404, 'NOT_FOUND', '图片不存在');
    return new Response(object.body, {
      headers: {
        'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });
  });
}
