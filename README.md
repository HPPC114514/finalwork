# 校园生活通

“校园生活通”是 AI 辅助编程课程的期末作业，整合课程表、自习室查询和二手书信息板三个模块。项目采用前后端分目录 Monorepo 结构（根目录 npm workspaces 统一管理）：前端使用 Vue 3 + TypeScript（MVVM 分层），后端基于 Cloudflare Workers，存储使用 D1、KV 和 R2。

## 目录结构

```text
finalwork/
├─ .editorconfig    编辑器格式规范
├─ .gitignore       Git 忽略规则
├─ .nvmrc           Node 基线版本（22.14.0）
├─ AGENTS.md        项目入口指引与协作约束
├─ README.md        项目说明
├─ package.json     根 npm workspaces 与统一脚本
├─ wrangler.toml    Cloudflare Workers 统一配置（含 Static Assets）
├─ scripts/         构建辅助脚本（如 prepare-wrangler.mjs）
├─ docs/            需求、技术栈、分工、实现计划与执行方案
├─ frontend/        Vue 3 + TS + Vite + Tailwind 前端工程
└─ worker/          Cloudflare Workers 后端（源码、D1 迁移与种子数据）
```

## 当前进度

- 后端（`worker/`）已完成阶段 0～5 的必做接口与数据隔离专项验证，包含账号鉴权、课程、教室与占用分布、二手书、收藏、学期配置、个人偏好、封面上传与读取、备份导出/导入/清空接口。
- 前端（`frontend/`）通过 Worker API 实现课程表、自习室、二手书、账号和备份。未登录访客共享演示账号。
- 验证记录见 [docs/tech-stack-plan.md](docs/tech-stack-plan.md) 第 10 节。

## 页面演示与后端验证

本地运行需先执行 D1 迁移，再分别启动 Worker 和前端开发服务。旧浏览器模拟账号与备份不能直接用于 Worker。

验证后端时，先按下文执行本地迁移并启动 Worker，再在另一个终端请求以下只读接口。

```sh
curl http://127.0.0.1:8787/api/auth/me
curl http://127.0.0.1:8787/api/config
curl 'http://127.0.0.1:8787/api/classrooms?weekday=1&startSection=1&endSection=2&onlyFree=false'
```

未携带有效会话时，身份接口返回的 `data.isDemo` 为 true。所有未登录访问者共用一个后端演示账号，修改或清空其数据会影响其他演示用户。联调请参阅 [Worker 接口契约](docs/tech-stack-plan.md#5-worker-接口契约) 和[备份与账号边界](docs/common.md)。

## 本地运行

项目基线 Node 版本为 `22.14.0`，`worker/package.json` 已将 `wrangler` 锁定为 `4.170.0`（4.172.1 要求 Node ≥ 22.19.0）。以下命令均在仓库根目录执行：

```bash
# 安装全部工作区依赖
npm install

# 应用本地 D1 迁移
npm run worker:migrate:local

# 启动后端本地开发服务（http://127.0.0.1:8787）
npm run dev:worker

# 启动前端开发服务（http://127.0.0.1:5173，/api 代理到 8787）
npm run dev:frontend

# 界面测试需要启动本地 Worker 和前端并安装 Google Chrome。测试会注册账号，请使用独立测试数据库。
npm test
npm run test:ui

# 前后端类型检查
npm run typecheck

# 前端构建
npm run build

# 后端打包检查（不实际部署）
npm run worker:deploy:dry
```

`wrangler.toml` 中 D1 的 `database_id` 与 KV 的 `id` 当前为本地开发占位值。使用 Cloudflare Workers Builds（Git 集成）部署时，通过构建变量注入真实 ID（见下文），无需将账号资源 ID 提交到仓库。调整绑定后执行 `npm run worker:types` 并提交 `worker/worker-configuration.d.ts`。

## Cloudflare Workers Builds（Git 集成）部署配置

项目采用 **Workers + Static Assets** 同域统一部署（`/api/*` 优先走 Worker，其余静态资源与 SPA 路由直接由边缘静态资源层托管），在 Cloudflare 控制台 `Workers & Pages` → 目标 Worker → `Settings` → `Build` 中按以下配置填写：

| 配置项 | 值 |
|---|---|
| Worker 名称 | `finalwork`（与根目录 `wrangler.toml` 的 `name` 一致） |
| Root directory | `/` |
| Build command | `npm run build:cf` |
| Deploy command | `npx wrangler deploy` |

在 `Settings` → `Build` → `Variables and secrets` 中添加构建变量（由于 Wrangler 不支持在 `wrangler.toml` 内直接插值 `${VAR}`，构建命令会调用 [scripts/prepare-wrangler.mjs](scripts/prepare-wrangler.mjs) 自动注入）：

| 变量名 | 是否必填 | 说明 |
|---|---|---|
| `D1_DATABASE_ID` | 必填 | `wrangler d1 create finalwork` 生成的 D1 数据库 UUID |
| `KV_NAMESPACE_ID` | 必填 | `wrangler kv namespace create CONFIG` 生成的 KV Namespace ID |
| `D1_DATABASE_NAME` | 可选 | 默认 `finalwork` |
| `R2_BUCKET_NAME` | 可选 | 默认 `finalwork-assets`（需先在账号中创建同名 R2 桶） |
| `WORKER_NAME` | 可选 | 默认 `finalwork` |

首次部署前请在本地执行：

1. 在 Node `22.14.0` 环境下运行 `npm install`，提交生成的 `package-lock.json` 以保证 CI 可复现构建。
2. 对远端 D1 数据库应用一次迁移：
   ```bash
   D1_DATABASE_ID=<真实ID> KV_NAMESPACE_ID=<真实ID> node scripts/prepare-wrangler.mjs
   npx wrangler d1 migrations apply finalwork --remote -c wrangler.deploy.toml
   ```

## 文档入口

- [AGENTS.md](AGENTS.md)：项目规则、约束与文档目录。
- [docs/tech-stack.md](docs/tech-stack.md)：技术栈与架构约束。
- [docs/common.md](docs/common.md)：公共基础功能与数据划分边界。
- [docs/interactions.md](docs/interactions.md)：通用交互规则与边界场景。
- [docs/schedule.md](docs/schedule.md)、[docs/classroom.md](docs/classroom.md)、[docs/books.md](docs/books.md)：三个模块的功能说明。
- [docs/team.md](docs/team.md)：四人团队分工与协作约定。
- [docs/implementation-plan.md](docs/implementation-plan.md)：实现计划。
- [docs/tech-stack-plan.md](docs/tech-stack-plan.md)：前后端技术职责细化与执行方案。
