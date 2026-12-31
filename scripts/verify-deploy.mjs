const rawArgs = process.argv.slice(2);
const requireAdmin = rawArgs.includes('--require-admin');
const positionalUrl = rawArgs.find((arg) => !arg.startsWith('--'));
const rawBaseUrl = (positionalUrl ?? process.env.DEPLOY_URL ?? '').trim();

if (!rawBaseUrl) {
  console.error('用法：npm run verify:deploy -- https://finalwork.<你的子域>.workers.dev [--require-admin]');
  console.error('也可以通过环境变量 DEPLOY_URL 传入站点地址。');
  process.exit(1);
}

let baseUrl;
try {
  const parsed = new URL(rawBaseUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('协议必须是 http 或 https');
  }
  baseUrl = parsed.toString().replace(/\/+$/, '');
} catch (error) {
  console.error(`站点地址无效（${rawBaseUrl}）：${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

async function fetchCheck(pathname) {
  const target = `${baseUrl}${pathname}`;
  const response = await fetch(target, {
    method: 'GET',
    headers: { accept: '*/*' },
  });
  const contentType = response.headers.get('content-type') ?? '';
  const text = await response.text();
  let json = null;
  if (contentType.includes('application/json')) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { response, contentType, text, json };
}

const checks = [
  {
    name: '首页静态资源（Static Assets）',
    path: '/',
    validate({ response, contentType }) {
      if (response.status !== 200) {
        return { ok: false, message: `期望 HTTP 200，实际 ${response.status}` };
      }
      if (!contentType.includes('text/html')) {
        return { ok: false, message: `期望 text/html，实际 ${contentType || '无'}` };
      }
      return { ok: true, message: 'HTTP 200，已返回 index.html' };
    },
  },
  {
    name: 'SPA 子路由回退（not_found_handling）',
    path: '/schedule',
    validate({ response, contentType }) {
      if (response.status !== 200) {
        return { ok: false, message: `期望 HTTP 200，实际 ${response.status}（请检查 wrangler.toml 的 not_found_handling = "single-page-application"）` };
      }
      if (!contentType.includes('text/html')) {
        return { ok: false, message: `期望 text/html，实际 ${contentType || '无'}` };
      }
      return { ok: true, message: 'HTTP 200，子路由未返回 404' };
    },
  },
  {
    name: 'API 优先路由（run_worker_first）',
    path: '/api/__smoke_not_found__',
    validate({ response, json }) {
      if (response.status !== 404 || json?.error?.code !== 'NOT_FOUND') {
        return {
          ok: false,
          message: `期望 HTTP 404 且 error.code = NOT_FOUND，实际 ${response.status}（请检查 run_worker_first = ["/api/*"]）`,
        };
      }
      return { ok: true, message: 'HTTP 404 NOT_FOUND，/api/* 已优先进入 Worker' };
    },
  },
  {
    name: 'D1 与演示账号（/api/auth/me）',
    path: '/api/auth/me',
    validate({ response, json }) {
      if (response.status === 500 && json?.error?.code === 'DEMO_ACCOUNT_MISSING') {
        return {
          ok: false,
          message: '演示账号缺失（500 DEMO_ACCOUNT_MISSING），请先执行 worker/migrations/0001_init.sql 迁移',
        };
      }
      if (response.status !== 200 || json?.error !== null || json?.data?.isDemo !== true) {
        return {
          ok: false,
          message: `期望 HTTP 200 且 data.isDemo = true，实际 ${response.status}`,
        };
      }
      return { ok: true, message: 'HTTP 200，isDemo = true' };
    },
  },
  {
    name: 'KV 配置读取（/api/config）',
    path: '/api/config',
    validate({ response, json }) {
      const sections = json?.data?.sections;
      if (response.status !== 200 || json?.error !== null || !Array.isArray(sections) || sections.length === 0) {
        return {
          ok: false,
          message: `期望 HTTP 200 且 data.sections 非空数组，实际 ${response.status}（请检查 KV 绑定 CONFIG）`,
        };
      }
      return { ok: true, message: `HTTP 200，共 ${sections.length} 节作息` };
    },
  },
  {
    name: '公共教室数据（/api/classrooms）',
    path: '/api/classrooms?weekday=1&startSection=1&endSection=2&onlyFree=false',
    validate({ response, json }) {
      const items = json?.data?.items;
      if (response.status !== 200 || json?.error !== null || !Array.isArray(items) || items.length === 0) {
        return {
          ok: false,
          message: `期望 HTTP 200 且 data.items 非空数组，实际 ${response.status}（请确认 D1 迁移已完成）`,
        };
      }
      return { ok: true, message: `HTTP 200，返回 ${items.length} 条教室记录（total = ${json.data.total}）` };
    },
  },
  {
    name: '演示个人主页（/api/profiles/demo）',
    path: '/api/profiles/demo',
    validate({ response, json }) {
      if (
        response.status !== 200 ||
        json?.error !== null ||
        json?.data?.username !== 'demo' ||
        typeof json?.data?.readmeMd !== 'string'
      ) {
        return {
          ok: false,
          message: `期望 HTTP 200 且返回 demo 主页与 readmeMd，实际 ${response.status}（请确认已执行 0002_user_profile.sql 迁移）`,
        };
      }
      return { ok: true, message: `HTTP 200，displayName = ${json.data.displayName || '未设置'}` };
    },
  },
  {
    name: '管理后台状态（/api/admin/me）',
    path: '/api/admin/me',
    validate({ response, json }) {
      if (response.status !== 200 || json?.error !== null || typeof json?.data?.configured !== 'boolean') {
        return {
          ok: false,
          message: `期望 HTTP 200 且返回 data.configured，实际 ${response.status}`,
        };
      }
      if (requireAdmin && json.data.configured !== true) {
        return {
          ok: false,
          message:
            'ADMIN_SECRET 未在运行时生效（请在 Settings -> Variables and Secrets 以 Secret 类型添加，或运行 npm run worker:secret:admin，不要填到 Build variables）',
        };
      }
      return {
        ok: true,
        message: json.data.configured
          ? 'HTTP 200，ADMIN_SECRET 已配置'
          : 'HTTP 200，ADMIN_SECRET 未配置（如需启用 /admin，请在运行时 Variables and Secrets 中配置）',
      };
    },
  },
  {
    name: '二手市集路由回退（/market）',
    path: '/market',
    validate({ response, contentType }) {
      if (response.status !== 200 || !contentType.includes('text/html')) {
        return { ok: false, message: `期望 HTTP 200 text/html，实际 ${response.status} ${contentType}` };
      }
      return { ok: true, message: 'HTTP 200，/market 已返回 SPA 入口' };
    },
  },
  {
    name: '私聊会话接口边界（/api/chat/threads）',
    path: '/api/chat/threads',
    validate({ response, json }) {
      if (response.status !== 200 || json?.error !== null || json?.data?.authenticated !== false) {
        return {
          ok: false,
          message: `期望 HTTP 200 且 data.authenticated = false，实际 ${response.status}`,
        };
      }
      return { ok: true, message: 'HTTP 200，演示账号默认未登录私聊' };
    },
  },
];

let failed = 0;
console.log(`开始校验部署站点：${baseUrl}`);

for (const check of checks) {
  try {
    const result = await fetchCheck(check.path);
    const outcome = check.validate(result);
    if (outcome.ok) {
      console.log(`PASS  ${check.name} -> ${outcome.message}`);
    } else {
      failed += 1;
      console.error(`FAIL  ${check.name} -> ${outcome.message}`);
    }
  } catch (error) {
    failed += 1;
    console.error(`FAIL  ${check.name} -> 请求失败：${error instanceof Error ? error.message : String(error)}`);
  }
}

if (failed > 0) {
  console.error(`\n校验完成：${checks.length - failed}/${checks.length} 通过，${failed} 项失败。`);
  process.exit(1);
}

console.log(`\n校验完成：${checks.length}/${checks.length} 全部通过。`);
