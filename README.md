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

在线演示：待补充部署链接（`https://finalwork.<你的子域>.workers.dev`）

</div>

<!-- 截图建议：在 docs/images/preview/ 上传两张核心界面截图后自动显示 -->
| 桌面宽屏 | 手机窄屏 / 深色主题 |
| :---: | :---: |
| ![桌面宽屏界面预览](docs/images/preview/desktop-overview.png) | ![手机窄屏深色主题预览](docs/images/preview/mobile-dark.png) |

## 功能概览

- **课程表**：周/日视图切换、1～20 周与单双周过滤、时间冲突检测、下节课倒计时。
- **自习室查询**：按时段、教学楼和插座筛选空教室，支持列表与整层楼矩阵视图、收藏置顶及全天逐节占用分布。
- **二手书信息板**：书目发布与在售/已售/下架管理、多条件筛选、卡片与列表切换、R2 封面压缩上传、一键复制联系方式。
- **账号与多端适配**：注册登录与未登录共享演示账号、个人数据与公共教室隔离、JSON 备份导出/导入/重置、宽屏侧边导航与窄屏底部导航、深浅主题切换。

## 技术栈与目录结构

| 层级 | 选型与说明 |
|---|---|
| 前端 | Vue 3（Composition API）、TypeScript、Vue Router 4、Vite 6、Tailwind CSS 4、MVVM 分层 |
| 后端 | Cloudflare Workers，采用同域 Workers + Static Assets 架构，启用结构化 JSON 日志与追踪 |
| 存储 | D1（关系型业务数据与公共教室）、KV（可选学期作息配置）、R2（二手书封面与导出快照） |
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

未携带有效会话时，后端统一使用内置演示账号（`/api/auth/me` 返回 `data.isDemo: true`）。首次访问时自动写入公共教室和示例数据。旧版浏览器 `localStorage` 数据与备份不兼容当前 Worker 接口。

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
| `npm run worker:types` | 调整绑定后重新生成 `worker/worker-configuration.d.ts` |
| `npm test` | 运行前端规则测试 |
| `npm run test:ui` | 运行 Playwright 界面测试（需先启动本地 Worker 和前端，并安装 Google Chrome） |

`npm run test:ui` 会注册测试账号，请使用独立测试数据库。

## 配置与参数

### 运行时绑定与配置

核心配置集中于根目录 [wrangler.toml](wrangler.toml)，不依赖额外的运行时 Secret：

| 配置或绑定 | 类型 | 说明与默认值 |
|---|---|---|
| `DB` | D1 数据库 | 数据库名默认 `finalwork`，迁移目录 `worker/migrations`；仓库内为占位 `database_id` |
| `CONFIG` | KV 命名空间 | 可选键 `semester:config` 配置全局 `currentWeek` 与作息 `sections`（缺省为第 1 周、12 节默认作息） |
| `BUCKET` | R2 存储桶 | 桶名默认 `finalwork-assets`；封面图上限 2 MiB（JPEG/PNG/WebP），导出快照每账号保留最近 5 份 |
| `[assets]` | 静态资源 | 托管 `frontend/dist`，开启 `single-page-application` 回退，`run_worker_first = ["/api/*"]` |
| `[observability]` | 日志与追踪 | 已开启 `logs` 与 `traces`，输出结构化 JSON 日志 |

调整 `wrangler.toml` 中的绑定后，执行 `npm run worker:types` 并提交更新后的 `worker/worker-configuration.d.ts`。请勿将个人账号的真实资源 ID 提交到仓库。

### 构建与部署环境变量

[scripts/prepare-wrangler.mjs](scripts/prepare-wrangler.mjs) 在构建时把环境变量注入配置：CI 环境（`WORKERS_CI=1`、`CF_PAGES=1`、`CI=true` 或 `CI=1`）会原地写入 `wrangler.toml`；本地环境会生成已加入 `.gitignore` 的临时文件 `wrangler.deploy.toml`。

