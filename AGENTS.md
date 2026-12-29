# AGENTS.md

“校园生活通”是 AI 辅助编程课程的期末作业，整合课程表、自习室查询和二手书信息板三个模块。本文件是项目的入口指引、文档目录以及功能与协作约束。

## 文档目录

| 文档 | 内容 |
|---|---|
| [docs/tech-stack.md](docs/tech-stack.md) | 技术栈与架构指引（Vue + TS、Cloudflare Workers 生态与存储分工） |
| [docs/common.md](docs/common.md) | 公共基础功能、多端适配、备份重置和数据划分边界 |
| [docs/schedule.md](docs/schedule.md) | 课程表模块功能说明（必做与加分） |
| [docs/classroom.md](docs/classroom.md) | 自习室查询模块功能说明（必做与加分） |
| [docs/books.md](docs/books.md) | 二手书信息板模块功能说明（必做与加分） |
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
- Git 工作流：直接提交并推送到 `main` 分支，不要创建或使用额外功能分支。
