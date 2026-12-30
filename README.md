<div align="center">

# 校园生活通

整合课程表、自习室查询和二手书信息板的校园 Web 应用，基于 Vue 3 + TypeScript 与 Cloudflare Workers 构建。

![Vue 3](https://img.shields.io/badge/Vue-3.5-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.1-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-Static_Assets-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![Storage](https://img.shields.io/badge/Storage-D1%20%7C%20KV%20%7C%20R2-2C3E50?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-22.14.0-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)

[功能概览](#功能概览) | [本地开发与构建](#本地开发与构建) | [配置与参数](#配置与参数) | [部署到 Cloudflare Workers](#部署到-cloudflare-workers) | [文档索引](#文档索引)

</div>

## 功能概览

- **课程表**：周/日视图切换、1～20 周与单双周过滤、时间冲突检测、下节课倒计时。
- **自习室查询**：按时段、教学楼和插座筛选空教室，支持列表与整层楼矩阵视图、收藏置顶及全天逐节占用分布。
- **二手书信息板**：书目发布与在售/已售/下架管理、多条件筛选、卡片与列表切换、R2 封面压缩上传、一键复制联系方式。
- **账号与多端适配**：注册登录与未登录共享演示账号、个人数据与公共教室隔离、JSON 备份导出/导入/重置、宽屏侧边导航与窄屏底部导航、深浅主题切换。
- **管理后台（`/admin`）**：通过 `ADMIN_SECRET` 登录，支持学期配置（KV）、全站书目管理、教学楼与教室维护、用户列表与演示账号重置。

## 技术栈与目录结构

| 层级 | 选型与说明 |
|---|---|
| 前端 | Vue 3（Composition API）、TypeScript、Vue Router 4、Vite 6、Tailwind CSS 4、MVVM 分层 |
| 后端 | Cloudflare Workers，采用同域 Workers + Static Assets 架构，启用结构化 JSON 日志与追踪 |
| 存储 | Cloudflare D1（关系型 SQL 数据库）、KV（键值配置存储）、R2（对象存储） |
| 工程与构建 | npm workspaces Monorepo，Node.js `22.14.0`，Wrangler `4.170.0` |

```text
finalwork/
├─ .nvmrc           Node.js 基线版本（22.14.0）
├─ AGENTS.md        项目规则与协作约束
├─ README.md        项目说明
├─ package.json     根 workspaces 与统一脚本
├─ wrangler.toml    Cloudflare Workers 与 Static Assets 配置
├─ scripts/         构建辅助脚本（prepare-wrangler.mjs）
├─ docs/            需求、架构、接口契约、分工与测试文档
├─ frontend/        Vue 3 + TS + Vite + Tailwind 前端工程
└─ worker/          Cloudflare Workers 后端、D1 迁移与种子数据
```

## 本地开发与构建

环境要求：Node.js `22.14.0`（见 [.nvmrc](.nvmrc)）。根目录与 `worker/` 均将 `wrangler` 锁定为 `4.170.0`（`4.172.1` 要求 Node.js ≥ `22.19.0`）。

在仓库根目录依次执行以下命令启动本地前后端：

```bash
# 1. 安装全部工作区依赖
npm install

# 2. 应用本地 D1 迁移
npm run worker:migrate:local

# 3. 启动后端开发服务（http://127.0.0.1:8787）
npm run dev:worker

# 4. 另开终端，启动前端开发服务（http://127.0.0.1:5173，/api 代理到 8787）
npm run dev:frontend
```

未携带有效会话时，后端统一使用内置演示账号（`/api/auth/me` 返回 `data.isDemo: true`）。首次访问时自动写入公共教室和示例数据。

<details>
<summary>后端只读接口快速验证</summary>

启动 `npm run dev:worker` 后，在另一个终端运行：

```bash
curl http://127.0.0.1:8787/api/auth/me
curl http://127.0.0.1:8787/api/config
curl 'http://127.0.0.1:8787/api/classrooms?weekday=1&startSection=1&endSection=2&onlyFree=false'
```

</details>

### 构建、预览与测试命令

以下命令均在仓库根目录执行：

| 命令 | 说明 |
|---|---|
| `npm run typecheck` | 执行前端与 Worker 的 TypeScript 类型检查 |
| `npm run build` | 构建前端静态产物到 `frontend/dist` |
| `npm run preview:cf` | 构建前端并在本地用 `wrangler dev` 预览同域运行效果 |
| `npm run build:cf` | 依次运行类型检查、前端构建和 `scripts/prepare-wrangler.mjs` |
| `npm run worker:deploy:dry` | 构建前端并执行 Worker 打包预检查（不实际部署） |
| `npm run worker:deploy` | 使用 `scripts/wrangler-run.mjs` 校验真实资源 ID 后部署 Worker |
| `npm run worker:deploy:cf` | 先执行远端 D1 迁移（按绑定 `DB`），再部署 Worker |
| `npm run worker:migrate:remote` | 按绑定 `DB` 对远端 D1 执行迁移 |
| `npm run worker:secret:admin` | 通过 CLI 写入线上运行时 Secret `ADMIN_SECRET` |
| `npm run worker:tail` | 实时查看线上 Worker 日志 |
| `npm run worker:rollback` | 回滚到上一个已发布的 Worker 版本 |
| `npm run verify:deploy -- <URL>` | 对线上站点执行 7 项只读健康检查 |
| `npm run worker:types` | 调整绑定后重新生成 `worker/worker-configuration.d.ts` |
| `npm test` | 运行前端规则测试 |
| `npm run test:deploy` | 运行部署辅助脚本单元测试 |
| `npm run test:ui` | 运行 Playwright 界面测试（需先启动本地 Worker 和前端，并安装 Google Chrome） |

`npm run test:ui` 会注册测试账号，请使用独立测试数据库。

## 配置与参数

### 运行时绑定与配置

核心配置集中于根目录 [wrangler.toml](wrangler.toml)，管理后台通过可选运行时 Secret `ADMIN_SECRET` 启用（详见 [docs/admin.md](docs/admin.md)）：

| 配置或绑定 | 类型 | 说明与默认值 |
|---|---|---|
| `DB` | D1 数据库 | 数据库名默认 `finalwork`，迁移目录 `worker/migrations`；仓库内为占位 `database_id` |
| `CONFIG` | KV 命名空间 | 键值配置存储，支持可选键 `semester:config` 覆盖默认周次与作息（缺省为第 1 周、12 节默认作息） |
| `BUCKET` | R2 存储桶 | 桶名默认 `finalwork-assets`；单文件上传上限 2 MiB，支持 JPEG/PNG/WebP |
| `[assets]` | 静态资源 | 托管 `frontend/dist`，开启 `single-page-application` 回退，`run_worker_first = ["/api/*"]` |
| `[observability]` | 日志与追踪 | 已开启 `logs` 与 `traces`，输出结构化 JSON 日志 |
| `ADMIN_SECRET` | 运行时 Secret（可选） | 启用 `/admin` 管理员后台的登录密钥；线上在 **Settings → Variables and Secrets** 配置为 Secret，本地参考 [.dev.vars.example](.dev.vars.example) 写入 `.dev.vars` |

调整 `wrangler.toml` 中的绑定后，执行 `npm run worker:types` 并提交更新后的 `worker/worker-configuration.d.ts`。请勿将个人账号的真实资源 ID 提交到仓库。

### 构建与部署环境变量

[scripts/prepare-wrangler.mjs](scripts/prepare-wrangler.mjs) 在构建时把环境变量注入配置：CI 环境（`WORKERS_CI=1`、`CF_PAGES=1`、`CI=true` 或 `CI=1`）会原地写入 `wrangler.toml`；本地环境会生成已加入 `.gitignore` 的临时文件 `wrangler.deploy.toml`。

| 变量名 | 是否必填 | 默认值与说明 |
|---|---|---|
| `D1_DATABASE_ID` | **必填** | 在 Cloudflare 控制台创建的 D1 数据库 UUID |
| `KV_NAMESPACE_ID` | **必填** | 在 Cloudflare 控制台创建的 KV Namespace ID |
| `D1_DATABASE_NAME` | 可选 | 默认 `finalwork`；仅自定义库名时填写 |
| `R2_BUCKET_NAME` | 可选 | 默认 `finalwork-assets`；R2 按桶名绑定且无 ID 字段，按默认名建桶即可，无需填写；仅自定义桶名时填写 |
| `WORKER_NAME` | 可选 | 默认 `finalwork` |
| `NODE_VERSION` | 可选 | 构建环境未自动读取 [.nvmrc](.nvmrc) 时设为 `22.14.0` |

## 部署到 Cloudflare Workers

项目采用 Workers + Static Assets 同域部署（配置见 [wrangler.toml](wrangler.toml)），构建与部署全部托管到 Cloudflare Workers Builds。`/api/*` 请求通过 `run_worker_first` 优先进入 Worker，其余路径与前端 SPA 路由由边缘静态资源层返回 `frontend/dist`。

```mermaid
flowchart LR
  browser["浏览器"] -->|"静态资源与页面路由"| assets["Static Assets (frontend/dist)"]
  browser -->|"/api/*"| worker["Cloudflare Worker (worker/src/index.ts)"]
  worker --> d1["D1 (DB)"]
  worker --> kv["KV (CONFIG)"]
  worker --> r2["R2 (BUCKET)"]
```

### 前置条件

准备一个 GitHub 账号和一个 Cloudflare 账号即可，无需在本地安装 Node.js 或 Wrangler CLI。如需使用对象存储，请先在 Cloudflare 控制台开通 R2。

### 步骤 1：Fork 本仓库

在 GitHub 打开本仓库，点击右上角 **Fork**，将仓库复制到你的 GitHub 账号下。后续上游更新代码时，在你的 Fork 仓库点击 **Sync fork** 同步，Workers Builds 会自动重新构建和部署。

### 步骤 2：在 Cloudflare 控制台创建存储资源

**D1、KV、R2 三个资源都必须提前创建。**登录 Cloudflare 控制台后依次创建：

1. **D1 数据库**（必须创建）：进入 **Storage & Databases** → **D1 SQL Database** → **Create**，名称填写 `finalwork`。创建完成后复制 **Database ID**（UUID）。
2. **KV 命名空间**（必须创建）：进入 **Storage & Databases** → **Workers KV** → **Create a namespace**，名称填写 `CONFIG`。创建完成后复制命名空间 **ID**。
3. **R2 存储桶**（必须开通并创建）：进入 **R2 Object Storage**（首次使用先按提示开通）→ **Create bucket**，名称填写 `finalwork-assets`。

> [!IMPORTANT]
> R2 按账号内唯一的 `bucket_name` 绑定，没有 ID 字段；按默认名 `finalwork-assets` 创建即可，无需填变量。
> 如需自定义数据库名、存储桶名或 Worker 名称，可在步骤 4 通过可选构建变量覆盖。不要将真实资源 ID 提交到仓库，也不要在控制台 **Settings → Bindings** 手动绑定（会被 `wrangler deploy` 按 `wrangler.toml` 覆盖）。

### 步骤 3：在控制台初始化 D1 数据表

打开刚创建的 D1 数据库 `finalwork`，切换到 **Console** 标签页，将 [worker/migrations/0001_init.sql](worker/migrations/0001_init.sql) 中的全部 SQL 粘贴进去并执行，创建表结构和内置演示账号。后续 `worker/migrations/` 新增 SQL 文件时，按同样方式补执行。

初始化数据的处理规则如下：

- 公共教室数据（[worker/seed/classrooms.json](worker/seed/classrooms.json)）和示例数据会在首次访问时由 [worker/src/seed.ts](worker/src/seed.ts) 自动写入，不用手动导入。
- KV 键 `semester:config` 为可选项。不填写时，Worker 使用 [worker/src/lib/config.ts](worker/src/lib/config.ts) 中的默认值（第 1 周和 12 节默认作息）。如需自定义校历作息，可在 KV 命名空间 `CONFIG` 的 **KV Pairs** 页面手动新增键 `semester:config`；写入时会覆盖整套 `sections` 列表，自定义时请填写完整节次。

### 步骤 4：接入 Fork 仓库并配置构建与变量

在 Cloudflare 控制台进入 **Workers & Pages** → **Create** → **Import a repository**，授权并选中你的 Fork 仓库。然后在构建配置页（或部署后的 **Settings** → **Build**）按以下内容填写：

| 配置项 | 值 |
|---|---|
| Worker 名称 | `finalwork`（与根目录 `wrangler.toml` 的 `name` 一致） |
| Production branch | `main` |
| Root directory | `/` |
| Build command | `npm run build:cf` |
| Deploy command | `npx wrangler deploy` |

接着在 **Settings** → **Build** → **Build variables and secrets**（构建变量）中添加以下变量：

| 变量名 | 是否必填 | 说明 |
|---|---|---|
| `D1_DATABASE_ID` | **必填** | 步骤 2 复制的 D1 数据库 UUID |
| `KV_NAMESPACE_ID` | **必填** | 步骤 2 复制的 KV Namespace ID |
| `D1_DATABASE_NAME` | 可选 | D1 数据库名，默认 `finalwork`；仅改名时填写 |
| `R2_BUCKET_NAME` | 可选 | R2 存储桶名，默认 `finalwork-assets`；按默认名建桶即可免填，仅改名时填写 |
| `WORKER_NAME` | 可选 | Worker 名称，默认 `finalwork` |
| `NODE_VERSION` | 可选 | 构建环境未自动读取 [.nvmrc](.nvmrc) 时设为 `22.14.0` |

> [!WARNING]
> **Build variables and secrets 仅在 CI 构建阶段有效，不会暴露给 Worker 运行时。**
> `ADMIN_SECRET` 为**可选（启用 `/admin` 时必填）**。如需启用管理后台，请在部署后打开 **Workers & Pages** → `finalwork` → **Settings** → **Variables and Secrets**（运行时配置），以 **Secret** 类型添加 `ADMIN_SECRET`。填到构建变量里会导致后台接口返回 `503`。

保存并触发构建部署。`npm run build:cf` 会执行类型检查、前端构建和 [scripts/prepare-wrangler.mjs](scripts/prepare-wrangler.mjs)，校验变量格式后写入 `wrangler.toml`；如果缺少必填变量或格式不正确，构建会报错并中止。

如需通过本地 Wrangler CLI 部署、自动执行远端 D1 迁移、接入外部 CI 或了解回滚限制，见 [docs/deployment.md](docs/deployment.md)。

### 步骤 5：验证线上站点

部署完成后，在浏览器打开控制台生成的 Worker 域名（格式如 `https://finalwork.<你的子域>.workers.dev`），或直接运行只读验收脚本：

```bash
npm run verify:deploy -- https://finalwork.<你的子域>.workers.dev
```

也可以手动核对以下项目：

- 页面能正常加载课程表、自习室和二手书示例数据，刷新子路由不出现 `404`。
- 直接访问 `/api/auth/me` 和 `/api/config`，返回 HTTP `200` 且 `error` 为 `null`；未登录时 `/api/auth/me` 的 `data.isDemo` 为 `true`。
- 注册并登录后可验证个人数据隔离与封面上传。
- 排查线上异常时，在控制台进入 **Workers & Pages** → `finalwork` → **Observability** 查看结构化 JSON 日志和追踪记录。

### 常见问题

| 现象或报错 | 原因 | 处理方式 |
|---|---|---|
| `[prepare-wrangler] 错误：检测到占位资源 ID` | 构建变量缺少 `D1_DATABASE_ID` 或 `KV_NAMESPACE_ID` | 在 **Settings** → **Build** → **Build variables and secrets** 补齐必填变量后重新构建 |
| `/admin` 登录返回 `503`（`ADMIN_NOT_CONFIGURED`） | `ADMIN_SECRET` 未配置，或误填到构建变量 | 在 **Settings** → **Variables and Secrets** 以 **Secret** 类型添加 `ADMIN_SECRET` |
| 接口返回 `500`（`DEMO_ACCOUNT_MISSING`） | 远端 D1 尚未初始化数据表 | 按步骤 3 在 D1 **Console** 粘贴执行 `worker/migrations/0001_init.sql` |
| `wrangler deploy` 报 R2 存储桶不存在 | 未开通 R2、未创建 `finalwork-assets`，或自定义桶名未传入 | 先开通 R2 并建好对应存储桶；如使用自定义桶名，在构建变量中填写 `R2_BUCKET_NAME` |
| 控制台无法创建 R2 存储桶 | Cloudflare 账号尚未开通 R2 | 先在 **R2 Object Storage** 按提示开通，再创建存储桶 |
| 构建报 Node.js 版本与 Wrangler 不兼容 | 构建环境未采用 `22.14.0` | 在构建变量中添加 `NODE_VERSION=22.14.0` 后重新部署 |

## 文档索引

| 文档 | 内容 |
|---|---|
| [AGENTS.md](AGENTS.md) | 项目规则、协作约束与 Git 工作流 |
| [docs/tech-stack.md](docs/tech-stack.md) | 技术栈与 Cloudflare 存储分工 |
| [docs/deployment.md](docs/deployment.md) | Cloudflare Workers 部署流程（Workers Builds、CLI、外部 CI、验收与回滚） |
| [docs/common.md](docs/common.md) | 公共基础功能、账号会话与数据隔离边界 |
| [docs/interactions.md](docs/interactions.md) | 通用交互规则与边界场景 |
| [docs/schedule.md](docs/schedule.md) | 课程表模块功能与字段说明 |
| [docs/classroom.md](docs/classroom.md) | 自习室查询模块功能与接口说明 |
| [docs/books.md](docs/books.md) | 二手书信息板模块功能与封面上传说明 |
| [docs/admin.md](docs/admin.md) | 管理员后台与 `ADMIN_SECRET` 鉴权说明 |
| [docs/implementation-plan.md](docs/implementation-plan.md) | 前后端实现计划与阶段划分 |
| [docs/tech-stack-plan.md](docs/tech-stack-plan.md) | Worker 接口契约、任务清单与验证记录 |
| [docs/team.md](docs/team.md) | 四人团队分工与协作约定 |

## 团队分工

| 角色 | 成员 | 主要职责 |
|---|---|---|
| 组长 / 后端 | [@shld305](https://github.com/shld305) | 项目统筹、PR 审核合并、Workers API 与 D1/KV/R2 存储实现、迁移与种子数据 |
| 前端 | [@pircil680](https://github.com/pircil680) | Vue 3 + TypeScript 响应式界面、三模块交互、封面压缩上传与多端适配 |
| 答辩 / 部署 | [@HPPC114514](https://github.com/HPPC114514) | Cloudflare CI 与线上部署、远端迁移、答辩演示准备与 README 文档 |
| 测试 / bug | [@2703393201](https://github.com/2703393201) | 测试用例编制与执行、bug 跟踪回归与线上环境核验 |

详细协作约定见 [docs/team.md](docs/team.md)。
