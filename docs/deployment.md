# Cloudflare Workers 部署指南

本文档说明“校园生活通”在 Cloudflare Workers 上的三种部署方式，以及上线校验、日志追踪、自定义域名和版本回滚操作。日常快速部署可先看 [README.md](../README.md)，管理后台鉴权细则见 [docs/admin.md](admin.md)。

## 架构与路由

项目使用 Workers + Static Assets 同域部署，配置文件为根目录的 [wrangler.toml](../wrangler.toml)。静态文件、前端路由和后端接口都由同一个 Worker 承载。

```mermaid
flowchart LR
  browser["浏览器"] -->|"静态资源与页面路由"| assets["Static Assets (frontend/dist)"]
  browser -->|"/api/*"| worker["Cloudflare Worker (worker/src/index.ts)"]
  worker --> d1["D1 (DB)"]
  worker --> kv["KV (CONFIG)"]
  worker --> r2["R2 (BUCKET)"]
```

### 请求分流规则

| 配置项 | 当前值 | 作用 |
|---|---|---|
| `[assets].directory` | `frontend/dist` | 托管 Vite 构建产物，命中静态文件时直接从边缘返回 |
| `[assets].not_found_handling` | `"single-page-application"` | 访问 `/schedule`、`/rooms`、`/books`、`/admin` 等前端路由时返回 `index.html`，刷新不报 `404` |
| `[assets].run_worker_first` | `["/api/*"]` | `/api/*` 请求先进入 Worker，不走静态资源回退，未知接口返回 JSON `404` |

### 绑定与运行时配置

| 绑定或字段 | 类型 | 用途与默认值 |
|---|---|---|
| `DB` | D1 数据库 | 存储用户、会话、课程、教学楼、教室、占用、书目、收藏和偏好；默认数据库名 `finalwork`，迁移目录 `worker/migrations` |
| `CONFIG` | KV 命名空间 | 存储可选键 `semester:config`（默认第 1 周和 12 节作息） |
| `BUCKET` | R2 存储桶 | 存储二手书封面和 JSON 备份快照；默认桶名 `finalwork-assets` |
| `compatibility_date` | 运行时基线 | 当前为 `2026-12-01`（匹配 `wrangler@4.170.0` 内置的 `workerd@1.20261129.1`；`2026-08-04` 及之后默认启用 `nodejs_compat`） |
| `[observability]` | 日志与追踪 | 已同时开启 `logs` 和 `traces`，采样率均为 `1`，并输出结构化 JSON 日志 |
| `ADMIN_SECRET` | 运行时 Secret（可选） | 启用 `/admin` 管理后台的登录密钥；未配置时受保护接口返回 HTTP `503` |

仓库内 `wrangler.toml` 的 D1 和 KV 资源 ID 均为全 0 占位值。真实资源 ID 通过环境变量注入，不要提交到 Git 仓库。

### 必须准备的资源与变量总览

下表列出部署前必须提前创建的资源，以及各变量是否必填、应该填到哪里：

| 项目 | 提前创建资源 | 对应变量或密钥 | 是否必填 | 配置位置 |
|---|---|---|---|---|
| D1 数据库（默认名 `finalwork`） | **必须创建**，并执行建表迁移 | `D1_DATABASE_ID`（UUID） | **必填** | `Settings → Build → Build variables and secrets` |
| D1 数据库名覆盖 | 同上 | `D1_DATABASE_NAME`（默认 `finalwork`） | 可选（改库名时填） | `Settings → Build → Build variables and secrets` |
| KV 命名空间（默认名 `CONFIG`） | **必须创建** | `KV_NAMESPACE_ID`（32 位十六进制） | **必填** | `Settings → Build → Build variables and secrets` |
| R2 存储桶（默认名 `finalwork-assets`） | **必须开通并创建** | `R2_BUCKET_NAME`（默认 `finalwork-assets`） | 可选（改桶名时填） | `Settings → Build → Build variables and secrets` |
| Worker 名称覆盖 | 无需 | `WORKER_NAME`（默认 `finalwork`） | 可选 | `Settings → Build → Build variables and secrets` |
| 构建期 Node.js 版本 | 无需 | `NODE_VERSION`（建议 `22.14.0`） | 可选 | `Settings → Build → Build variables and secrets` |
| 管理员后台密钥 | 无需 | `ADMIN_SECRET` | 启用 `/admin` 时**必填**，否则可选 | `Settings → Variables and Secrets`（运行时，**Secret** 类型）或 `npm run worker:secret:admin` |

