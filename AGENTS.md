# ShipDeck 交付台

ShipDeck 是面向开发团队的自托管 CI/CD 平台。团队用 Docker Compose 启动平台，启用 Gitea、连接 Docker 主机，在项目中管理成员、仓库和应用。流水线归仓库，部署目标归应用和环境。当前支持个人 Git 令牌、仓库分支触发构建、测试发布以及已有镜像发布与回滚。 [实现与验收状态](docs/implementation-status.md)

## 工程底座

- `apps/web` 使用 Vite+、React 和 TypeScript。TanStack Router 管理路由，TanStack Query 管理 API 数据，shadcn/ui 与 Tailwind CSS 提供界面组件和主题。当前提供登录、账号管理、服务状态、项目与应用、资源主机和发布记录页面。
- `apps/api` 使用 NestJS、Express、TypeORM 和 PostgreSQL。数据库变更通过 migration 管理。登录态采用服务端 Session，业务 API 默认要求登录。列表接口分页返回，每页默认 20 条；项目、应用、主机和部署目标只做逻辑删除。
- 仓库使用 pnpm workspace。容器交付时由 NestJS 同源提供页面和 `/api`，Compose 依次启动 PostgreSQL、执行迁移并启动应用。
- 本地开发、镜像搬迁和数据库备份恢复命令见 [README](README.md)。

## 阅读入口

| 要了解的内容 | 文档 |
| --- | --- |
| 产品蓝图、Git、云主机和测试泳道 | [产品蓝图](docs/blueprint/product-roadmap.md) |
| 当前要交付的范围和验收条件 | [第一阶段需求](docs/requirements/phase-01-foundation.md) |
| Gitea、Git 令牌、仓库流水线 | [Gitea 接入方案](docs/design/gitea-ci.md) |
| 登录、权限和 Docker 发布实现方案 | [第一阶段开发方案](docs/design/platform-foundation.md) |
| 首位管理员、会话与角色权限 | [认证方案](docs/design/authentication.md) |
| 术语、资源关系和行为约定 | [发布与资源模型](docs/specs/delivery-model.md) |
| React、shadcn/ui、NestJS 等开发技能的选用与安装 | [技能索引](skills/README.md) |
| 前端组件使用规则、主题和页面验收 | [界面规范](rules/ui.md) |
| 文档全览 | [项目文档](docs/README.md) |

处理开发任务时，先看对应的阶段需求和开发方案，再按 [技能索引](skills/README.md) 选择相关能力。

新增或修改前端界面时，必须遵守 [界面规范](rules/ui.md#前端组件使用规则)。所有用户可见的交互控件统一通过项目的 shadcn/ui（Base Nova）组件库提供。改动已有界面时，同步替换触及范围内使用浏览器默认外观的控件和提示。
