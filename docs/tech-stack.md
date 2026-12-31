# 技术栈与架构指引

本文件定义“校园生活通”的前后端技术选型、架构分层与 Cloudflare 生态资源分工。功能需求与交互规则见各业务文档，技术实现需满足本文件约束。

## 整体架构

项目采用前后端分离架构，前端遵循 MVVM（Model-View-ViewModel）模式：

- 前端为纯浏览器单页应用（SPA），负责界面渲染、响应式交互与本地状态管理，通过 HTTP API 与后端通信。
- 后端完全基于 Cloudflare Workers 生态构建，按职责拆分计算层与存储层，不依赖自建传统服务器。
- 前端构建后的静态产物可通过 Cloudflare Workers Static Assets 托管，与后端 API 统一部署。

## 前端技术栈

### 核心选型

- 框架与语言：Vue 3（Composition API）+ TypeScript，开启严格类型检查。
- 运行形态：纯浏览器端 SPA，使用路由管理“课程表”“自习室查询”“二手书信息板”三个模块，切换时不整页刷新。
- MVVM 分层：
  - View：Vue 单文件组件，负责页面结构与事件触发，不直接编写接口请求和复杂业务计算。
  - ViewModel：状态管理与组合式函数（Composable），负责响应式状态、表单校验、筛选排序逻辑及调用 API。
  - Model：TypeScript 数据模型与 API 客户端封装，与后端接口数据结构保持一致。

### 响应式与多端适配

使用响应式布局框架或样式方案（如 Tailwind CSS 或响应式 UI 组件库，配合 CSS Grid 与 Flexbox），按屏幕宽度区分两类核心视口：

- PC 宽屏：左侧固定导航、完整周课表网格、多列卡片或宽表格布局。
- 手机小屏：底部标签导航、单日切换或横向滑动课表、单列卡片与抽屉式筛选面板，避免内容挤压与横向溢出。

## 后端技术栈（Cloudflare Workers 生态）

### 业务逻辑层

- Cloudflare Workers：承担全部 HTTP API 路由、参数校验、业务逻辑编排、错误处理与跨域控制。
- Durable Objects（持久对象）：已启用 `ChatRoom`（基于 `partyserver` + SQLite 存储 + WebSocket Hibernation），用于二手市集的买卖双方 1v1 实时私聊消息持久化与低成本推送。

### 数据管理层

后端数据按访问特征分配到 D1、KV 和 R2：

| 服务 | 定位 | 项目中的用途 |
|---|---|---|
| Cloudflare D1 | 关系型 SQL 数据库 | 用户、会话、课程、教学楼、教室及占用、二手市集（`books` 表含 `category`）、收藏、私聊会话索引（`chat_threads`）和个人偏好 |
| Cloudflare Durable Objects | 有状态实时协调与 SQLite 存储 | `ChatRoom`（`partyserver`）：按交易会话隔离的 1v1 实时聊天室与历史消息持久化 |
| Cloudflare KV | 读多写少的键值存储 | 读取 semester:config 中的默认周次与作息时间表 |
| Cloudflare R2 | 对象与静态资产存储 | 二手书封面和 JSON 备份快照。D1 的 books.cover_key 保存封面对象键 |

### 数据边界与安全

- **个人数据与公共基础数据隔离**：在 D1 表结构与接口层严格区分公共基础表（教学楼与教室）和个人数据表（课表、二手书、收藏、偏好）。清空、导出或导入个人数据时，接口只处理个人数据作用域，不得修改公共基础数据。
- 文件上传校验：Worker 校验封面文件头、声明类型和 2 MiB 上限。备份导入直接读取 JSON 请求体。

## 工程规范

- 类型同步：调整 Workers 绑定（D1、KV、R2、Durable Objects）后，及时重新生成并同步环境绑定类型定义。
- 运行时配置：Workers 保持较新的 `compatibility_date`；密钥与敏感配置通过 Secrets 管理，不提交到代码仓库。
- 可观测性：生产环境开启 Workers Logs 与 Traces（同时启用 `observability.enabled` 和 `observability.traces.enabled`），输出结构化日志便于排查问题。
- 契约一致：接口路径、请求参数与响应结构变更时，同步更新前后端 TypeScript 类型定义及 `docs/` 下对应文档。
