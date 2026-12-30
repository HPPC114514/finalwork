import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const prepareScript = path.join(repoRoot, 'scripts', 'prepare-wrangler.mjs');
const wranglerRunScript = path.join(repoRoot, 'scripts', 'wrangler-run.mjs');
const sourceToml = fs.readFileSync(path.join(repoRoot, 'wrangler.toml'), 'utf8');

const VALID_D1_ID = '11111111-2222-3333-4444-555555555555';
const VALID_KV_ID = 'abcdef0123456789abcdef0123456789';

const tempDirs = [];

function makeTempProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finalwork-deploy-test-'));
  fs.writeFileSync(path.join(dir, 'wrangler.toml'), sourceToml, 'utf8');
  tempDirs.push(dir);
  return dir;
}

function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of [
    'WORKERS_CI',
    'CF_PAGES',
    'CI',
    'D1_DATABASE_ID',
    'D1_DATABASE_NAME',
    'KV_NAMESPACE_ID',
    'R2_BUCKET_NAME',
    'WORKER_NAME',
    'WRANGLER_CONFIG',
  ]) {
    delete env[key];
  }
  return { ...env, ...extra };
}

function runNode(scriptPath, args, extraEnv = {}) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    encoding: 'utf8',
    env: cleanEnv(extraEnv),
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('prepare-wrangler.mjs', () => {
  it('CI 模式缺少必填变量时报错并提示正确的后台路径', () => {
    const dir = makeTempProject();
    const res = runNode(prepareScript, ['--root', dir], { WORKERS_CI: '1' });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /Settings -> Build -> Build variables and secrets/);
    assert.match(res.stderr, /D1_DATABASE_ID/);
    assert.match(res.stderr, /KV_NAMESPACE_ID/);
  });

  it('D1_DATABASE_ID 非 UUID 时校验失败', () => {
    const dir = makeTempProject();
    const res = runNode(prepareScript, ['--root', dir], {
      D1_DATABASE_ID: 'not-a-uuid',
      KV_NAMESPACE_ID: VALID_KV_ID,
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /D1_DATABASE_ID/);
  });

  it('KV_NAMESPACE_ID 非 32 位十六进制时校验失败', () => {
    const dir = makeTempProject();
    const res = runNode(prepareScript, ['--root', dir], {
      D1_DATABASE_ID: VALID_D1_ID,
      KV_NAMESPACE_ID: 'short-id',
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /KV_NAMESPACE_ID/);
  });

  it('WORKER_NAME 或 R2_BUCKET_NAME 格式非法时校验失败', () => {
    const dir = makeTempProject();
    const badWorker = runNode(prepareScript, ['--root', dir], {
      D1_DATABASE_ID: VALID_D1_ID,
      KV_NAMESPACE_ID: VALID_KV_ID,
      WORKER_NAME: 'Invalid_Name',
    });
    assert.notEqual(badWorker.status, 0);
    assert.match(badWorker.stderr, /WORKER_NAME/);

    const badBucket = runNode(prepareScript, ['--root', dir], {
      D1_DATABASE_ID: VALID_D1_ID,
      KV_NAMESPACE_ID: VALID_KV_ID,
      R2_BUCKET_NAME: '-bad-bucket-',
    });
    assert.notEqual(badBucket.status, 0);
    assert.match(badBucket.stderr, /R2_BUCKET_NAME/);
  });

  it('本地模式提供完整变量时生成 wrangler.deploy.toml 且不修改 wrangler.toml', () => {
    const dir = makeTempProject();
    const res = runNode(prepareScript, ['--root', dir], {
      D1_DATABASE_ID: VALID_D1_ID,
      D1_DATABASE_NAME: 'campus-db',
      KV_NAMESPACE_ID: VALID_KV_ID,
      R2_BUCKET_NAME: 'campus-bucket',
      WORKER_NAME: 'campus-app',
    });
    assert.equal(res.status, 0, res.stderr);

    const original = fs.readFileSync(path.join(dir, 'wrangler.toml'), 'utf8');
    assert.equal(original, sourceToml);

    const deployed = fs.readFileSync(path.join(dir, 'wrangler.deploy.toml'), 'utf8');
    assert.match(deployed, new RegExp(`name = "campus-app"`));
    assert.match(deployed, new RegExp(`database_name = "campus-db"`));
    assert.match(deployed, new RegExp(`database_id = "${VALID_D1_ID}"`));
    assert.match(deployed, new RegExp(`id = "${VALID_KV_ID}"`));
    assert.match(deployed, new RegExp(`bucket_name = "campus-bucket"`));
  });

  it('本地模式只提供部分必填变量时报错且不生成 wrangler.deploy.toml', () => {
    const dir = makeTempProject();
    const res = runNode(prepareScript, ['--root', dir], {
      D1_DATABASE_ID: VALID_D1_ID,
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /KV_NAMESPACE_ID/);
    assert.equal(fs.existsSync(path.join(dir, 'wrangler.deploy.toml')), false);
  });

  it('CI 模式提供完整变量时原地更新 wrangler.toml', () => {
    const dir = makeTempProject();
    const res = runNode(prepareScript, ['--root', dir], {
      WORKERS_CI: '1',
      D1_DATABASE_ID: VALID_D1_ID,
      KV_NAMESPACE_ID: VALID_KV_ID,
    });
    assert.equal(res.status, 0, res.stderr);

    const updated = fs.readFileSync(path.join(dir, 'wrangler.toml'), 'utf8');
    assert.match(updated, new RegExp(`database_id = "${VALID_D1_ID}"`));
    assert.match(updated, new RegExp(`id = "${VALID_KV_ID}"`));
    assert.equal(fs.existsSync(path.join(dir, 'wrangler.deploy.toml')), false);
  });
});

describe('wrangler-run.mjs', () => {
  it('--require-real-ids 检测到占位 ID 时阻止执行', () => {
    const dir = makeTempProject();
    const res = runNode(wranglerRunScript, ['--root', dir, '--require-real-ids', '--dry-print', 'deploy']);
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /D1_DATABASE_ID/);
    assert.match(res.stderr, /KV_NAMESPACE_ID/);
  });

  it('本地模式存在 wrangler.deploy.toml 时优先使用该文件', () => {
    const dir = makeTempProject();
    const prep = runNode(prepareScript, ['--root', dir], {
      D1_DATABASE_ID: VALID_D1_ID,
      KV_NAMESPACE_ID: VALID_KV_ID,
    });
    assert.equal(prep.status, 0, prep.stderr);

    const res = runNode(wranglerRunScript, ['--root', dir, '--require-real-ids', '--dry-print', 'deploy']);
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout.trim().split('\n').at(-1));
    assert.deepEqual(parsed.args, ['deploy', '-c', 'wrangler.deploy.toml']);
  });

  it('CI 模式忽略本地 wrangler.deploy.toml，使用 wrangler.toml', () => {
    const dir = makeTempProject();
    const realToml = sourceToml
      .replace('00000000-0000-0000-0000-000000000000', VALID_D1_ID)
      .replace('00000000000000000000000000000000', VALID_KV_ID);
    fs.writeFileSync(path.join(dir, 'wrangler.toml'), realToml, 'utf8');
    fs.writeFileSync(path.join(dir, 'wrangler.deploy.toml'), sourceToml, 'utf8');

    const res = runNode(
      wranglerRunScript,
      ['--root', dir, '--require-real-ids', '--dry-print', 'deploy'],
      { WORKERS_CI: '1' },
    );
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout.trim().split('\n').at(-1));
    assert.deepEqual(parsed.args, ['deploy', '-c', 'wrangler.toml']);
  });

  it('用户显式传入 -c 时不再重复追加 -c', () => {
    const dir = makeTempProject();
    const customToml = sourceToml
      .replace('00000000-0000-0000-0000-000000000000', VALID_D1_ID)
      .replace('00000000000000000000000000000000', VALID_KV_ID);
    fs.writeFileSync(path.join(dir, 'custom.toml'), customToml, 'utf8');

    const res = runNode(wranglerRunScript, [
      '--root',
      dir,
      '--require-real-ids',
      '--dry-print',
      'deploy',
      '-c',
      'custom.toml',
    ]);
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout.trim().split('\n').at(-1));
    assert.deepEqual(parsed.args, ['deploy', '-c', 'custom.toml']);
  });
});
