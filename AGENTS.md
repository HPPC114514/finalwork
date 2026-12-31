# AGENTS.md

“校园生活通”是 AI 辅助编程课程的期末作业，整合课程表、自习室查询和二手书信息板三个模块。本文件是项目的入口指引、文档目录以及功能与协作约束。

## 文档目录

| 文档 | 内容 |
|---|---|
| [docs/tech-stack.md](docs/tech-stack.md) | 技术栈与架构指引（Vue + TS、Cloudflare Workers 生态与存储分工） |
| [docs/common.md](docs/common.md) | 公共基础功能、多端适配、备份重置和数据划分边界 |
| [docs/schedule.md](docs/schedule.md) | 课程表模块功能说明（必做与加分） |
| [docs/classroom.md](docs/classroom.md) | 自习室查询模块功能说明（必做与加分） |
| [docs/books.md](docs/books.md) | 二手市集模块（含二手书子集）与实时交易私聊说明 |
| [docs/profile.md](docs/profile.md) | 个人主页模块功能说明（显示名、头像、签名与 README.md） |
| [docs/admin.md](docs/admin.md) | 管理员后台与 `ADMIN_SECRET` 鉴权说明 |
| [docs/deployment.md](docs/deployment.md) | Cloudflare Workers 部署流程（Workers Builds、CLI、外部 CI、验收与回滚） |
| [docs/interactions.md](docs/interactions.md) | 通用交互规则与边界场景 |
| [docs/team.md](docs/team.md) | 四人团队分工与协作约定（组长/后端、前端、答辩/部署、测试/bug，以 GitHub 用户名标识） |
| [docs/implementation-plan.md](docs/implementation-plan.md) | 前后端实现计划（阶段划分、目录结构、接口契约、验收标准） |
| [docs/tech-stack-plan.md](docs/tech-stack-plan.md) | 前后端技术职责细化与可执行方案（任务清单、数据结构、接口契约细化、验收与交接） |

## 使用指引

1. 开发或修改任一模块前，先阅读 [docs/tech-stack.md](docs/tech-stack.md)、对应的模块文档，以及 [docs/common.md](docs/common.md) 和 [docs/interactions.md](docs/interactions.md)。
2. 调整功能字段、接口契约、业务规则或交互方式时，同步更新 `docs/` 下对应文档，保证文档与实现一致。
3. 新增模块或专题说明时，在 `docs/` 下新建文档，并在本文件的“文档目录”表中登记。

## 项目要求

- 分层交付：按“必做 / 加分”顺序推进，先完成全部必做功能，再视进度补齐加分项。
- 数据隔离：**清空、导出或导入个人数据时，不得影响教学楼与教室等公共基础数据。**
- 开箱可演示：首次打开且无个人数据时，自动填充示例课表和示例二手书。
- 多端可用：同时适配 PC 宽屏和手机小屏，保证窄屏下的浏览与操作清晰可用。
- 交互一致：所有模块的空状态、表单校验、操作反馈和二次确认均按 [docs/interactions.md](docs/interactions.md) 执行。

## 项目约束

- 架构与前端约束：采用前后端分离与 MVVM 模式；前端使用 Vue + TypeScript 构建纯浏览器端响应式 SPA，适配 PC 宽屏与手机小屏。
- 后端约束：基于 Cloudflare Workers 生态实现，业务逻辑使用 Workers 与 Durable Objects（按需），数据管理分别使用 D1（关系数据）、KV（键值配置与缓存）和 R2（图片与文件资产）。详见 [docs/tech-stack.md](docs/tech-stack.md)。
- 文档命名规范：`docs/` 下的文件名统一使用小写英文字母与短横线（如 `tech-stack.md`），不使用中文和空格。
- 变更范围控制：修改单个模块时，不破坏其他模块的既有功能；涉及跨模块联动（如二手书按课程聚合）时，在相关文档中注明依赖关系。
- Git 工作流：成员在各自的 fork 仓库（`用户名/finalwork`）的 `main` 分支上开发，本地提交推送到自己 fork 的 `main` 分支，再通过 Pull Request 合并到主仓库 `shld305/finalwork` 的 `main` 分支，由组长 / 后端（`shld305`）审核合并；不在主仓库直接提交，也不使用额外功能分支。

## Git 身份与远端（AI 助手按此执行）

本节是给 AI 助手看的可执行约定。这份文件由全体成员的 AI 助手读取，同一条规则对组长和成员的动作不同，因此 AI 助手必须先判定身份，再只执行该身份对应的动作。在每次修改代码前，以及执行任何提交、推送或建 PR 之前，都要重新确认身份与远端并同步上游，不要凭猜测操作。

1. 判定身份（第一步，必须先做）：
   - 运行 `git remote -v` 和 `git config user.name`，对照 [docs/team.md](docs/team.md) 的成员表。
   - `origin` 为 `shld305/finalwork` 且 `user.name` 为 `shld305`：组长身份。
   - `origin` 为 `用户名/finalwork` 且 `user.name` 是成员表中的成员：成员身份。
   - 无法确认时（`user.name` 为空、不在成员表内，或与 `origin` 指向不一致），先向本人询问 GitHub 用户名并确认身份，不要猜测，也不要默认按组长处理。

2. 每次修改代码前先检查上游（强制）：动手改代码之前，先确认上游有没有新提交。
   - 成员：运行 `git fetch upstream`，再看 `git log --oneline main..upstream/main`，有输出表示上游已更新。
   - 组长（`shld305`）：没有 `upstream`，改用 `git fetch origin` 与 `git log --oneline main..origin/main` 判断。
   - 上游有更新时，成员先把自己的 fork 同步到上游，再在本地拉取自己的 fork：

```bash
git checkout main
git merge --ff-only upstream/main
git push origin main
git pull --ff-only origin main
```

   - 组长只需 `git pull --ff-only origin main`。
   - 上游没有更新时跳过同步，直接改代码。
   - `--ff-only` 失败说明本地有未推送提交或已与上游分叉，不要强推，先向本人说明情况并等待处理。
3. 组长身份（`shld305`）的远端与推送：`origin` 保持 `https://github.com/shld305/finalwork`，不需要 `upstream`；本地提交后直接 `git push origin main`，并负责审核合并成员 PR。
4. 成员身份的远端与推送：`origin` 必须是本人 fork 的 `https://github.com/<用户名>/finalwork.git`，`upstream` 为主仓库 `https://github.com/shld305/finalwork.git`；本地提交只推送到自己 fork 的 `main` 分支（`git push origin main`），不建功能分支。若发现 `origin` 仍指向主仓库，按下列命令改成本人 fork（`<用户名>` 替换为成员 GitHub 用户名）：

```bash
git remote rename origin upstream
git remote add origin https://github.com/<用户名>/finalwork.git
git remote -v
git push -u origin main
```

5. 成员身份的前置条件：本人 fork 必须已在 GitHub 上创建。AI 助手无法代为创建 fork，发现没有 fork 时应提示成员先在 GitHub 页面点击 Fork。
6. 全体适用的提交身份：`git config user.name` 与 `git config user.email` 必须是操作者本人的 GitHub 账号信息，避免提交名义错乱。
7. 禁止项（全体适用）：不得向 `upstream`（主仓库）直接 push；不得使用 `git push --force` 覆盖远端历史；不得在主仓库或本人 fork 创建功能分支，成员一律在 fork 的 `main` 上提交，合并统一走 PR 到 `shld305/finalwork` 的 `main`。
