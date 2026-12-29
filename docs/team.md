# 团队分工

本文件说明“校园生活通”四人团队的成员标识、角色划分与协作约定。成员统一以 GitHub 用户名标识。

## 成员与角色

| 角色 | GitHub 用户名 | 主责 | 具体任务 |
|---|---|---|---|
| 组长 / 后端 | `shld305` | 项目统筹 + 后端开发 | 项目统筹与排期；Git 仓库与分支策略；Pull Request 审核与合并；技术方案与代码规范把关；Cloudflare Workers 后端 API 与 D1 / KV / R2 存储接入（账号鉴权、课程表、自习室、二手书、收藏、偏好、备份与上传）；D1 迁移脚本与公共/示例种子数据维护；数据隔离与接口契约冻结 |
| 前端 | `pircil680` | 前端界面与交互开发 | 基于 Vue 3 + TypeScript（MVVM 分层）+ Tailwind CSS 实现响应式 SPA（适配 PC 宽屏与手机小屏）；公共框架（路由、宽屏侧边导航与窄屏底部标签导航、深浅主题切换、通用组件、API 客户端与存储封装）；账号登录与演示体验及课程表、自习室、二手书三模块界面、封面压缩上传与备份交互；与后端对齐接口契约与类型定义 |
| 答辩 / 部署 | `HPPC114514` | Cloudflare CI / 部署 + 答辩与文档 | Cloudflare CI（Workers Builds Git 集成自动构建与持续部署配置、构建变量与 `scripts/prepare-wrangler.mjs` 等构建脚本维护、CI 失败排查）；Cloudflare 账号与 D1 / KV / R2 线上资源创建、远端迁移、上线验证；答辩 PPT、现场演示脚本、演示数据检查与预约答辩；最终报告、README 完善与 AI 提示词记录收集整理 |
| 测试 / bug | `2703393201` | 测试验证 + bug 跟踪 | 对照各模块文档与 [interactions.md](interactions.md) 编写并执行测试用例（必做流程、空状态、表单校验、二次确认、账号与数据隔离、宽窄屏与深浅主题）；维护 bug 清单（复现步骤与优先级）、推动修复并执行回归验证；协助核验公共教室数据、示例数据及线上环境可用性 |

## 各角色说明

### 组长 / 后端（`shld305`）

- 排期与统筹：把必做功能拆成里程碑，按角色分发任务并跟踪进度，先完成全部必做功能再推进加分项。
- 仓库与规范：维护分支策略与合并流程，审核 Pull Request 后合并到 `main`，合并前确认改动范围与说明；统一代码结构与命名，把关前后端类型定义与 `docs/` 文档同步。
- 后端与存储：基于 Cloudflare Workers 与 D1、KV、R2 实现三个模块与账号的 API、参数校验、错误处理与跨域控制；Durable Objects 仅在需要强一致时启用；按访问特征分配存储，文件上传前校验类型与体积上限，公共基础数据与个人数据在存储和接口层严格隔离。
- 数据与契约：维护 D1 迁移脚本、公共教室数据与示例种子数据，负责接口契约冻结；与前端协作推进，任务拆解、数据结构与验收细则见 [implementation-plan.md](implementation-plan.md) 和 [tech-stack-plan.md](tech-stack-plan.md)。

### 前端（`pircil680`）

- 架构与规范：以 [tech-stack.md](tech-stack.md) 为准，使用 Vue 3 + TypeScript（严格模式）+ Tailwind CSS，遵循 View / ViewModel / Model 分层。
- 公共框架：搭建应用入口、路由、宽屏侧边导航与窄屏底部标签导航、浅色 / 深色主题切换、统一 API 客户端与存储访问层，以及空状态、字段级校验提示、轻提示、二次确认弹窗等通用组件。
- 业务模块与交互：对照 [schedule.md](schedule.md)、[classroom.md](classroom.md)、[books.md](books.md) 实现课程表、自习室查询与二手书信息板界面，落实账号登录/登出/演示体验、封面压缩上传与个人数据导入导出重置交互，严格遵循 [interactions.md](interactions.md)。
- 契约对齐：与后端同步接口路径、请求参数、响应结构与类型定义，跨模块联动（如二手书按课程聚合依赖课程表模块）在相关文档注明依赖关系。

### 答辩 / 部署（`HPPC114514`）

- Cloudflare CI 与线上部署：负责 Cloudflare 账号与 D1、KV、R2 线上资源创建，维护 Cloudflare CI（Workers Builds Git 集成自动构建与持续部署流水线、构建变量与 `scripts/prepare-wrangler.mjs` 等构建配置）及构建失败排查，执行远端 D1 迁移并完成上线验证。
- 答辩准备：准备答辩 PPT 与现场演示脚本，检查演示数据可用性，负责预约答辩时间。
- 文档与记录：完善 README 与最终报告，统一收集整理团队使用 AI 辅助编程的提示词记录。

### 测试 / bug（`2703393201`）

- 测试用例：对照各模块文档与 [interactions.md](interactions.md) 编写并执行测试用例，覆盖必做流程、空状态、表单校验、二次确认、账号与数据隔离、宽窄屏适配与深浅主题切换。
- Bug 跟踪：维护 bug 清单（含复现步骤、环境与优先级），推动对应成员修复并执行回归验证直至闭环。
- 数据与环境核验：协助核验公共教室数据、示例数据的完整性与线上环境可用性。

## 协作约定

- 分支与合并：成员各自在各自的 fork 仓库（`用户名/finalwork`）的 `main` 分支上开发，本地提交推送到自己 fork 的 `main` 分支，再通过 Pull Request 合并到主仓库 `shld305/finalwork` 的 `main` 分支，由组长 / 后端（`shld305`）审核合并；不建功能分支。
- 同步上游：每次动手改代码之前，先检查主仓库 `shld305/finalwork` 的 `main` 是否有新提交。成员执行 `git fetch upstream` 后用 `git log --oneline main..upstream/main` 判断；组长（`shld305`）没有 `upstream`，用 `git fetch origin` 与 `git log --oneline main..origin/main` 判断。上游有更新时，成员先把自己 fork 的 `main` 同步到上游（`git merge --ff-only upstream/main` 并 `git push origin main`），再在本地 `git pull --ff-only origin main`；组长只需 `git pull --ff-only origin main`。`--ff-only` 失败说明本地有未推送提交或已与上游分叉，不得强推，应先说明情况并处理。
- 交接点：前后端以 [implementation-plan.md](implementation-plan.md) 与 [tech-stack-plan.md](tech-stack-plan.md) 第 5 节接口契约为准对齐类型与数据格式；答辩 / 部署（`HPPC114514`）负责 Cloudflare CI、线上环境与演示准备；测试 / bug（`2703393201`）的测试用例与 bug 清单作为验收与回归依据。
- 契约同步：功能字段、接口契约、业务规则或交互方式变更时，同步更新 `docs/` 下对应文档，涉及阶段划分或接口契约的同步更新实现计划。
- 变更范围：修改单个模块不得破坏其他模块的既有功能。
- 提示词记录：使用 AI 辅助编程时保留提示词，由答辩 / 部署（`HPPC114514`）统一收集整理。
