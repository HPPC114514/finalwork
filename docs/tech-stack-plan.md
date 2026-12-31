# 技术栈职责与执行方案

本文件是前后端开发（组长 / 后端 `shld305`、前端 `pircil680`）的职责细化与可执行实施方案，依据 [team.md](team.md) 的角色分工、[tech-stack.md](tech-stack.md) 的技术约束与 [implementation-plan.md](implementation-plan.md) 的阶段划分编写。[implementation-plan.md](implementation-plan.md) 回答“分几个阶段、产出什么”，本文件回答“每个阶段具体做哪些任务、代码放哪里、怎么验收”。

当前状态：后端（`worker/`）已完成阶段 0～5 的必做接口与数据隔离专项验证；前端（`frontend/`）已完成 T0-1 工程骨架初始化，阶段 1 公共框架与业务页面尚未开始，后续按任务编号继续推进，先完成全部必做功能，再补加分项。

## 1. 已确认决策

| 事项 | 结论 | 来源 |
|---|---|---|
| 前端 | Vue 3（Composition API）+ TypeScript 严格模式，MVVM 分层 | [tech-stack.md](tech-stack.md) |
| 样式方案 | Tailwind CSS，深色模式使用 `dark` class 策略 | 本轮确认 |
| 后端 | Cloudflare Workers；Durable Objects 仅在需要强一致或并发串行化时启用 | [tech-stack.md](tech-stack.md) |
| 存储 | D1 关系数据、KV 学期配置、R2 图片与文件 | [tech-stack.md](tech-stack.md) |
| 账号 | 注册 / 登录 / 登出；HttpOnly Cookie + D1 会话表；密码加盐哈希 | [implementation-plan.md](implementation-plan.md) |
| 演示账号 | 未登录自动以演示账号进入，预置示例数据，操作只影响演示数据 | [common.md](common.md) |
| 仓库结构 | 前后端分目录 Monorepo（`frontend/` 前端 + `worker/` 后端，根目录 npm workspaces 管理） | 本轮确认 |
| 推进顺序 | 先完成全部必做功能，再补加分项 | [AGENTS.md](../AGENTS.md) |

## 2. 职责细化

| 职责域 | 具体职责 | 主要产出 | 依据 | 完成判据 |
|---|---|---|---|---|
| 架构与选型 | 维持前后端分离与 MVVM 分层；确定目录、命名与接口响应约定 | 工程骨架、分层约定 | [tech-stack.md](tech-stack.md) | 三个模块都按 View / ViewModel / Model 分层，无跨层直连 |
| 工程与规范 | 类型检查、构建脚本、提交信息格式、依赖与配置管理；Workers 绑定类型同步 | `package.json`、TS 配置、`wrangler.toml`、绑定类型 | [tech-stack.md](tech-stack.md) | 类型检查与构建通过，绑定变更后类型已重新生成 |
| 公共框架 | 应用入口、路由、宽窄屏导航、主题切换、通用组件、API 客户端与存储访问层 | `frontend/src/router`、`frontend/src/components`、`frontend/src/models` | [common.md](common.md)、[interactions.md](interactions.md) | 三模块切换不整页刷新；空状态、校验、提示、确认组件可复用 |
| 账号与数据作用域 | 注册登录登出、会话保持、演示账号兜底；个人数据按账号隔离，公共数据只读 | 鉴权中间件、账号接口、偏好存储 | [common.md](common.md) | 未登录可试用；跨账号读写被拒绝；公共数据不可写 |
| 课程表模块 | 课程增删改查与校验、周次切换与过滤、冲突检测、自动配色、今日高亮、下一节课倒计时、窄屏浏览 | `ScheduleView` 及相关 ViewModel、课程接口 | [schedule.md](schedule.md) | 必做功能逐条可用，冲突检测结果与规则一致 |
| 自习室模块 | 教室展示、核心与组合筛选、多维排序、收藏置顶、双视图、全天占用分布 | `ClassroomView` 及相关 ViewModel、教室接口 | [classroom.md](classroom.md) | 筛选结果正确，收藏置顶生效，两种视图数据一致 |
| 二手书模块 | 发布与状态管理、双视图、搜索与组合筛选、收藏、详情弹窗与复制联系方式、封面上传 | `BooksView` 及相关 ViewModel、书目与上传接口 | [books.md](books.md) | 仅发布者可编辑删除与上下架；筛选组合结果正确 |
| 后端与存储 | 路由、参数校验、错误处理、跨域；D1 / KV / R2 分工；上传校验；数据隔离 | `worker/src`、`worker/migrations` | [tech-stack.md](tech-stack.md) | 公共基础表与个人数据表分离；上传前校验类型与体积 |
| 把关与协作 | 代码结构与命名统一、契约与文档同步、跨模块依赖标注；由组长 / 后端（shld305）把关，前后端、答辩 / 部署（HPPC114514）与测试 / bug（2703393201）按阶段交接 | 评审记录、文档更新 | [team.md](team.md) | 字段或接口变更时前后端类型与 `docs/` 同步更新 |

