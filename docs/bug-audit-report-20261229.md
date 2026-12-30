# TypeScript 全栈仓库排错审计报告

## 审计基线

- 审计日期：2026-12-29
- 基线提交：`9528685`（完整 SHA：`95286852e824efcd52094aadddc369a0f82afd8e19a88ac7e0528f5fb00e74ab`）
- 目标分支：`main`
- 覆盖范围：`frontend/src`、`worker/src`、`worker/migrations`、`worker/seed`、根目录构建与 Worker 配置，以及相关接口与交互文档。
- 静态基线：仓库未包含 `node_modules`，当前审计环境没有可用的 `npm`、`tsc` 或 `vue-tsc` 命令，因此未执行类型检查。以下结论均来自源码追踪和无文件写入的内存级最小复现。

## 问题总览

| 严重级别 | 模块 | 位置 | 简要描述 | 状态 |
|---|---|---|---|---|
| P1 | 前端集成 | `frontend/src/models/api.ts:44` | 前端完全未接入 Worker API，所有业务数据仅保存在浏览器 `localStorage` | 前端已修复，待组员复验 |
| P1 | 备份恢复 | `worker/src/handlers/backup.ts:79` | 备份导入跨多个 `DB.batch()` 执行且无整体事务，后批失败会留下空库或半恢复数据 | 已修复 |
| P2 | 请求校验 | `worker/src/lib/http.ts:113` | JSON 数字字段接受布尔值、数组等隐式转换，价格归一化还可能溢出为 `Infinity` | 已修复 |
| P2 | 个人偏好 | `worker/src/handlers/preferences.ts:28` | 并行部分更新采用先读后整行覆盖，可能静默丢失一个字段的更新 | 已修复 |
| P2 | 示例初始化 | `worker/src/seed.ts:76` | 新账号并行首次读取课程和书目时会重复写入示例数据 | 已修复 |
| P2 | 前端启动 | `frontend/src/models/api.ts:48` | 损坏或不兼容的本地数据会在模块初始化时抛错，导致 SPA 白屏 | 前端已修复，待组员复验 |
| P2 | 分页 | `worker/src/lib/http.ts:225` | 极大 `page` 会令分页偏移量溢出为非有限值，列表请求进入 500 分支 | 已修复 |
| P2 | 文件上传 | `worker/src/handlers/uploads.ts:54` | 非法或缺少 boundary 的 multipart 请求会落入通用 500 | 已修复 |
| P2 | 路由参数 | `worker/src/lib/router.ts:52` | 参数中非法百分号编码会抛出未经转换的 `URIError`，接口返回 500 | 已修复 |
| P2 | R2 生命周期 | `worker/src/handlers/uploads.ts:75` | 导出快照持续累积，未绑定书目的已上传封面也不会被回收 | 已修复 |
| P2 | 教室详情 | `worker/src/handlers/classrooms.ts:153` | 教室占用详情未查询收藏关系，响应中的 `classroom.favorited` 恒为 `false` | 已修复 |

## 已核实问题详情

### [P1] 前端未接入 Worker HTTP API

- **位置**：`frontend/src/models/api.ts:44-74`、`frontend/src/viewmodels/store.ts:4-5`、`frontend/src/models/data.ts:29-43`、`worker/src/index.ts:1-19`
- **触发路径**：进入任一页面时，`store.ts:5` 调用 `api.load()`；登录、保存课程、发布书目、收藏、备份和重置分别只执行 `localStorage.getItem/setItem`。`frontend/src` 中没有 `fetch`、`XMLHttpRequest` 或实际请求消费者，`endpoints` 与 `API_BASE_URL` 仅被定义而未使用，因此 `/api/auth/*`、`/api/courses`、`/api/books`、`/api/classrooms`、`/api/preferences`、`/api/uploads` 和 `/api/backup/*` 均不会被页面调用。
- **根因与影响**：前端 `Repository` 是本地模拟实现，且两端 DTO 不一致，例如前端课程使用 `place/day/start/rule`，Worker 使用 `location/weekday/startSection/parity`。部署后，账号隔离、跨设备共享书目、服务端备份、D1/R2 存储和 Worker 权限模型均不参与页面业务流程；不同浏览器无法共享同一账号的数据。项目文档已明确记录“尚未与 Worker 联调”，但当前构建结果仍不满足完整全栈链路。
- **最小修复建议**：实现统一的带 `credentials: 'include'` HTTP 客户端，处理 `{ data, error }` 信封、分页和错误码，并以共享 DTO/Schema 映射课程、书目、教室、收藏、偏好和备份；将本地实现仅保留为显式开发模式。

