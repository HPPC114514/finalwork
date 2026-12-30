import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const D1_PLACEHOLDER = '00000000-0000-0000-0000-000000000000';
const KV_PLACEHOLDER = '00000000000000000000000000000000';

const isCI =
  process.env.WORKERS_CI === '1' ||
  process.env.CF_PAGES === '1' ||
  process.env.CI === 'true' ||
  process.env.CI === '1';

function parseArgs(argv) {
  let requireRealIds = false;
  let dryPrint = false;
  let rootDir = path.resolve(__dirname, '..');
  let index = 0;

  while (index < argv.length) {
    const arg = argv[index];
    if (arg === '--require-real-ids') {
      requireRealIds = true;
      index += 1;
    } else if (arg === '--dry-print') {
      dryPrint = true;
      index += 1;
    } else if (arg === '--root') {
      const value = argv[index + 1];
      if (!value) {
        console.error('[wrangler-run] 错误：--root 参数缺少目录路径');
        process.exit(1);
      }
      rootDir = path.resolve(value);
      index += 2;
    } else {
      break;
    }
  }

  return { requireRealIds, dryPrint, rootDir, wranglerArgs: argv.slice(index) };
}

function findExplicitConfig(args) {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '-c' || arg === '--config') {
      return args[i + 1] ?? null;
    }
    if (arg.startsWith('--config=')) {
      return arg.slice('--config='.length);
    }
  }
  return null;
}

const { requireRealIds, dryPrint, rootDir, wranglerArgs } = parseArgs(process.argv.slice(2));
const explicitConfig = findExplicitConfig(wranglerArgs);
const envConfig = process.env.WRANGLER_CONFIG?.trim();
const localDeployConfig = path.join(rootDir, 'wrangler.deploy.toml');

let configArg = null;
let configPath = null;

if (explicitConfig) {
  configPath = path.resolve(rootDir, explicitConfig);
} else if (envConfig) {
  configArg = envConfig;
  configPath = path.resolve(rootDir, envConfig);
} else if (!isCI && fs.existsSync(localDeployConfig)) {
  configArg = 'wrangler.deploy.toml';
  configPath = localDeployConfig;
  console.log('[wrangler-run] 使用本地部署配置：wrangler.deploy.toml');
} else {
  configArg = 'wrangler.toml';
  configPath = path.join(rootDir, 'wrangler.toml');
}

if (requireRealIds) {
  if (!fs.existsSync(configPath)) {
    console.error(`[wrangler-run] 错误：找不到配置文件 ${configPath}`);
    process.exit(1);
  }
  const content = fs.readFileSync(configPath, 'utf8');
  const missingVars = [];
  if (content.includes(D1_PLACEHOLDER)) missingVars.push('D1_DATABASE_ID');
  if (content.includes(KV_PLACEHOLDER)) missingVars.push('KV_NAMESPACE_ID');

  if (missingVars.length > 0) {
    console.error(
      `[wrangler-run] 错误：${path.basename(configPath)} 仍包含占位资源 ID（${missingVars.join(', ')}），已阻止远端操作。`,
    );
    console.error(
      '  Workers Builds：请在 Cloudflare 控制台 Settings -> Build -> Build variables and secrets 配置必填变量，并确保构建命令为 npm run build:cf。',
    );
    console.error(
      '  本地 CLI：请先设置 D1_DATABASE_ID 与 KV_NAMESPACE_ID 环境变量并运行 npm run build:cf 生成 wrangler.deploy.toml。',
    );
    process.exit(1);
  }
}

const finalArgs = configArg ? [...wranglerArgs, '-c', configArg] : wranglerArgs;

if (dryPrint) {
  console.log(JSON.stringify({ rootDir, configPath, args: finalArgs }));
  process.exit(0);
}

const repoRoot = path.resolve(__dirname, '..');
const wranglerBin = path.join(repoRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js');

if (!fs.existsSync(wranglerBin)) {
  console.error(`[wrangler-run] 错误：未找到项目本地 Wrangler（${wranglerBin}），请先在仓库根目录运行 npm install。`);
  process.exit(1);
}

const result = spawnSync(process.execPath, [wranglerBin, ...finalArgs], {
  cwd: rootDir,
  stdio: 'inherit',
});

if (result.error) {
  console.error(`[wrangler-run] 启动 Wrangler 失败：${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