| 变量名 | 是否必填 | 默认值与说明 |
|---|---|---|
| `D1_DATABASE_ID` | 必填 | `wrangler d1 create` 生成的 D1 数据库 UUID |
| `KV_NAMESPACE_ID` | 必填 | `wrangler kv namespace create` 生成的 KV Namespace ID |
| `D1_DATABASE_NAME` | 可选 | `finalwork` |
| `R2_BUCKET_NAME` | 可选 | `finalwork-assets` |
| `WORKER_NAME` | 可选 | `finalwork` |
| `NODE_VERSION` | 可选 | 构建环境未自动读取 [.nvmrc](.nvmrc) 时设为 `22.14.0` |

## 部署到 Cloudflare Workers

项目采用 Workers + Static Assets 同域部署（配置见 [wrangler.toml](wrangler.toml)）。`/api/*` 请求通过 `run_worker_first` 优先进入 Worker，其余路径与前端 SPA 路由由边缘静态资源层返回 `frontend/dist`。

```mermaid
flowchart LR
  browser["浏览器"] -->|"静态资源与页面路由"| assets["Static Assets (frontend/dist)"]
  browser -->|"/api/*"| worker["Cloudflare Worker (worker/src/index.ts)"]
  worker --> d1["D1 (DB)"]
  worker --> kv["KV (CONFIG)"]
  worker --> r2["R2 (BUCKET)"]
```

> [!NOTE]
> 下文各步骤预留了截图占位符，路径统一在 `docs/images/deploy/` 下。后续按对应文件名上传截图即可直接显示。

### 前置条件

- 准备 GitHub 账号和 Cloudflare 账号，并在 Cloudflare 控制台开通 R2 对象存储。
- 本地安装 Node.js `22.14.0`，与 [.nvmrc](.nvmrc) 及锁定的 `wrangler` `4.170.0` 一致。
- 在仓库根目录运行 `npm install` 安装依赖，再运行 `npx wrangler login` 登录 Cloudflare CLI。
- 仓库已提交 `package-lock.json`，CI 会按锁文件安装依赖。只有在修改依赖后，才需要重新运行 `npm install` 并提交更新后的 `package-lock.json`。

### 步骤 1：Fork 本仓库

在 GitHub 打开本仓库，点击右上角 **Fork**，将仓库复制到你的 GitHub 账号下。后续上游更新代码时，在你的 Fork 仓库点击 **Sync fork** 同步，Workers Builds 会自动触发重新构建和部署。

<!-- 截图建议：GitHub 仓库页面右上角 Fork 按钮与创建 Fork 确认页 -->
![步骤 1：在 GitHub 上 Fork 本仓库](docs/images/deploy/01-fork-repo.png)

### 步骤 2：创建 Cloudflare 存储资源

Worker 依赖 D1（`DB`）、KV（`CONFIG`）和 R2（`BUCKET`）三个绑定。当前代码不依赖额外的运行时 Secret。在仓库根目录依次执行以下命令：

```bash
# 创建 D1 数据库，记录输出中的 database_id（UUID）
npx wrangler d1 create finalwork

# 创建 KV 命名空间，记录输出中的 id
npx wrangler kv namespace create CONFIG

# 创建 R2 存储桶（需先在控制台开通 R2）
npx wrangler r2 bucket create finalwork-assets
```

> [!IMPORTANT]
> 命令如果提示是否自动写入 `wrangler.toml`，请选择否，避免将个人账号的资源 ID 提交到仓库。如需自定义数据库名、存储桶名或 Worker 名称，可在步骤 4 通过可选构建变量覆盖。

<!-- 截图建议：终端创建 D1 / KV / R2 的输出或 Cloudflare 控制台资源列表（注意打码账号信息） -->
![步骤 2：创建 D1、KV 和 R2 资源并记录 ID](docs/images/deploy/02-create-resources.png)

### 步骤 3：接入仓库并配置 Workers Builds

登录 Cloudflare 控制台，进入 **Workers & Pages** → **Create** → **Import a repository**，授权并选中你的 Fork 仓库。然后在 **Settings** → **Build** 中按以下配置填写：

| 配置项 | 值 |
|---|---|
| Worker 名称 | `finalwork`（与根目录 `wrangler.toml` 的 `name` 一致） |
| Production branch | `main` |
| Root directory | `/` |
| Build command | `npm run build:cf` |
| Deploy command | `npx wrangler deploy` |