## 3. 目录结构与命名约定

```text
finalwork/
├─ .editorconfig             编辑器格式规范
├─ .nvmrc                    Node 基线版本（22.14.0）
├─ package.json              根 npm workspaces 与统一脚本
├─ wrangler.toml             Cloudflare Workers 统一配置（含 Static Assets）
├─ scripts/
│  └─ prepare-wrangler.mjs   构建期注入 Workers Builds 变量到 wrangler.toml
├─ docs/                     文档
├─ frontend/                 前端（T0-1 骨架已就绪）
│  ├─ index.html
│  ├─ package.json           前端依赖与脚本
│  ├─ tsconfig.json
│  ├─ tsconfig.app.json      应用严格类型配置
│  ├─ tsconfig.node.json     Vite 配置类型检查
│  ├─ vite.config.ts
│  └─ src/
│     ├─ main.ts             应用入口
│     ├─ App.vue
│     ├─ vite-env.d.ts
│     ├─ router/             路由
│     ├─ models/             Model：类型定义与 API 客户端
│     ├─ viewmodels/         ViewModel：组合式函数与状态
│     ├─ views/              View：页面
│     ├─ components/         通用组件与模块组件
│     └─ styles/             Tailwind 入口与主题变量
└─ worker/                   后端
   ├─ package.json           后端依赖与脚本（锁定 wrangler 4.170.0）
   ├─ src/                   路由、中间件、处理函数
   ├─ migrations/            D1 迁移脚本
   ├─ seed/                  公共基础数据与示例种子数据
   ├─ tsconfig.json          后端类型检查配置
   └─ worker-configuration.d.ts  `wrangler types` 生成的绑定类型
```

命名约定：

- 组件文件用 PascalCase（`CourseCard.vue`），其余文件用 kebab-case 或 camelCase，组合式函数统一 `useXxx.ts`。
- 类型定义按资源命名（`Course`、`Book`、`Classroom`），接口请求与响应类型加 `Dto` 后缀。
- View 不直接发请求，只调用 ViewModel；ViewModel 不直接操作 DOM；Model 不依赖界面状态。
- 提交信息格式：`feat|fix|docs|chore: 简述`，与现有仓库提交保持一致。

## 4. 数据结构（初版）

### 4.1 D1 账号表

| 表 | 字段要点 | 说明 |
|---|---|---|
| `users` | id、username、password_hash、password_salt、is_demo、seeded、display_name、bio、avatar_key、readme_md、profile_updated_at、created_at | 演示账号为内置记录，`is_demo` 标记；`display_name` 等字段用于公开个人主页 |
| `sessions` | id、user_id、expires_at、created_at | id 保存会话令牌的哈希 |

### 4.2 D1 公共基础表（无用户归属，仅后端维护）

| 表 | 字段要点 | 说明 |
|---|---|---|
| `buildings` | id、name、sort_order | 教学楼 |
| `classrooms` | id、building_id、floor、room_number、capacity、open_time、has_socket、distance_dorm、distance_library | 教室基础信息 |
| `classroom_occupancy` | id、classroom_id、weekday、start_section、end_section、title | 教室占用时段，按学期静态数据处理 |

### 4.3 D1 个人数据表（均带 user_id，按账号隔离）

| 表 | 字段要点 | 说明 |
|---|---|---|
| `courses` | id、user_id、name、teacher、location、weekday、start_section、end_section、start_week、end_week、parity | `parity` 取每周 / 单周 / 双周；备注与待办作业属加分项 |
| `books` | id、user_id、title、author、course_name、price、condition、contact、description、cover_key、status、created_at、updated_at | `user_id` 为发布者；`status` 取在售 / 已售 / 已下架；`condition` 取全新 / 九成新 / 八成新 / 七成及以下 |
| `favorites` | id、user_id、target_type、target_id、created_at | `target_type` 取 classroom / book |
| `preferences` | user_id、theme、current_week、schedule_view、classroom_view、books_view、updated_at | 主题、当前周次覆盖值与各模块视图模式 |
| `seat_reservations` | id、user_id、classroom_id、reserve_date、start_section、end_section、seat_no、status、start_at、end_at、checkin_open_at、checkin_deadline_at、checked_in_at、cancelled_at、released_at、created_at | 自习室具体座位预约主表（保留历史状态；`demo` 不可写；备份不含该表） |
| `seat_reservation_slots` | reservation_id、classroom_id、reserve_date、section、seat_no、user_id | 有效占槽表，含两条复合 `UNIQUE` 防止超卖与一人多占 |