### [P1] 备份导入跨批执行且不具备整体原子性

- **位置**：`worker/src/handlers/backup.ts:79-82`、`worker/src/handlers/backup.ts:148-155`、`worker/src/handlers/backup.ts:256`
- **触发路径**：调用 `POST /api/backup/import` 导入较多记录，使生成的 SQL 语句超过 `BATCH_SIZE = 50`。首批语句中的删除操作先移除当前账号原有收藏、书目、课程和偏好，随后插入部分备份记录；若后续批次因 D1 配额、约束或瞬时执行故障失败，全局错误处理返回 500，但前面批次已经提交。
- **根因与影响**：每个 D1 `batch()` 内部具有事务语义，但循环调用多个 `batch()` 不具备跨批事务。失败后原数据已被删除且新数据只恢复一部分，形成不可自动恢复的数据损坏。
- **最小修复建议**：将清空、重建和初始化标记更新放入单个受大小限制的原子批次；若备份规模可能超过单批限制，应使用临时表/暂存命名空间完成全量写入和校验，再通过一次原子切换替换当前数据。

### [P2] JSON 数值字段隐式类型转换且价格归一化可溢出

- **位置**：`worker/src/lib/http.ts:113`、`worker/src/lib/http.ts:139`、`worker/src/lib/validators.ts:77`
- **触发路径**：向 `POST /api/books` 提交 `{"price":[]}`、`{"price":true}` 或 `{"price":[12]}`，`Number(raw)` 分别得到 `0`、`1`、`12` 并通过校验；向 `POST /api/courses` 提交 `{"weekday":[1]}` 也会被接受。提交合法有限数 `{"price":1e308}` 时，`readNumber()` 先接受该值，随后 `price * 100` 溢出为 `Infinity`，绑定到 D1 时可能报错，或经 JSON 序列化变成 `null`。
- **根因与影响**：JSON 请求体与 URL 查询参数共用同一套宽松数字转换逻辑，`readInt/readNumber` 未要求请求体值的 `typeof` 为 `number`，价格归一化后也没有再次检查 `Number.isFinite`。只读内存验证已确认布尔值、数组可通过，且 `1e308` 归一化后为 `Infinity`。
- **最小修复建议**：JSON 字段只接受实际 JSON number，字符串转换仅用于查询参数；为业务数值设置合理上限，并在乘除/取整后再次验证有限性和精度。

### [P2] 个人偏好并行更新会互相覆盖

- **位置**：`worker/src/handlers/preferences.ts:15-19`、`worker/src/handlers/preferences.ts:26-30`
- **触发路径**：同一账号从两个标签页或两个并发请求分别提交 `{"theme":"dark"}` 与 `{"booksView":"list"}`。两个请求都先读取同一旧行，各自只合并自己的 patch，然后调用整行 `ON CONFLICT DO UPDATE`；后完成者会用旧值覆盖先完成者的字段。
- **根因与影响**：部分更新在应用层实现为“读取—合并—整行写回”，没有数据库侧字段级更新或版本/条件更新。并发操作会静默丢失用户设置，接口还分别返回各自认为正确的合并结果。
- **最小修复建议**：根据 patch 动态生成仅更新请求字段的 `UPDATE ... SET field = ?`；若记录可能不存在，可用分字段 `COALESCE`/条件 upsert，或增加版本号并使用乐观并发控制。