`npm run build:cf` 会依次运行 `npm run typecheck`、`npm run build:frontend` 和 `node scripts/prepare-wrangler.mjs`。在 CI 环境下，脚本会把构建变量原地写回 `wrangler.toml`；如果仍残留占位 ID，脚本会报错并中止构建。Workers Builds 会读取 [.nvmrc](.nvmrc) 中的 Node.js `22.14.0`。

<!-- 截图建议：Cloudflare Workers Builds 导入仓库与 Build command / Deploy command 配置界面 -->
![步骤 3：配置 Cloudflare Workers Builds 构建命令](docs/images/deploy/03-workers-builds-config.png)

### 步骤 4：配置构建变量

Wrangler 不支持在 `wrangler.toml` 中插值环境变量。请在 **Settings** → **Build** → **Variables and secrets** 中添加以下构建变量（说明与上文“配置与参数”一致）：

| 变量名 | 是否必填 | 说明 |
|---|---|---|
| `D1_DATABASE_ID` | 必填 | 步骤 2 生成的 D1 数据库 UUID |
| `KV_NAMESPACE_ID` | 必填 | 步骤 2 生成的 KV Namespace ID |
| `D1_DATABASE_NAME` | 可选 | D1 数据库名，默认 `finalwork` |
| `R2_BUCKET_NAME` | 可选 | R2 存储桶名，默认 `finalwork-assets` |
| `WORKER_NAME` | 可选 | Worker 名称，默认 `finalwork` |

如果构建环境没有自动匹配 Node.js 版本，可以额外添加 `NODE_VERSION=22.14.0`。保存配置后，在控制台触发首次构建和部署，或向你的 Fork 仓库推送一次提交。

<!-- 截图建议：Settings -> Build -> Variables and secrets 变量配置页面（注意隐藏真实 ID） -->
![步骤 4：配置 Workers Builds 构建变量](docs/images/deploy/04-build-variables.png)

### 步骤 5：执行远端 D1 数据库迁移

`npm run build:cf` 不会自动执行远端 D1 迁移。首次部署时，以及后续 `worker/migrations/` 新增 SQL 文件时，都需要在本地对远端 D1 执行一次迁移，创建业务表和内置演示账号。未执行迁移时，接口会返回 HTTP `500`（`DEMO_ACCOUNT_MISSING`）。

```bash
# 本地生成含真实资源 ID 的临时配置 wrangler.deploy.toml（已加入 .gitignore，不修改 wrangler.toml）
D1_DATABASE_ID=<真实D1_UUID> KV_NAMESPACE_ID=<真实KV_ID> node scripts/prepare-wrangler.mjs

# 对远端 D1 应用迁移（若自定义了 D1_DATABASE_NAME，需在上一条命令中一并传入并替换这里的数据库名）
npx wrangler d1 migrations apply finalwork --remote -c wrangler.deploy.toml
```

初始化数据的处理规则如下：

- 公共教学楼与教室数据（[worker/seed/classrooms.json](worker/seed/classrooms.json)）以及示例课表、示例二手书会在首次请求时由 [worker/src/seed.ts](worker/src/seed.ts) 自动写入，不用手动导入。
- KV 键 `semester:config` 为可选项。未写入时，Worker 使用 [worker/src/lib/config.ts](worker/src/lib/config.ts) 中的默认值（第 1 周和 12 节默认作息）。如需自定义校历作息，可以在生成 `wrangler.deploy.toml` 后执行以下命令；写入时会覆盖整套 `sections` 列表，自定义时请填写完整节次：

```bash
npx wrangler kv key put semester:config '{"currentWeek":1,"sections":[{"section":1,"start":"08:00","end":"08:45"}]}' --binding CONFIG --remote -c wrangler.deploy.toml
```

<!-- 截图建议：终端执行 wrangler d1 migrations apply --remote 成功的输出 -->
![步骤 5：执行远端 D1 迁移成功输出](docs/images/deploy/05-d1-migrate-remote.png)

### 步骤 6：验证线上部署