### 4.4 KV 与 R2

- Worker 从 KV 绑定 `CONFIG` 读取 `semester:config`。未配置时使用第 1 周和 12 节默认作息，见 [config.ts](../worker/src/lib/config.ts)。教学楼与教室占用从 D1 查询。
- R2 绑定 `BUCKET` 保存 `covers/{userId}/{uuid}.{ext}`、`avatars/{userId}/{uuid}.{ext}` 和 `backups/{userId}/{timestamp}.json`。书目通过 D1 的 `cover_key` 引用封面，用户通过 `users.avatar_key` 引用头像。
- 当前迁移和路由均未包含求购心愿单。楼层平面图和教务课表导入也属于后续功能。

## 5. Worker 接口契约

路由在 [Worker 入口](../worker/src/index.ts) 注册，处理逻辑见 [handlers](../worker/src/handlers/)。以下路径均含 `/api` 前缀。页面目前使用本地数据，下面的请求可以直接向本地 Worker 发送。

- [JSON 响应](../worker/src/lib/http.ts) 成功时为 `{ data, error: null }`，失败时为 `{ data: null, error: { code, message, details } }`。字段错误列表中的每项含 `field` 和 `message`，无明细时 `details` 为 null。封面读取成功直接返回图片。请求体中的数值字段只接受 JSON number，字符串转换仅用于 URL 查询参数。
- 教室、书目、收藏列表按 `page` 和 `pageSize` 分页，默认第 1 页、每页 20 条，每页最多 100 条，`page` 最大 10000，超出返回 400。`data` 含 `items`、`total`、`page` 和 `pageSize`。课程和教学楼列表直接在 `data` 中返回数组。
- 当前账号由 [会话解析逻辑](../worker/src/lib/auth.ts) 决定。无有效会话时使用共享演示账号。业务写入同样适用，详见[账号与备份](common.md)。

### 账号、配置与偏好

| 方法与路径 | 请求与结果 |
|---|---|
| `POST /api/auth/register` | 提交 username、password，成功返回 201 并设置会话 |
| `POST /api/auth/login` | 提交 username、password，返回 id、username、isDemo 并设置会话 |
| `POST /api/auth/logout` | 清除会话和 Cookie，返回 loggedOut |
| `GET /api/auth/me` | 返回当前身份 id、username、displayName、avatarUrl、isDemo |
| `GET /api/profile` | 返回当前账号个人主页（含 avatarKey 与在售书目） |
| `GET /api/profiles/:username` | 公开返回指定账号个人主页（不存在返回 404） |
| `PUT /api/profile` | 更新当前账号 displayName、bio、avatarKey、readmeMd（不可改 id/username） |
| `GET /api/config` | 返回全局 currentWeek 和 sections，每节含 section、start、end |
| `GET /api/preferences` | 读取个人偏好，缺省值见 [preferences.ts](../worker/src/handlers/preferences.ts) |
| `PUT /api/preferences` | 只更新提交的字段（字段级更新，并发请求互不覆盖），返回写入后的完整偏好。currentWeek 可取 1～20 或 null |

### 课程与自习室

| 方法与路径 | 请求与结果 |
|---|---|
| `GET /api/courses` | 返回当前账号全部课程，前端按周次过滤 |
| `POST /api/courses` | 按[课程字段](schedule.md)新增，返回 201 和课程记录 |
| `PUT /api/courses/:id` | 按相同字段更新本人课程 |
| `DELETE /api/courses/:id` | 删除本人课程 |
| `GET /api/buildings` | 返回教学楼 id、name、sortOrder |
| `GET /api/classrooms` | 按[教室查询参数](classroom.md)筛选，收藏优先，排序后分页；传 `date` 且带节次时附带 `reservedSeats` / `availableSeats` |
| `GET /api/classrooms/:id/occupancy` | 可选 weekday，默认使用北京时间当天。返回 classroom、weekday、sections，classroom 按当前账号带 favorited |
| `GET /api/classrooms/:id/seats` | 传 `date`、`startSection`、`endSection`，返回教室容量、已占座位号、余座与当前账号占用状态 |
| `GET /api/reservations` | 返回当前登录账号最近 50 条座位预约；`demo` 返回 `{ authenticated: false, items: [] }` |
| `POST /api/reservations` | 登录账号提交 `classroomId`、`date`、`startSection`、`endSection`、`seatNo`，单事务防超卖写入，冲突返回 409 |
| `POST /api/reservations/:id/checkin` | 在签到窗口内原子签到，超时未签到返回 409 `RESERVATION_EXPIRED` |
| `DELETE /api/reservations/:id` | 取消本人未结束预约并立即释放 `seat_reservation_slots` |