> [!IMPORTANT]
> **R2 为什么没有 ID 变量？**
> R2 按账号内唯一的 `bucket_name` 绑定，没有 UUID 或 32 位 ID 字段。只要你提前开通 R2 并建好同名存储桶 `finalwork-assets`，`wrangler deploy` 会直接绑定，不用填变量。只有使用自定义桶名时，才需要填可选变量 `R2_BUCKET_NAME`。如果桶尚未创建，部署时会因找不到桶名而报错。
>
> **不要在控制台 `Settings → Bindings` 手动绑定。**
> `wrangler.toml` 是绑定的唯一配置源。每次执行 `wrangler deploy`，Wrangler 都会按 `wrangler.toml` 的声明覆盖控制台里的手动修改。

## 方式一：Cloudflare Workers Builds（推荐）

Workers Builds 是 Cloudflare 原生的 Git 集成 CI/CD。配置分为两部分：

- **仓库内的 `wrangler.toml`**：管理 Worker 名称、入口、兼容日期、Static Assets 路由、D1/KV/R2 绑定和可观测性。
- **Cloudflare 控制台 Settings → Build**：管理关联仓库、分支触发规则、构建与部署命令，以及构建期环境变量。

> [!WARNING]
> **构建变量和运行时 Secret 是两套独立配置。**
> **Settings → Build → Build variables and secrets** 里的变量只在 CI 构建容器内生效（供 `npm run build:cf` 读取），**不会**注入 Worker 运行时。
> `ADMIN_SECRET` 必须配在 **Settings → Variables and Secrets**（运行时，类型选 **Secret**），否则 `/admin` 登录会返回 `503`。

### 1. Fork 仓库

在 GitHub 打开本仓库，点击右上角 **Fork**。后续上游更新时，在你的 Fork 页面点击 **Sync fork**，Workers Builds 会自动重新构建和部署。

### 2. 创建存储资源

登录 Cloudflare 控制台，依次创建以下资源：

1. **D1 数据库**：进入 **Storage & Databases** → **D1 SQL Database** → **Create**，名称填 `finalwork`。创建后记录 **Database ID**（UUID）。
2. **KV 命名空间**：进入 **Storage & Databases** → **Workers KV** → **Create a namespace**，名称填 `CONFIG`。创建后记录命名空间 **ID**。
3. **R2 存储桶**：进入 **R2 Object Storage**（首次使用先开通）→ **Create bucket**，名称填 `finalwork-assets`。

### 3. 接入仓库并填写构建参数

进入 **Workers & Pages** → **Create** → **Import a repository**，授权并选中你的 Fork 仓库。在构建配置页（或创建后的 **Settings** → **Build**）按表填写：

| 配置项 | 值 |
|---|---|
| Worker 名称 | `finalwork` |
| Production branch | `main` |
| Root directory | `/` |
| Build command | `npm run build:cf` |
| Deploy command | `npx wrangler deploy`（仅部署代码）或 `npm run worker:deploy:cf`（部署前自动执行远端 D1 迁移） |
| Preview command（可选） | 非生产分支默认 `npx wrangler preview`；若只想生成版本预览链接，可改为 `npx wrangler versions upload` |

> [!TIP]
> 第一次使用 Workers Builds 建议先填 `npx wrangler deploy`，按步骤 4 手动执行一次初始 SQL 迁移。若改用 `npm run worker:deploy:cf`，请确认 Workers Builds 使用的 API Token 具备 **D1: Edit** 权限。

### 4. 配置构建变量与运行时 Secret

**（1）构建变量（Settings → Build → Build variables and secrets）**

| 变量名 | 是否必填 | 说明 |
|---|---|---|
| `D1_DATABASE_ID` | 必填 | D1 数据库 UUID，脚本会校验格式且拒绝全 0 占位值 |
| `KV_NAMESPACE_ID` | 必填 | 32 位十六进制 KV Namespace ID |
| `D1_DATABASE_NAME` | 可选 | D1 数据库名，默认 `finalwork` |
| `R2_BUCKET_NAME` | 可选 | R2 存储桶名，默认 `finalwork-assets` |
| `WORKER_NAME` | 可选 | Worker 名称，默认 `finalwork` |
| `NODE_VERSION` | 可选 | Cloudflare 构建镜像默认使用较新的 Node.js，如需锁定版本请填 `22.14.0` |

**（2）运行时 Secret（Settings → Variables and Secrets）**

如需启用 `/admin` 管理后台，打开 **Workers & Pages** → `finalwork` → **Settings** → **Variables and Secrets** → **Add**，选择 **Secret** 类型，名称填 `ADMIN_SECRET`，填入自定义强密钥并部署。

### 5. 初始化 D1 数据表

