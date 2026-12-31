# 个人主页模块

本文说明“校园生活通”的公开个人主页模块（类 GitHub Profile），包括展示内容、可编辑字段、`README.md` 安全渲染、头像上传与跨模块联动规则。

## 路由与入口

- `/profile`：当前账号（含内置演示账号 `demo`）的个人主页，支持直接编辑与实时预览。
- `/u/:username`：任意账号的公开个人主页。若访问者正是本人，同样会显示「编辑主页」按钮。
- 入口：主导航「主页」标签（PC 左侧栏 / 手机底栏）、侧边栏账号菜单、二手市集详情弹窗中的发布者卡片，以及私聊（IM）会话中的对方头像与昵称。

## 可编辑字段与不可变字段

| 字段 | 存储位置 | 约束 | 说明 |
|---|---|---|---|
| `id` | `users.id` | 不可修改，不对外公开 | 账号主键 |
| `username` | `users.username` | 不可修改，公开展示 | 登录 ID，也是 `/u/:username` 路径参数 |
| `displayName` | `users.display_name` | ≤ 32 字，可留空 | 页面展示昵称；留空时回退显示 `username` |
| `bio` | `users.bio` | ≤ 160 字，可留空 | 一句话个性签名 |
| `avatarKey` | `users.avatar_key` | R2 对象键 `avatars/{userId}/{uuid}.{ext}` | 头像文件由前端居中裁切为方形并压缩后上传 |
| `readmeMd` | `users.readme_md` | ≤ 10,000 字，可留空 | 使用 GFM Markdown 装饰个人主页 |

## `README.md` 编辑与安全渲染

- 编辑模式支持「编辑 / 预览」切换、导入本地 `.md` 文件（≤ 50 KB、≤ 10,000 字）以及一键插入示例模板。
- 渲染使用 `marked`（启用 GFM 与换行）配合原生 `Element.setHTML()` 白名单消毒；在不支持原生 Sanitizer API 的浏览器（如部分旧版或 Safari）中按需动态加载 `DOMPurify` 回退。
- 外链仅允许 `http:`、`https:`、`mailto:`、相对路径 `/...` 与页内锚点 `#...`，并自动附加 `target="_blank" rel="noopener noreferrer"`；图片仅允许 `http:`、`https:` 与 `/api/uploads/...`，任务清单复选框强制只读禁用。

## 头像上传与清理

- 复用 `POST /api/uploads`，通过表单字段 `kind=avatar` 区分头像与二手书封面（默认 `cover`）。
- 服务端沿用文件头魔数复核与 2 MiB 体积上限，头像存储在 R2 `avatars/{userId}/...`，通过 `GET /api/uploads/*` 公开读取。
- 更换/移除头像、重置个人数据、管理员删除用户，以及备份导出时的 `pruneStorage`（超过 24 小时且未被引用的孤儿头像）均会自动尝试清理 R2 对象。

## 数据隔离与跨模块联动

- 公开主页**仅暴露**：`username`、`displayName`、`bio`、`avatarUrl`、`readmeMd`、`isDemo`、注册时间、公开在售/已售统计与**在售闲置**列表（含二手书及其他分类）。绝不暴露 `user.id`、课表、收藏或已下架物品。
- 跨模块联动：
  - **二手市集与实时 IM**：`GET /api/books`、`GET /api/books/:id` 与 `GET /api/chat/threads` 均关联 `users.display_name` 和 `users.avatar_key`，在商品详情及聊天窗口中同步展示头像、显示名与 `@username`；访问他人公开主页点击在售闲置时，也可直接点击「在线聊聊」发起实时私聊。
  - **备份与重置**：导出时携带 `profile` 字段；导入时兼容不含 `profile` 的旧版本备份；演示账号重置为 `sample` 时恢复示例主页。
  - **公共基础数据**：教学楼、教室与占用数据不受任何个人主页操作影响。

## 接口说明

| 方法与路径 | 说明 |
|---|---|
| `GET /api/profile` | 读取当前账号的个人主页（含 `avatarKey`） |
| `GET /api/profiles/:username` | 公开读取指定用户的个人主页（不存在返回 404） |
| `PUT /api/profile` | 更新当前账号的 `displayName`、`bio`、`avatarKey`、`readmeMd` |
| `POST /api/uploads` | 新增可选 `kind=avatar` 表单字段上传头像 |
