import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseRootDir(argv) {
  const index = argv.indexOf('--root');
  if (index !== -1) {
    const value = argv[index + 1];
    if (!value) {
      console.error('[prepare-wrangler] 错误：--root 参数缺少目录路径');
      process.exit(1);
    }
    return path.resolve(value);
  }
  return path.resolve(__dirname, '..');
}

const rootDir = parseRootDir(process.argv.slice(2));
const sourcePath = path.join(rootDir, 'wrangler.toml');
const localDeployPath = path.join(rootDir, 'wrangler.deploy.toml');

const D1_PLACEHOLDER = '00000000-0000-0000-0000-000000000000';
const KV_PLACEHOLDER = '00000000000000000000000000000000';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KV_ID_RE = /^[0-9a-f]{32}$/i;
const WORKER_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const R2_BUCKET_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

const getEnv = (name) => {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
};

const d1DatabaseId = getEnv('D1_DATABASE_ID');
const d1DatabaseName = getEnv('D1_DATABASE_NAME');
const kvNamespaceId = getEnv('KV_NAMESPACE_ID');
const r2BucketName = getEnv('R2_BUCKET_NAME');
const workerName = getEnv('WORKER_NAME');

const validationErrors = [];
if (d1DatabaseId && (!UUID_RE.test(d1DatabaseId) || d1DatabaseId.toLowerCase() === D1_PLACEHOLDER)) {
  validationErrors.push('D1_DATABASE_ID 必须是有效的 D1 数据库 UUID，且不能是全 0 占位值');
}
if (kvNamespaceId && (!KV_ID_RE.test(kvNamespaceId) || kvNamespaceId.toLowerCase() === KV_PLACEHOLDER)) {
  validationErrors.push('KV_NAMESPACE_ID 必须是 32 位十六进制字符串，且不能是全 0 占位值');
}
if (workerName && !WORKER_NAME_RE.test(workerName)) {
  validationErrors.push('WORKER_NAME 只能包含小写字母、数字和短横线，且须以字母或数字开头（1～63 个字符）');
}
if (r2BucketName && !R2_BUCKET_RE.test(r2BucketName)) {
  validationErrors.push('R2_BUCKET_NAME 只能包含小写字母、数字和短横线，且首尾须为字母或数字（3～63 个字符）');
}
if (validationErrors.length > 0) {
  for (const message of validationErrors) {
    console.error(`[prepare-wrangler] 错误：${message}`);
  }
  process.exit(1);
}

const hasAnyOverride = Boolean(
  d1DatabaseId || d1DatabaseName || kvNamespaceId || r2BucketName || workerName,
);

const isCI =
  process.env.WORKERS_CI === '1' ||
  process.env.CF_PAGES === '1' ||
  process.env.CI === 'true' ||
  process.env.CI === '1' ||
  process.argv.includes('--in-place');

function splitTomlSections(content) {
  const sections = [];
  const lines = content.split(/(\r?\n)/);
  let currentHeader = '';
  let currentBody = '';

  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i];
    const eol = lines[i + 1] ?? '';
    if (/^\s*\[\[?[^\]]+\]\]?\s*$/.test(line)) {
      sections.push({ header: currentHeader, body: currentBody });
      currentHeader = line.trim();
      currentBody = line + eol;
    } else {
      currentBody += line + eol;
    }
  }
  sections.push({ header: currentHeader, body: currentBody });
  return sections;
}

function replaceStringKey(sectionBody, key, value, sectionLabel) {
  const regex = new RegExp(`^(\\s*${key}\\s*=\\s*)"[^"]*"`, 'm');
  if (!regex.test(sectionBody)) {
    throw new Error(`[prepare-wrangler] 未在 ${sectionLabel} 中找到字段 "${key}"`);
  }
  return sectionBody.replace(regex, `$1${JSON.stringify(value)}`);
}

const rawContent = fs.readFileSync(sourcePath, 'utf8');
const sections = splitTomlSections(rawContent);
const injectedVars = [];

for (const section of sections) {
  if (section.header === '') {
    if (workerName) {
      section.body = replaceStringKey(section.body, 'name', workerName, '顶层配置');
      injectedVars.push('WORKER_NAME');
    }
  } else if (
    section.header === '[[d1_databases]]' &&
    /^\s*binding\s*=\s*"DB"\s*$/m.test(section.body)
  ) {
    if (d1DatabaseId) {
      section.body = replaceStringKey(
        section.body,
        'database_id',
        d1DatabaseId,
        '[[d1_databases]] (DB)',
      );
      injectedVars.push('D1_DATABASE_ID');
    }
    if (d1DatabaseName) {
      section.body = replaceStringKey(
        section.body,
        'database_name',
        d1DatabaseName,
        '[[d1_databases]] (DB)',
      );
      injectedVars.push('D1_DATABASE_NAME');
    }
  } else if (
    section.header === '[[kv_namespaces]]' &&
    /^\s*binding\s*=\s*"CONFIG"\s*$/m.test(section.body)
  ) {
    if (kvNamespaceId) {
      section.body = replaceStringKey(
        section.body,
        'id',
        kvNamespaceId,
        '[[kv_namespaces]] (CONFIG)',
      );
      injectedVars.push('KV_NAMESPACE_ID');
    }
  } else if (
    section.header === '[[r2_buckets]]' &&
    /^\s*binding\s*=\s*"BUCKET"\s*$/m.test(section.body)
  ) {
    if (r2BucketName) {
      section.body = replaceStringKey(
        section.body,
        'bucket_name',
        r2BucketName,
        '[[r2_buckets]] (BUCKET)',
      );
      injectedVars.push('R2_BUCKET_NAME');
    }
  }
}

const updatedContent = sections.map((section) => section.body).join('');
const missingVars = [];
if (updatedContent.includes(D1_PLACEHOLDER)) missingVars.push('D1_DATABASE_ID');
if (updatedContent.includes(KV_PLACEHOLDER)) missingVars.push('KV_NAMESPACE_ID');

if (isCI) {
  if (missingVars.length > 0) {
    console.error(
      `[prepare-wrangler] 错误：检测到占位资源 ID，请在 Cloudflare Workers Builds 后台（Settings -> Build -> Build variables and secrets）配置以下构建变量：${missingVars.join(', ')}`,
    );
    process.exit(1);
  }
  fs.writeFileSync(sourcePath, updatedContent, 'utf8');
  console.log(
    `[prepare-wrangler] 已将构建变量注入 wrangler.toml：${injectedVars.join(', ')}`,
  );
} else if (hasAnyOverride) {
  if (missingVars.length > 0) {
    console.error(
      `[prepare-wrangler] 错误：本地生成部署配置时仍缺少必填变量：${missingVars.join(', ')}。请补齐后重新运行 npm run build:cf，未生成 wrangler.deploy.toml。`,
    );
    process.exit(1);
  }
  fs.writeFileSync(localDeployPath, updatedContent, 'utf8');
  console.log(
    `[prepare-wrangler] 已生成 wrangler.deploy.toml（未修改 wrangler.toml），已注入变量：${injectedVars.join(', ')}。后续 npm run worker:migrate:remote 与 npm run worker:deploy 会自动使用该文件。`,
  );
} else {
  console.log(
    '[prepare-wrangler] 未检测到部署环境变量，保留本地占位 wrangler.toml。',
  );
}