### 书目、封面与收藏

| 方法与路径 | 请求与结果 |
|---|---|
| `GET /api/books` | 见[书目筛选与可见范围](books.md) |
| `POST /api/books` | 新书默认为 on_sale，返回 201 和书目 |
| `GET /api/books/:id` | 返回可见书目的详情 |
| `PUT /api/books/:id` | 发布者更新书目信息 |
| `PATCH /api/books/:id/status` | 发布者提交 status，取 on_sale、sold 或 off_shelf |
| `DELETE /api/books/:id` | 发布者删除书目 |
| `POST /api/uploads` | multipart/form-data 的 file 字段上传封面，返回 key、url |
| `GET /api/uploads/*` | 用返回的 url 公开读取封面，不提供备份下载 |
| `GET /api/favorites` | 可用 targetType 筛选，仅列出当前账号仍可见的收藏 |
| `POST /api/favorites` | JSON 提交 targetType 和 targetId。类型为 classroom 或 book，重复收藏返回原记录 |
| `DELETE /api/favorites` | 在 URL 查询参数中传 targetType 和 targetId |

### 备份

| 方法与路径 | 请求与结果 |
|---|---|
| `GET /api/backup/export` | 返回版本 1 的备份对象，同时在 R2 存档；每个账号只保留最近 5 份快照，并回收超过 24 小时且未被书目引用的封面 |
| `POST /api/backup/import` | 请求体直接传导出响应的 data，返回 imported 与 skipped 统计。清空与重建在单个 D1 批次内原子完成；课程、书目、收藏分别上限 300、500、500 条，超出返回 413 `PAYLOAD_TOO_LARGE` |
| `POST /api/backup/reset` | 提交 mode，取 empty 或 sample，返回 mode、removed 和 seeded |

导入会替换当前账号数据。字段和封面恢复限制见[备份与重置](common.md)。

## 6. 前端分层与通用能力

| 层 | 目录 | 允许做 | 不允许做 |
|---|---|---|---|
| View | `frontend/src/views`、`frontend/src/components` | 页面结构、样式、事件触发、调用 ViewModel | 直接发请求、复杂业务计算 |
| ViewModel | `frontend/src/viewmodels` | 响应式状态、表单校验、筛选排序、调用 Model | 操作 DOM、硬编码接口地址 |
| Model | `frontend/src/models` | 类型定义、API 客户端、接口数据结构映射 | 依赖界面状态 |

通用组件（对应 [interactions.md](interactions.md)）：

| 组件 | 用途 | 使用规则 |
|---|---|---|
| `AppShell` / `SideNav` / `BottomTabBar` | 布局与导航 | 宽屏侧边导航，窄屏底部标签导航 |
| `ThemeToggle` | 浅色 / 深色切换 | 切换后记住选择，登录后同步到偏好 |
| `EmptyState` | 空状态 | 必须给出说明与快捷按钮，如“去添加课程”“重置筛选” |
| `FieldError` | 字段级校验提示 | 必填为空、起止节次或周次颠倒、价格为负数时阻止提交 |
| `ToastHost` | 即时反馈 | 新增、保存、收藏、复制、导出、导入的成功与失败都要提示 |
| `ConfirmDialog` | 二次确认 | 删除课程、删除书目、清空个人数据必须先确认 |

## 7. 关键业务规则落地