### [P2] 新账号首次并行读取会重复写入示例数据

- **位置**：`worker/src/seed.ts:63-81`、`worker/src/handlers/courses.ts:16-17`、`worker/src/handlers/books.ts:60-61`、`worker/src/handlers/auth.ts:44-46`
- **触发路径**：新注册用户的 `seeded` 为 `0`，登录后并行请求 `GET /api/courses` 和 `GET /api/books`。两个请求分别通过 `resolveCurrentUser()` 得到各自的 `seeded=false` 用户对象，均进入 `ensureUserSeeded()`，各自批量插入一套随机 ID 的示例课程和书目，最后才分别把数据库标记更新为 `1`。
- **根因与影响**：检查与写入不在同一原子操作中，`seeded` 也没有作为条件更新门槛。并行初始化会生成重复示例课程和书目；若示例批量写入成功但标记更新失败，重试还会再次插入。
- **最小修复建议**：先通过条件更新原子抢占初始化权，例如 `UPDATE users SET seeded = 1 WHERE id = ? AND seeded = 0`，仅在受影响行数为 1 时插入种子数据，并将抢占与插入放在同一事务；插入失败时回滚标记。

### [P2] 本地数据损坏或版本不兼容会阻止 SPA 启动

- **位置**：`frontend/src/models/api.ts:46-51`、`frontend/src/models/api.ts:58-63`、`frontend/src/viewmodels/store.ts:4-5`、`frontend/src/main.ts:6`
- **触发路径**：用户的 `localStorage` 中存在截断 JSON、扩展或手工修改造成的内容，或升级前旧 Schema 留下的 `campus.v1.data:*` 数据。应用导入 `store.ts` 时即在模块求值阶段同步执行 `JSON.parse()` 与 `schema.parse()`；抛错会中断模块加载，使 `main.ts` 无法执行 `createApp(...).mount()`。认证记录为 `"null"` 等非对象 JSON 时，登录路径的 `JSON.parse(raw).salt` 同样会触发 `TypeError`。
- **根因与影响**：启动加载路径没有异常处理或迁移回退，且错误发生在 Vue 挂载和错误展示能力建立之前，最终表现为整页空白，只能手动清理浏览器存储恢复。
- **最小修复建议**：对本地 JSON、Schema 和认证记录进行安全解析；解析失败时隔离或清理损坏项并回退到示例/空数据，同时向用户显示可恢复提示。

### [P2] 极大页码会使 OFFSET 溢出并返回 500

- **位置**：`worker/src/lib/http.ts:180-193`、`worker/src/lib/http.ts:222-225`、`worker/src/handlers/books.ts:121-125`、`worker/src/handlers/favorites.ts:69-74`
- **触发路径**：请求 `GET /api/books?page=1e308` 或收藏列表相同参数。`Number("1e308")` 是有限值且 `Number.isInteger()` 返回 `true`，通过 `page >= 1` 校验；随后 `(page - 1) * pageSize` 溢出为 `Infinity`，被绑定到 D1 的 `OFFSET`。无法绑定非有限值时请求进入全局 `fail()` 并返回 500。
- **根因与影响**：分页参数没有最大页码约束，也没有校验派生偏移量为安全整数。极端但合法的数值输入会把客户端参数错误放大为服务端内部错误；内存级验证已确认偏移量结果为 `Infinity`。
- **最小修复建议**：限制 `page` 为安全整数或合理业务上限，并校验 `offset` 为安全整数；超范围页码可直接返回空分页或 400。

### [P2] 畸形 multipart 上传请求返回 500

