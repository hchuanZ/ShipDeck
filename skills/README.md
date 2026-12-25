# ShipDeck 技能索引

这里按开发任务指向项目相关的 skill。先查看当前会话可用的技能，再按需加载或安装匹配项。技能建议结合 [当前技术栈](../AGENTS.md) 和对应的 [开发方案](../docs/design/) 使用。

| 开发任务 | 建议加载 | 参考入口 |
| --- | --- | --- |
| React 组件、Hooks 和渲染性能 | `react-best-practices` | [React 文档](https://react.dev/learn) · [Vercel React 技能](https://github.com/vercel-labs/agent-skills#react-best-practices) |
| 管理台界面、样式和交互 | `frontend-skill`、`design-system`，需要组件时加载 `shadcn` | [ShipDeck 界面规范](../rules/ui.md) · [shadcn/ui 技能](https://ui.shadcn.com/docs/skills) |
| 界面视觉复核、窄屏和可访问性 | `ui-ux-pro-max` | [主题与验收基准](../rules/ui.md#验收) |
| React 路由和 API 缓存 | 按任务查对应官方文档 | [TanStack Router](https://tanstack.com/router/latest/docs/overview) · [TanStack Query](https://tanstack.com/query/latest/docs/framework/react/overview) |
| NestJS 模块和接口 | `nestjs`、`nestjs-feature` | [NestJS 官方 Skills](https://github.com/nestjs/agent-skills) |
| 登录、会话和项目权限 | `nestjs-auth` | 示例结合 ShipDeck 的 Express 和服务端 Session 方案使用。 [NestJS 官方 Skills](https://github.com/nestjs/agent-skills) |
| TypeORM、PostgreSQL 和迁移 | `nestjs-data` | [NestJS 官方 Skills](https://github.com/nestjs/agent-skills) |
| 健康检查、日志、容器和部署 | `nestjs-production` | [ShipDeck README](../README.md) · [NestJS 官方 Skills](https://github.com/nestjs/agent-skills) |
| 需要先确认接口或跨模块行为的变更 | `openspec`（如果当前环境已安装） | [ShipDeck 规格与知识沉淀](../docs/specs/delivery-model.md) |

需要把某个上游技能装到当前项目时，从仓库根目录按任务选择命令。

```sh
# shadcn/ui 组件与布局
npx skills add shadcn/ui --skill shadcn -a codex

# 正在做登录与权限
npx @nestjs/skills add nestjs-auth

# 正在做数据库和迁移
npx @nestjs/skills add nestjs-data
```

`skills/` 是仓库内的选用索引。Codex 项目级技能的发现目录是 `.agents/skills/`，安装在该目录的技能可供项目会话发现。 [Codex 项目级技能目录](https://developers.openai.com/api/reference/cli) · [shadcn/ui 安装说明](https://ui.shadcn.com/docs/skills#install) · [NestJS 安装说明](https://github.com/nestjs/agent-skills#install)