- 课程冲突检测：两门课同时满足以下条件判为冲突——周次范围有交集且单双周规则存在重叠周（每周与任意规则重叠，单周只与单周重叠，双周只与双周重叠）；星期相同；节次区间重叠。检测到冲突立即弹出警告，列出冲突课程名称与时段，由用户选择调整时间或确认覆盖。
- 自动配色：按课程名称做稳定映射到固定调色板，同名课程在任意日期保持同一颜色。
- 当前周与当前节次：默认周次与作息时间表来自学期配置；“当前是第几周”允许手动调整，覆盖值保存在个人偏好，用于课表过滤与倒计时。
- 下一节课倒计时：按作息时间表计算当天下一节课；正在上课时提示距下课剩余时间；今日无课给出友好提示。
- 教室空闲判定：在所选星期与节次区间内，教室无占用记录且处于开放时间为“空闲”；有占用记录为“占用”；不在开放时间为“未开放”。色块矩阵视图按这三态渲染，并标注插座与收藏状态。
- 自习室排序：已收藏教室始终置顶，其后按所选维度排序（座位数降序、距宿舍距离升序、距图书馆距离升序）。
- 二手书检索：关键词同时匹配书名、作者与对应课程；组合筛选叠加价格区间、成色、售卖状态（全部 / 仅看在售 / 已售）与“仅看已收藏”。
- 权限边界：课程、收藏、偏好仅本人读写；二手书在售和已售条目对所有用户可见（含未登录演示账号），编辑、删除、上下架仅限发布者；教学楼与教室只读。

## 8. 多端适配约定

- 窄屏（小于 768px）：底部标签导航、课表单日切换或整周横向滑动、单列卡片、抽屉式筛选面板。
- 宽屏（不小于 1024px）：左侧固定导航、完整周课表网格、多列卡片或宽表格。
- 中间宽度按宽屏布局收缩，保证无内容挤压与横向溢出；验收时在窄屏与宽屏各检查一次全部必做流程。

## 9. 任务清单

### 阶段 0：工程初始化

| 编号 | 任务 | 产出 | 依赖 | 完成判据 |
|---|---|---|---|---|
| T0-1 | 前端工程初始化：Vite + Vue 3 + TypeScript 严格模式 + Tailwind CSS，配置类型检查与构建脚本 | `frontend/` 工程骨架与根 `package.json` | 组长 / 后端（shld305）确定分支策略 | 本地可启动，类型检查与构建通过 |
| T0-2 | 后端工程初始化：`worker/` 与 `wrangler.toml`，绑定 D1、KV、R2，设置 `compatibility_date` | `worker/` 骨架、绑定配置 | T0-1 可并行 | 本地可启动，绑定类型生成无错 |
| T0-3 | 约定落地：目录、命名、提交信息、接口响应结构与错误码 | 本文件第 3、5 节 + 代码内配置 | T0-1、T0-2 | 约定评审通过并写入文档 |

#### T0-1 与 T0-2 对比

两条初始化任务互不依赖，一个建前端工程，一个建后端工程。

| 对比项 | T0-1 前端工程初始化 | T0-2 后端工程初始化 |
|---|---|---|
| 目标 | 前端可开发、可类型检查、可构建 | 后端可本地运行、绑定可用 |
| 技术内容 | Vite + Vue 3 + TypeScript 严格模式 + Tailwind CSS（`dark` class 策略） | Cloudflare Workers + `wrangler.toml`，绑定 D1、KV、R2，设置 `compatibility_date` |
| 产出物 | `frontend/` 目录（`package.json`、TS 与 Vite 配置、Tailwind 入口）与根 workspaces 配置 | `worker/` 目录（`package.json`、骨架、绑定配置、环境绑定类型） |
| 前置依赖 | 组长 / 后端（shld305）确定分支策略 | 无硬依赖，可与 T0-1 并行 |
| 完成判据 | 本地可启动，类型检查与构建通过 | 本地可启动，绑定类型生成无错 |
| 验收命令 | `npm run dev:frontend`、`npm run typecheck:frontend`、`npm run build` | `npm run dev:worker`、`npm run worker:types`、`npm run worker:deploy:dry` |
| 外部依赖 | npm 源与 Node 版本 | wrangler 与 Cloudflare 账号（部署准备属待确认项） |
| 下游任务 | T1-1 ～ T1-5 前端公共框架 | T1-6 ～ T1-8 后端骨架、账号与迁移 |

- 共同点：都只搭骨架不写业务逻辑；都要求本地可启动；两者共同作为 T0-3 的前置。
- 阻塞源不同：T0-1 卡在组长 / 后端（shld305）确定分支策略，T0-2 没有前置阻塞，可以先启动。
- 风险不同：T0-1 纯本地，失败原因集中在依赖版本与配置；T0-2 带外部依赖，账号、额度与绑定类型生成都可能出问题，早暴露更有利。
- 建议顺序：两人分头则并行；一人串行则先 T0-2 验证 Cloudflare 绑定与本地模拟，再做 T0-1。

#### 工具链约定（T0-1 与 T0-2 骨架已落地）