如果 Deploy command 使用 `npx wrangler deploy`，打开 D1 数据库 `finalwork` 的 **Console** 标签页，粘贴并执行 [worker/migrations/0001_init.sql](../worker/migrations/0001_init.sql) 的全部内容。后续 `worker/migrations/` 新增 SQL 文件时，按同样方式补执行。

公共教室数据和示例课表/书目会在首次访问接口时由 [worker/src/seed.ts](../worker/src/seed.ts) 自动写入，不用手动导入。KV 键 `semester:config` 为可选项；未配置时使用 [worker/src/lib/config.ts](../worker/src/lib/config.ts) 的默认值。

## 方式二：本地 Wrangler CLI 部署

适合需要从终端创建资源、执行 D1 迁移、设置 Secret 或排查构建问题的场景。环境要求为 Node.js `22.14.0`（见 [.nvmrc](../.nvmrc)），仓库已将 Wrangler 锁定为 `4.170.0`。

### 1. 安装依赖并登录 Cloudflare

```bash
npm install
npx wrangler login
npx wrangler whoami
```

### 2. 创建线上资源

```bash
npx wrangler d1 create finalwork
npx wrangler kv namespace create CONFIG
npx wrangler r2 bucket create finalwork-assets
```

命令输出中分别记下 D1 的 `database_id`（UUID）和 KV 的 `id`（32 位十六进制字符串）。

### 3. 生成本地部署配置

```bash
export D1_DATABASE_ID="<你的 D1 UUID>"
export KV_NAMESPACE_ID="<你的 KV ID>"
# 可选：覆盖默认资源名或 Worker 名
# export D1_DATABASE_NAME="finalwork"
# export R2_BUCKET_NAME="finalwork-assets"
# export WORKER_NAME="finalwork"

npm run build:cf
```

非 CI 环境下，`scripts/prepare-wrangler.mjs` 会校验变量格式并生成已被 `.gitignore` 忽略的 `wrangler.deploy.toml`，不会改动仓库内的 `wrangler.toml`。后续 `worker:migrate:remote`、`worker:deploy`、`worker:secret:admin`、`worker:rollback` 和 `worker:tail` 都会通过 `scripts/wrangler-run.mjs` 自动读取该文件。

### 4. 执行远端 D1 迁移与配置 Secret

```bash
# 按绑定名 DB 对远端数据库执行未应用的迁移（非交互环境会自动备份并跳过确认）
npm run worker:migrate:remote

# 可选：启用 /admin 管理后台（wrangler secret put 会立即创建新版本并部署）
npm run worker:secret:admin
```

本地开发调试管理后台时，复制 [.dev.vars.example](../.dev.vars.example) 为 `.dev.vars` 并填入测试密钥。`.dev.vars` 已加入 `.gitignore`，不会上传到线上。

### 5. 预检并部署

```bash
npm run worker:deploy:dry
npm run worker:deploy
```

只想上传新版本、暂不切流到线上时，可运行 `npm run worker:versions:upload` 生成 Version URL。

## 方式三：外部 CI（如 GitHub Actions）要点

如果你使用 GitHub Actions 或其他外部 CI 部署，需要在 CI 的 Secret 管理中配置以下两项：

- `CLOUDFLARE_API_TOKEN`：Account 级自定义 Token。部署 Worker 需要 **Workers Scripts: Edit**；执行 `worker:migrate:remote` 需要额外加上 **D1: Edit**。
- `CLOUDFLARE_ACCOUNT_ID`：Cloudflare 账号 ID。

构建与部署步骤与本地 CLI 一致：

```bash
npm ci
npm run build:cf
npm run worker:deploy:cf
```

CI 环境会自动带有 `CI=true`，`scripts/prepare-wrangler.mjs` 会在临时工作目录原地写入 `wrangler.toml`。注意把 `D1_DATABASE_ID` 和 `KV_NAMESPACE_ID` 传入 `build:cf` 步骤。

## 上线验证、运维与回滚

### 1. 一键只读验收

部署完成后，在本地终端执行只读校验脚本：

```bash
npm run verify:deploy -- https://finalwork.<你的子域>.workers.dev
```

如果你启用了 `/admin` 管理后台，可以加上 `--require-admin`，强制校验 `ADMIN_SECRET` 是否已在运行时生效：

```bash
npm run verify:deploy -- https://finalwork.<你的子域>.workers.dev --require-admin
```

脚本会依次检查 7 项内容：