在 Cloudflare 控制台复制 Worker 域名（格式如 `https://finalwork.<你的子域>.workers.dev`），在终端检查以下只读接口：

```bash
WORKER_URL="https://finalwork.<你的子域>.workers.dev"

curl "$WORKER_URL/api/auth/me"
curl "$WORKER_URL/api/config"
curl "$WORKER_URL/api/classrooms?weekday=1&startSection=1&endSection=2&onlyFree=false"
```

逐项核对以下结果：

- 浏览器打开 `$WORKER_URL` 能正常加载课程表、自习室和二手书示例数据，刷新子路由不出现 `404`。
- 三个接口均返回 HTTP `200` 且 `error` 为 `null`，其中 `/api/auth/me` 返回的 `data.isDemo` 为 `true`。
- 未登录访客共享演示账号；注册并登录后可验证个人数据隔离与 R2 封面上传。
- `wrangler.toml` 已开启 `[observability]` 日志与追踪。排查线上异常时，可在 Cloudflare 控制台的 **Observability** 查看结构化 JSON 日志和追踪记录。

<!-- 截图建议：Cloudflare 部署成功页面或线上页面访问截图 -->
![步骤 6：部署完成与线上访问效果](docs/images/deploy/06-deploy-verify.png)

### 本地 CLI 手动部署（可选）

如果不使用 Workers Builds 自动部署，可以在完成步骤 2 和步骤 5 后，在仓库根目录手动执行：

```bash
# 类型检查、构建前端并生成 wrangler.deploy.toml（不会改动 wrangler.toml）
D1_DATABASE_ID=<真实D1_UUID> KV_NAMESPACE_ID=<真实KV_ID> npm run build:cf

# 预检查（可选，不实际发布）
npx wrangler deploy --dry-run -c wrangler.deploy.toml

# 使用临时配置发布
npx wrangler deploy -c wrangler.deploy.toml
```

如果自定义了 `D1_DATABASE_NAME`、`R2_BUCKET_NAME` 或 `WORKER_NAME`，请在运行 `npm run build:cf` 时一并作为环境变量传入。本地运行 [scripts/prepare-wrangler.mjs](scripts/prepare-wrangler.mjs) 时不会校验是否漏传某一个必填 ID，请同时传入 `D1_DATABASE_ID` 和 `KV_NAMESPACE_ID`。

### 常见问题

| 现象或报错 | 原因 | 处理方式 |
|---|---|---|
| `[prepare-wrangler] 错误：检测到占位资源 ID` | CI 构建变量缺少 `D1_DATABASE_ID` 或 `KV_NAMESPACE_ID` | 在 **Settings** → **Build** → **Variables and secrets** 补齐必填变量后重新构建 |
| 接口返回 `500`（`DEMO_ACCOUNT_MISSING`） | 远端 D1 尚未执行迁移 | 按步骤 5 在本地执行 `wrangler d1 migrations apply --remote` |
| `wrangler r2 bucket create` 创建失败 | Cloudflare 账号未开通 R2 服务 | 先在控制台 **R2 Object Storage** 完成开通，再重新执行命令 |
| CI 构建报 Node.js 版本与 Wrangler 不兼容 | 构建环境未采用 `22.14.0` | 检查根目录 [.nvmrc](.nvmrc)，或在构建变量中添加 `NODE_VERSION=22.14.0` |

## 文档索引

| 文档 | 内容 |
|---|---|
| [AGENTS.md](AGENTS.md) | 项目规则、协作约束与 Git 工作流 |
| [docs/tech-stack.md](docs/tech-stack.md) | 技术栈与 Cloudflare 存储分工 |
| [docs/common.md](docs/common.md) | 公共基础功能、账号会话与数据隔离边界 |
| [docs/interactions.md](docs/interactions.md) | 通用交互规则与边界场景 |
| [docs/schedule.md](docs/schedule.md) | 课程表模块功能与字段说明 |
| [docs/classroom.md](docs/classroom.md) | 自习室查询模块功能与接口说明 |
| [docs/books.md](docs/books.md) | 二手书信息板模块功能与封面上传说明 |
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