- 采用前后端分目录 Monorepo（`frontend/` + `worker/`），根目录 `package.json` 通过 npm workspaces 统一管理依赖与脚本。
- 前端与后端各自维护 `package.json`；`worker/package.json` 将 `wrangler` 锁定为 `4.170.0`。
- 绑定类型输出为 `worker/worker-configuration.d.ts`，由 `npm run worker:types` 生成并提交；`wrangler.toml` 变更后需重新生成。
- `wrangler.toml` 位于仓库根目录，配置 `name = "finalwork"` 及 `[assets]` 托管 `frontend/dist`（`/api/*` 通过 `run_worker_first` 优先走 Worker）；其中 D1 的 `database_id` 与 KV 的 `id` 为本地占位值，Cloudflare Workers Builds 部署时通过构建变量 `D1_DATABASE_ID`、`KV_NAMESPACE_ID` 由 `scripts/prepare-wrangler.mjs` 注入；R2 只需桶名。
- 版本约束：`.nvmrc` 与根 `engines` 约定基线 Node v22.14.0（可运行 wrangler 4.170.0；4.172.1 要求 Node ≥ 22.19.0）。
- 基线留档：T0-2 基线验证（绑定类型生成、类型检查、本地启动、打包检查与 D1 本地查询）已全部通过；原 `T0-2/` 留档目录已清理，初始快照保留于 Git 提交 `9aba699`。

### 阶段 1：公共框架、账号与后端骨架

| 编号 | 任务 | 产出 | 依赖 | 完成判据 |
|---|---|---|---|---|
| T1-1 | 应用入口与路由：三模块路由与登录页，切换不整页刷新 | `frontend/src/router` | T0-1 | 路由切换无整页刷新 |
| T1-2 | 布局与导航：`AppShell`、宽屏侧边导航、窄屏底部标签导航 | 布局组件 | T1-1 | 两类视口导航正确 |
| T1-3 | 主题切换：Tailwind `dark` 策略 + 记住选择 | `ThemeToggle`、偏好同步 | T1-2 | 刷新后保持上次选择 |
| T1-4 | 通用组件：空状态、字段级提示、轻提示、二次确认 | `EmptyState`、`FieldError`、`ToastHost`、`ConfirmDialog` | T1-2 | 三个模块统一复用 |
| T1-5 | API 客户端与存储封装：统一请求、错误处理、类型定义 | `src/models` | T1-3 约定 | 模块不直接读写存储 |
| T1-6 | 后端骨架：路由、参数校验、错误处理、跨域、日志与追踪 | `worker/src` | T0-2 | 非法参数返回统一错误结构 |
| T1-7 | 账号与鉴权：注册、登录、登出、当前身份；加盐哈希；会话；演示账号兜底 | 鉴权中间件、账号接口 | T1-6 | 未登录可试用，登录后切到个人数据 |
| T1-8 | D1 迁移：账号表、公共基础表、个人数据表分开建立 | `worker/migrations` | T1-6 | 迁移可重复执行，公共表无用户字段 |
| T1-9 | 接口契约冻结：路径、参数、响应、权限与错误码 | 本文件第 5 节定稿 | T1-5、T1-7 | 前后端类型一致并同步文档 |

### 阶段 2：课程表（必做）

| 编号 | 任务 | 产出 | 依赖 | 完成判据 |
|---|---|---|---|---|
| T2-1 | 课程增删改查与表单校验 | 课程接口、课程表单 | T1-9 | 空课程名、起止颠倒被拦截并给字段级提示 |
| T2-2 | 周次切换与过滤：1～20 周切换、当前周手动调整、单双周过滤 | 周次控件、偏好存储 | T2-1 | 课表只显示符合当前周与单双周规则的课程 |
| T2-3 | 时间冲突检测与警告 | 冲突检测逻辑、警告弹窗 | T2-1 | 冲突课程名称与时段正确列出，可调整或确认覆盖 |
| T2-4 | 视觉与提醒：自动配色、今日高亮、下一节课倒计时 | 课程块、顶部提醒 | T2-2 | 同名课程同色；上课中提示距下课；无课有友好提示 |
| T2-5 | 窄屏浏览：单日切换或整周滑动 | 窄屏课表布局 | T2-4 | 窄屏无文字挤压与横向溢出 |
| T2-6（加分） | 课程详情弹窗：完整信息、备注与待办作业 | 详情弹窗、备注字段 | T2-4 | 不影响必做功能 |
| T2-7（加分） | 教务课表导入 | 导入解析与校验 | T2-1 | 导入失败有明确提示 |

