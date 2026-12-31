# 二手市集模块（含二手书子集）

本模块围绕校园闲置交易提供发布、检索、筛选、收藏与买卖双方实时私聊（IM）功能。**二手书**作为二手市集的默认子集保留全部教材专属字段，旧路径 `/books` 自动重定向至 `/market?category=book`。

## 分类体系

| 分类键 `category` | 中文名称 | 说明 |
|---|---|---|
| `book` | 二手书 | 默认子集，包含「作者」与「对应课程」专属字段 |
| `digital` | 数码电子 | 耳机、平板、配件等 |
| `daily` | 生活日用 | 台灯、收纳、宿舍用品等 |
| `sports` | 运动户外 | 球拍、护具、骑行用品等 |
| `other` | 其他闲置 | 无法归入以上分类的闲置物品 |

> 已投产兼容：D1 继续沿用 `books` 表（增量迁移 `0003_market_and_chat.sql` 增加 `category TEXT NOT NULL DEFAULT 'book'`），旧记录及不含 `category` 字段的 `version: 1` 备份在导入时自动归入 `book`。

## 必做功能

### 发布与状态管理

支持发布、编辑和删除物品，以及一键标记“已售 / 下架”或“重新上架”。字段包括：

- 分类（`category`，默认 `book`）
- 名称（二手书下展示为“书名”）
- 作者、对应课程（**仅 `category === 'book'` 时显示并保存**；非书类提交时服务端自动置为 `null`）
- 售价
- 成色（全新、九成新、八成新、七成及以下）
- 联系方式
- 描述（二手书下展示为“书况描述”）
- 封面图

### 双视图与多维筛选

- 顶部提供单行可横向滚动的分类 Tab（全部 / 二手书 / 数码电子 / 生活日用 / 运动户外 / 其他闲置）。
- 支持在“卡片视图”和“列表视图”之间切换。
- 关键词搜索匹配名称、作者、对应课程和描述；组合筛选支持价格区间、成色、售卖状态（全部、在售、已售、已下架）与“仅看已收藏”。

### 收藏、发布者主页与详情联系

- 支持收藏感兴趣的物品，方便回看和对比。
- 详情弹窗展示发布者卡片（头像、显示名、`@username`），点击直达 `/u/:username` 公开个人主页。
- 详情弹窗提供“一键复制联系方式”按钮；对他人发布的物品额外提供 **“在线聊聊”** 按钮。

## 实时交易私聊（IM）

基于 **`partyserver` + `partysocket` + Cloudflare Durable Objects（SQLite + WebSocket Hibernation）** 实现 1v1 买卖实时沟通：

- **会话索引**：D1 新增 `chat_threads` 表，按 `(item_id, buyer_id)` 唯一建会话，记录最新消息摘要与买卖双方未读数。
- **实时通道**：每个会话对应一个独立的 `ChatRoom` Durable Object 实例（`hibernate: true`），内置 SQLite 持久化消息（进房自动下发最近 50 条），通过 `/api/parties/chat-room/:threadId` 建立 WebSocket 连接。
- **鉴权与边界**：
  - 仅注册登录后的个人账号可发起私聊或连入 WebSocket；内置演示账号 `demo` 点击“在线聊聊”或“我的消息”时引导登录，直接请求返回 `401`。
  - `onBeforeConnect` 复用 `session` Cookie 校验身份，并核对当前用户为该会话的买家或卖家（非参与者返回 `403`）。
  - 聊天记录不写入个人 JSON 备份，避免跨用户隐私泄露。
- **个人主页联动**：会话列表与聊天气泡复用 `<Avatar>` 实时展示对方的显示名、`@username` 与头像，点击可跳转至 `/u/:username` 公开主页。
- **消息约束**：单条文本上限 500 字，支持 `Enter` 发送与自动重连。

## 接口说明

### 市集物品接口（兼容 `/api/books`）

- `GET /api/books`：支持 `category`（`all` 或上述五类之一）、`q`、`minPrice`、`maxPrice`、`condition`、`status`、`onlyFavorites`、`sort`（`newest` / `price_asc` / `price_desc`）。
- `GET /api/books/:id`：已下架 `off_shelf` 仅对发布者可见，其他用户返回 `404`。
- `POST /api/books` / `PUT /api/books/:id`：必填 `title`、`price`（JSON 数字，`0～9999.99`）、`condition`、`contact`；可选 `category`（默认 `book`）、`author`、`courseName`、`description`、`coverKey`。
- `PATCH /api/books/:id/status`：切换状态（`on_sale` / `sold` / `off_shelf`）。
- `DELETE /api/books/:id`：删除物品并同步清理收藏、关联私聊会话与 R2 封面。

### 私聊接口

| 方法与路径 | 说明 |
|---|---|
| `GET /api/chat/threads` | 查询当前账号会话列表与未读汇总（演示账号返回 `authenticated: false`） |
| `POST /api/chat/threads` | 传入 `{ itemId }` 幂等发起 1v1 交易会话（禁止与自己或演示账号发起） |
| `POST /api/chat/threads/:id/read` | 清零当前账号在该会话的未读数 |
| `WS /api/parties/chat-room/:threadId` | `partyserver` WebSocket 实时通道（支持 `send`、`read` 消息与 `history`、`message` 推送） |

[上传封面](../worker/src/handlers/uploads.ts) 使用 `multipart/form-data`，字段名为 `file`，单张上限 2 MiB，支持 JPEG、PNG、WebP，声明类型须与文件头一致。