- **位置**：`worker/src/handlers/uploads.ts:49-54`、`worker/src/lib/http.ts:30-41`、`worker/src/index.ts:56-59`
- **触发路径**：向 `POST /api/uploads` 发送 `Content-Type: multipart/form-data` 但缺少 `boundary`，或发送损坏的 multipart 正文。类型检查仅判断头部是否包含目标字符串后直接调用 `request.formData()`；解析器抛出 `TypeError`，该异常不属于 `ApiError`，最终被全局 `fail()` 转换为 500 `INTERNAL_ERROR`。
- **根因与影响**：客户端请求体错误未在边界层转换，且调用 `formData()` 前未验证 boundary。普通格式错误被错误记录为服务器故障，不利于客户端处理与监控告警。
- **最小修复建议**：校验 `Content-Type` 参数是否包含有效 boundary，并捕获 `formData()` 解析异常，转换为 400 或 415 的 `ApiError`。

### [P2] 非法 URL 百分号编码导致路由阶段 500

- **位置**：`worker/src/lib/router.ts:49-62`、`worker/src/index.ts:54-58`
- **触发路径**：请求 `/api/books/%E0%A4%A` 等包含非法 UTF-8 百分号序列的路径。`router.match()` 对参数调用 `decodeURIComponent()` 时抛出 `URIError`，该异常发生在业务处理器执行之前，由顶层 `catch` 统一转换为 500。
- **根因与影响**：路径解码没有业务错误映射。只读内存复现已确认 `router.match()` 抛出 `URIError: URI malformed`，使本应为 400 的畸形客户端路径表现为服务端内部错误。
- **最小修复建议**：在路由器中捕获解码异常并返回 `ApiError(400, 'BAD_REQUEST', ...)`，或先验证百分号编码再参与路由匹配。

### [P2] R2 对象缺少生命周期回收

- **位置**：`worker/src/handlers/backup.ts:90-92`、`worker/src/handlers/backup.ts:110-122`、`worker/src/handlers/uploads.ts:75-76`
- **触发路径**：重复调用 `GET /api/backup/export` 会为每次导出写入新的 `backups/{userId}/{timestamp}.json`，系统没有列出、删除、覆盖或过期清理这些快照。另一个路径是先调用 `POST /api/uploads` 写入封面后取消发布或更换图片；`listOwnCovers()` 只从 `books.cover_key` 读取已绑定对象，尚未绑定书目的对象永远不会进入删除集合。
- **根因与影响**：R2 写入与业务实体/保留策略未形成闭环。正常用户操作和重复调用即可持续增加不可管理的存储对象，最终造成存储成本增长和配额耗尽；孤儿封面也没有修复入口。
- **最小修复建议**：为导出快照定义固定保留数量或 TTL 并由定时任务/导出流程清理；将上传封面改为有期限的暂存状态，或在取消、替换及周期任务中按用户前缀枚举并删除未被书目引用的对象。

### [P2] 教室占用详情始终返回未收藏状态

- **位置**：`worker/src/handlers/classrooms.ts:19-21`、`worker/src/handlers/classrooms.ts:31-44`、`worker/src/handlers/classrooms.ts:153-165`、`worker/src/handlers/classrooms.ts:188`
- **触发路径**：用户收藏某教室后请求 `GET /api/classrooms/:id/occupancy`。该路由未接收当前用户，SQL 也未连接 `favorites` 或选择 `favorited` 列；查询结果随后被泛型断言为 `ClassroomRow` 并传给 `mapClassroom()`，`undefined === 1` 得到 `false`。
- **根因与影响**：数据库查询投影与 TypeScript 行类型不一致，`.first<ClassroomRow>()` 只是编译期断言，不能保证运行时列存在。占用详情中的教室收藏状态恒为 `false`，与列表接口及同一映射器的响应结构不一致。
- **最小修复建议**：在占用详情路由解析当前用户，按列表查询方式左连接当前用户的教室收藏并选择 `favorited`；同时拆分查询行类型与输出映射类型，避免以断言掩盖漏列。