### 阶段 3：自习室查询（必做）

| 编号 | 任务 | 产出 | 依赖 | 完成判据 |
|---|---|---|---|---|
| T3-1 | 教室信息展示与列表 | 教室接口、列表项 | T1-9、教室数据 | 字段齐全，空闲状态正确 |
| T3-2 | 核心筛选与组合筛选 | 筛选面板、查询参数 | T3-1 | 所选时段完全空闲的教室才显示；叠加筛选生效 |
| T3-3 | 多维排序与收藏置顶 | 排序控件、收藏接口 | T3-2 | 收藏教室始终置顶，排序维度正确 |
| T3-4 | 双视图：列表视图与整层楼色块矩阵 | 视图切换、色块矩阵 | T3-3 | 两视图数据一致，三态与插座、收藏标注正确 |
| T3-5 | 全天占用分布 | 占用分布接口与展示 | T3-1 | 点击教室可看当天各节次占用 |
| T3-6（加分） | “此刻空闲”一键筛选 | 当前节次计算与筛选 | T3-2 | 与当前星期和节次一致 |
| T3-7（加分） | 楼层平面示意图 | R2 图片与展示 | T3-4 | 示意图与教室数据对应 |

### 阶段 4：二手书信息板（必做）

| 编号 | 任务 | 产出 | 依赖 | 完成判据 |
|---|---|---|---|---|
| T4-1 | 发布、编辑、删除与状态管理 | 书目接口、发布表单 | T1-9 | 仅发布者可编辑、删除、上下架 |
| T4-2 | 双视图：卡片与列表 | 视图切换 | T4-1 | 两视图数据一致，窄屏单列 |
| T4-3 | 关键词搜索与组合筛选 | 搜索与筛选控件 | T4-2 | 关键词匹配书名、作者、课程；组合筛选正确 |
| T4-4 | 收藏、详情弹窗与复制联系方式 | 收藏接口、详情弹窗 | T4-3 | 复制成功有提示；仅看已收藏生效 |
| T4-5 | 封面上传：类型与体积校验、压缩后写入 R2 | 上传接口、封面展示 | T4-1、压缩规格 | 非法文件被拒绝并提示 |
| T4-6（加分） | 求购心愿单 | 心愿单接口与视图 | T4-3 | 不影响必做功能 |
| T4-7（加分） | 按课程聚合书单 | 课程联动聚合 | T4-3、T2-1 | 依赖课程表模块，需在文档注明 |

### 阶段 5：公共数据能力

| 编号 | 任务 | 产出 | 依赖 | 完成判据 |
|---|---|---|---|---|
| T5-1 | 示例数据填充：未初始化账号首次读取课程或书目列表时填充，主动清空后保持空白 | 示例数据、填充逻辑 | 前后端确认示例数据格式 | 首次打开即可看到示例课表与示例二手书 |
| T5-2 | 导出与导入恢复 | 备份接口、文件格式 | T5-1 | 导出可再导入还原，仅含当前账号个人数据 |
| T5-3 | 清空个人数据：回到空白或恢复示例 | 清空接口、二次确认 | T5-2 | 清空前必须二次确认 |
| T5-4 | 数据隔离专项验证 | 验证记录 | T5-3 | 公共基础数据前后一致，跨账号不可见 |

### 阶段 6：加分项

按 [implementation-plan.md](implementation-plan.md) 的优先级逐项实现：课程详情弹窗、“此刻空闲”、求购心愿单、教务课表导入、按课程聚合书单、楼层平面示意图。加分项未完成不得影响必做功能。

### 阶段 7：集成与验收

| 编号 | 任务 | 产出 | 依赖 | 完成判据 |
|---|---|---|---|---|
| T7-1 | 多端与主题检查：窄屏、宽屏、深浅主题 | 检查记录 | 各阶段产出 | 无挤压、无溢出、主题切换正常 |
| T7-2 | 测试回归：按测试 / bug（2703393201）用例执行并修复 | 回归记录 | T7-1 | 用例通过，bug 清单闭环 |
| T7-3 | 演示准备：演示数据与演示脚本配合 | 演示数据 | T7-2 | 现场可完整演示必做流程 |

## 10. 质量门禁与验收

日常命令：

- 前后端类型检查与构建：`npm run typecheck`、`npm run build`。
- 后端本地运行与迁移：`npm run dev:worker`、`npm run worker:migrate:local`。
- 部署前检查：`npm run worker:deploy:dry`；绑定变更后执行 `npm run worker:types` 重新生成环境绑定类型并提交。
- 密钥与敏感配置通过 Secrets 管理，不提交到仓库。