1. `GET /` 返回 HTTP `200` 和 `text/html`（Static Assets 正常）。
2. `GET /schedule` 返回 HTTP `200` 和 `text/html`（SPA 路由回退正常）。
3. `GET /api/__smoke_not_found__` 返回 HTTP `404` 且 `error.code === "NOT_FOUND"`（`/api/*` 优先进入 Worker）。
4. `GET /api/auth/me` 返回 HTTP `200` 且 `data.isDemo === true`（D1 迁移和演示账号正常）。
5. `GET /api/config` 返回 HTTP `200` 且 `sections` 非空（KV 配置读取正常）。
6. `GET /api/classrooms?...` 返回 HTTP `200` 且 `items` 非空（公共教室种子已初始化）。
7. `GET /api/admin/me` 返回 HTTP `200` 和 `data.configured` 状态。

### 2. 日志、追踪与实时排查

- 控制台查看：进入 **Workers & Pages** → `finalwork` → **Observability**，可检索结构化 JSON 日志（字段含 `method`、`path`、`status`、`durationMs`、`userId`）并查看 Traces。
- 命令行实时查看：`npm run worker:tail`。

### 3. 自定义域名

在控制台进入 **Workers & Pages** → `finalwork` → **Settings** → **Domains & Routes** → **Add** → **Custom Domain**，输入已在 Cloudflare 托管 DNS 的域名，保存后会自动签发证书并绑定路由。

### 4. 版本回滚与限制

需要回退上一版代码时，可以在控制台 **Deployments** 页面回滚，或在终端运行：

```bash
npm run worker:rollback
```

按 Cloudflare 官方说明，回滚有以下限制：

- 仅保留最近 100 个已发布版本；超过 30 天且不在最近 100 个版本或当前线上流量中的版本会自动清理。
- 如果目标版本依赖的 D1 数据库、KV 命名空间或 R2 存储桶已被删除，无法回滚。
- **D1、KV、R2 中的数据不会随 Worker 代码一起回滚。**如果新版本执行了不兼容的表结构变更，回滚代码可能导致旧版本读写报错。
- 静态资源存在短暂的版本错配可能，用户未刷新的旧页面可能继续请求上一版的静态文件名。

## 常见问题

| 现象或报错 | 原因 | 处理方式 |
|---|---|---|
| `[prepare-wrangler] 错误：检测到占位资源 ID` | 构建变量缺少 `D1_DATABASE_ID` 或 `KV_NAMESPACE_ID` | 在 **Settings → Build → Build variables and secrets** 补齐必填变量后重新构建 |
| `[prepare-wrangler] 错误：... 必须是有效的 ...` | `D1_DATABASE_ID` 或 `KV_NAMESPACE_ID` 格式不对，或仍为全 0 | 确认复制的是 D1 的 UUID 和 KV 的 32 位十六进制 ID |
| `[wrangler-run] 错误：... 仍包含占位资源 ID` | 本地未生成 `wrangler.deploy.toml` 就直接执行了远端命令 | 先设置 `D1_DATABASE_ID`、`KV_NAMESPACE_ID` 并运行 `npm run build:cf` |
| 接口返回 `500`（`DEMO_ACCOUNT_MISSING`） | 远端 D1 尚未执行建表迁移 | 在 D1 **Console** 执行 `0001_init.sql`，或本地运行 `npm run worker:migrate:remote` |
| `/admin` 登录返回 `503`（`ADMIN_NOT_CONFIGURED`） | `ADMIN_SECRET` 未配置，或误填到了构建变量里 | 在 **Settings → Variables and Secrets** 以 **Secret** 类型添加 `ADMIN_SECRET`，或运行 `npm run worker:secret:admin` |
| `worker:deploy:cf` 提示 D1 权限不足 | 构建使用的 API Token 缺少 D1 权限 | 改用 `npx wrangler deploy` 并手动迁移，或为 Token 增加 **D1: Edit** 权限 |
| `wrangler deploy` 报 R2 存储桶不存在 | 未开通 R2、未创建 `finalwork-assets`，或自定义桶名未传入 | 先开通 R2 并建好对应存储桶；如使用自定义桶名，在构建变量中填写 `R2_BUCKET_NAME` |
| 控制台无法创建 R2 存储桶 | 账号尚未开通 R2 服务 | 先在 **R2 Object Storage** 按提示开通，再创建存储桶 |
| 构建报 Node.js 版本不兼容 | 构建环境未使用 Node.js `22.14.0` | 在构建变量中添加 `NODE_VERSION=22.14.0` 后重试 |

## 参考官方文档

- [Workers Builds overview](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [Workers Static Assets routing](https://developers.cloudflare.com/workers/static-assets/routing/)
- [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/)
- [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)
- [Workers Traces](https://developers.cloudflare.com/workers/observability/traces/)
- [Workers Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