## 审计覆盖模块说明

- 后端覆盖 Worker 入口、手写路由、统一响应与异常处理、会话解析、Cookie 属性、CORS、密码哈希、课程/书目/教室/收藏/偏好/上传/备份处理器、种子初始化和 D1 迁移约束。
- 前端覆盖应用入口、路由、本地 Repository、Zod 数据模型、全局状态、三个模块 ViewModel/View、弹窗与筛选组件，以及现有规则和 UI 测试代码。
- 账号与资源归属链路已核查课程、书目、收藏、偏好、备份和上传路径，未发现可绕过 `user_id` 过滤、SQL 参数化或封面键归属校验的高置信度问题。
- 前端模板未发现 `v-html`、`innerHTML`、不安全 `href` 或动态脚本执行入口；后端查询未发现字符串拼接用户输入产生的 SQL 注入路径。
- CORS 当前回显任意 `Origin` 并允许凭证，但会话 Cookie 同时设置了 `SameSite=Lax`；在现有同域部署与 Cookie 配置下未确认可跨站利用的完整链路，因此未列为已核实缺陷。
- 独立 Node 只读内存验证覆盖了数字 coercion、`1e308` 归一化溢出、极大分页偏移量和非法百分号路径解码；未启动 Worker、D1、R2 或前端开发服务器。

## 后端修复记录（2026-12-29）

本次只修复 `worker/src`，接口路径与响应结构保持不变，前端可直接继续对接。前端两项（未接入 Worker API、本地数据损坏导致白屏）留待前端处理。

| 问题 | 处理 |
|---|---|
| 备份导入原子性 | 清空、重建与初始化标记更新改为单个 `DB.batch()`；新增导入上限（课程 300、书目 500、收藏 500），超出返回 413 `PAYLOAD_TOO_LARGE` 且不写库 |
| JSON 数值校验 | `readInt` / `readNumber` 只接受 JSON number；售价增加上限 9999.99 |
| 偏好并发更新 | 改为字段级 `UPDATE`，配合 `INSERT ... ON CONFLICT DO NOTHING` 占位，响应读取写入后的行 |
| 示例初始化 | 用 `UPDATE users SET seeded = 1 WHERE id = ? AND seeded = 0` 抢占，仅 `changes = 1` 的请求写入示例数据，失败回滚标记 |
| 分页溢出 | `page` 增加上限 10000，超出返回 400 |
| 畸形 multipart | 校验 boundary 参数并捕获 `formData()` 解析异常，返回 400 |
| 非法百分号编码 | 路由解码异常转换为 400 `BAD_REQUEST` |
| R2 回收 | 导出快照每账号保留最近 5 份；导出时回收超过 24 小时且未被书目引用的封面，回收失败不影响导出 |
| 教室占用收藏状态 | 列表与占用详情共用同一投影，占用详情按当前账号左连接收藏 |

验证方式：`npm run typecheck` 通过；本地 `wrangler dev` 下逐项请求验证，覆盖超限分页、非法百分号编码、缺少 boundary、布尔 / 数组 / 字符串 / `1e308` 售价、并发偏好更新、收藏后的占用详情、6 个并发首次读取、413 导入且数据未变、连续 7 次导出后仅保留 5 份快照，以及未绑定与已绑定封面均未被误删。

## 前端修复记录

- P1 已接入 Worker 会话、配置、课程、书目、教室占用、收藏、偏好、封面和备份接口。请求携带 Cookie，列表读取后续分页，服务端拒绝写入时显示错误。
- P2 启动和登录均不再解析旧浏览器数据。初始化请求失败会显示重试按钮。
- 本地验证使用独立 Wrangler 数据目录和 Chrome。覆盖损坏的旧记录、配置请求失败后重试、访客查看他人书目、账号切换及三个模块主要读写流程。历史审计位置和复现步骤保留供对照。