数据隔离专项验证（T5-4）：

1. 记录教学楼与教室数据的行数与内容摘要。
2. 在演示账号新增课程与书目，执行导出、清空（回到空白）、导入，核对个人数据恢复且公共数据不变。
3. 注册第二个账号，确认看不到第一个账号的课程、收藏与偏好；在售书目可见但不可编辑、删除、上下架。
4. 未登录状态只能读写演示账号数据。
5. 以上操作前后，教室查询与占用分布结果一致。

#### 数据隔离专项验证记录（2026-12-28）

执行方式：本地 `wrangler dev` 加自动化脚本，181 项断言全部通过。

| 验证项 | 结果 |
|---|---|
| 公共基础数据行数 | 教学楼 2、教室 5、占用时段 5，验证前后一致 |
| 公共数据内容摘要 | 教学楼列表、8 组教室查询（全部、按教学楼、插座、时段、时段仅空闲、关键词、两种排序）与 5 间教室 × 7 天的占用分布，SHA-256 摘要前后一致 |
| 导出 → 清空 → 导入 | 演示账号新增 1 门课程、1 本书目、3 条收藏并设置偏好后导出；清空（回到空白）后课程、书目、收藏为空且偏好回默认值；导入后课程、书目、收藏、偏好逐字段恢复 |
| 跨账号隔离 | 新注册账号看不到他人课程、收藏与偏好；他人书目不可编辑、删除、上下架（403）；他人已下架书目按不存在处理（404）；借用他人封面被拒绝 |
| 未登录作用域 | 未登录只读写演示账号；不能登录演示账号；登录后切换身份，登出后回到演示账号 |
| 公共数据只读 | 教学楼与教室的写方法一律 404 |
| 影响面 | 清空与导入只影响当前账号，其他账号数据与公共基础数据不变 |

回归：书目 111 项、收藏 97 项、上传 86 项、配置与偏好 92 + 13 项、备份 133 项全部通过。

已知边界：备份文件不含图片内容，清空会删除封面对象，之后导入时原封面引用被丢弃并计入 `skipped.covers`；收藏他人书目时，导入后仅在对方书目仍存在且未下架时保留。

## 11. 协作与交接

| 对象 | 交接内容 | 时点 |
|---|---|---|
| 组长 / 后端（shld305） | 分支策略、PR 合并节奏、接口契约冻结、公共教室数据与示例数据、后端 API 与存储接入 | 全阶段 |
| 前端（pircil680） | 界面实现与前后端类型对齐、备份文件格式（含版本号）、封面压缩规格（类型、体积上限、尺寸） | 阶段 1 起 |
| 答辩 / 部署（HPPC114514） | Cloudflare CI（Workers Builds 自动构建与部署流水线）与构建排查、Cloudflare 线上资源与构建变量、远端 D1 迁移、演示数据与答辩材料、AI 提示词记录收集 | 阶段 7 与上线前 |
| 测试 / bug（2703393201） | 测试用例、bug 清单与回归验证记录、数据与线上环境核验 | 阶段 2 起 |

## 12. AI 协作方式

- 适合由 AI 生成：工程骨架与配置、D1 迁移脚本、类型定义与 API 客户端、通用组件、ViewModel 与 CRUD 页面样板、测试样板。
- 必须人工确认：接口契约与权限边界、演示账号与数据隔离实现、部署配置与密钥、依赖版本与升级、最终合并。
- AI 生成的代码需通过类型检查与构建后才提交；提示词记录按 [team.md](team.md) 约定交答辩 / 部署（HPPC114514）收集。

## 13. 风险与待确认事项

- 加分项优先级与取舍。
- D1 与 KV 的绑定 ID 目前为本地占位值，账号就绪后在 Cloudflare Workers Builds 构建变量中配置 `D1_DATABASE_ID` 与 `KV_NAMESPACE_ID`（构建时由 `scripts/prepare-wrangler.mjs` 注入根 `wrangler.toml`）。
- wrangler 版本与 Node 版本：当前 Node v22.14.0 可运行 wrangler 4.170.0，最新 4.172.1 要求 Node ≥ 22.19.0，需要锁定版本或升级 Node。
- 教室占用数据是否需要周次维度；当前按学期静态数据处理。

## 14. 变更约束

- 不改动需求与交互规则：字段、校验与交互以各模块文档为准，如需调整先改文档再改实现。
- 未完成加分项不得影响必做功能。
