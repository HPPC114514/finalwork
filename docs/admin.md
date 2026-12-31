# 管理员后台

本文说明“校园生活通”管理员后台（`/admin`）的入口、`ADMIN_SECRET` 鉴权机制、接口契约与数据边界。

## 入口与密钥配置

- 前端路由为 `/admin`；在应用内“设置”弹窗底部点击“管理后台”也可进入。
- 后端通过运行时 Secret `ADMIN_SECRET` 控制访问，未配置时 `/api/admin/*` 受保护接口返回 HTTP `503`（`ADMIN_NOT_CONFIGURED`）。
- 线上配置：在 Cloudflare 控制台 **Workers & Pages** → `finalwork` → **Settings** → **Variables and Secrets** 中添加类型为 **Secret** 的 `ADMIN_SECRET`，也可运行 `npm run worker:secret:admin` 写入。不要误填到 **Settings** → **Build** → **Build variables and secrets**（构建期变量不会暴露给 Worker 运行时），也不要提交到代码仓库。
- 本地开发：复制根目录 [.dev.vars.example](../.dev.vars.example) 为 `.dev.vars`（已被 `.gitignore` 忽略），填入 `ADMIN_SECRET=<自定义密钥>` 后启动 `npm run dev:worker`。

## 鉴权与会话机制

- 登录接口使用 `SHA-256` 哈希后常量时间比对提交的密钥与 `ADMIN_SECRET`。
- 校验通过后签发无状态 HMAC-SHA256 令牌，并通过 `admin_session` HttpOnly Cookie 返回（`Path=/api/admin`、`SameSite=Lax`、有效期 12 小时，HTTPS 环境附加 `Secure`）。
- 无需修改 D1 表结构；在控制台轮换 `ADMIN_SECRET` 后，旧的管理员会话会自动失效。

## 接口契约

所有响应沿用 `{ data, error }` 统一包装。除 `GET /api/admin/me`、`POST /api/admin/login` 和 `POST /api/admin/logout` 外，其余接口均校验管理员会话。

| 方法与路径 | 说明 |
|---|---|
| `GET /api/admin/me` | 返回 `{ configured, authenticated }` |
| `POST /api/admin/login` | 传入 `{ secret }`，校验通过后签发 `admin_session` Cookie |
| `POST /api/admin/logout` | 清除 `admin_session` Cookie |
| `GET /api/admin/overview` | 返回全站统计数字、当前学期配置与 `configCustomized` 标记 |
| `PUT /api/admin/config` | 校验并写入 KV 键 `semester:config`（`currentWeek` 为 1～20，`sections` 为 1～20 节） |
| `DELETE /api/admin/config` | 删除 KV 键 `semester:config` 并恢复默认配置 |
| `GET /api/admin/books` | 分页查询全站二手市集物品（含已下架），支持 `category`、`q` 和 `status` |
| `PATCH /api/admin/books/:id/status` | 切换任意书目状态（`on_sale`、`sold`、`off_shelf`） |
| `DELETE /api/admin/books/:id` | 删除书目及对应收藏，并清理其 R2 封面 |
| `GET /api/admin/buildings` | 查询教学楼及各楼教室数 |
| `POST /api/admin/buildings` | 新增教学楼（`name`、`sortOrder`） |
| `DELETE /api/admin/buildings/:id` | 删除空教学楼；楼内仍有教室时返回 `409 CONFLICT` |
| `GET /api/admin/classrooms` | 查询教室列表，支持 `buildingId` 和 `q` |
| `POST /api/admin/classrooms` | 新增教室 |
| `PUT /api/admin/classrooms/:id` | 更新教室信息 |
| `DELETE /api/admin/classrooms/:id` | 删除教室及其关联收藏和占用记录 |
| `GET /api/admin/users` | 查询用户列表（演示账号置顶，含课程数和书目数） |
| `POST /api/admin/demo/reset` | 传入 `{ mode: "sample" | "empty" }` 重置演示账号数据 |
| `DELETE /api/admin/users/:id` | 删除普通用户（内置 `demo` 账号禁止删除），级联清理数据与封面 |

## 数据安全边界

- 管理员后台修改的学期配置写入 KV `semester:config`，保存后立即对所有用户生效。
- 重置演示账号仅清理 `demo` 的课程、书目、收藏、偏好和封面，不会影响普通用户与公共教室数据。
- 删除普通用户前会在同一 D1 批次内清理其他用户对该用户书目的收藏，避免留下悬空收藏记录。
