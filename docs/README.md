# ShipDeck 项目文档

查看 [实现与验收状态](implementation-status.md)，对照当前代码、两家云主机验收记录和产品蓝图。

| 目录 | 回答的问题 | 第一份文档 |
| --- | --- | --- |
| [蓝图](blueprint/) | ShipDeck 解决什么问题、团队怎么接入、平台最终提供哪些能力？ | [产品蓝图](blueprint/product-roadmap.md) · [全景图](blueprint/shipdeck-product-blueprint.png) |
| [阶段性需求](requirements/) | 当前阶段交付什么，怎样验收？ | [第一阶段 · 发布底座](requirements/phase-01-foundation.md) |
| [开发方案](design/) | 已选技术如何落地，数据和执行流程怎么组织？ | [第一阶段开发方案](design/platform-foundation.md) · [Gitea 测试流水线](design/gitea-ci.md) |
| [规格与知识沉淀](specs/) | 后续实现可以复用哪些术语、行为约定和已验证结论？ | [发布与资源模型](specs/delivery-model.md) |

开始一项任务时，先读对应的阶段需求，再找开发方案和相关规格。部署和本地开发命令见 [仓库 README](../README.md)，按任务选择技能见 [技能索引](../skills/README.md)。

第一阶段的 [页面清单](requirements/phase-01-foundation.md#第一版页面) 和 [开发顺序](design/platform-foundation.md#本阶段实现顺序) 以 [项目与部署关系](specs/delivery-model.md#归属关系) 为基础。

开发管理台界面时，参考 [界面规范](../rules/ui.md) 和现有的服务状态页。

登录与账号管理的实现及操作边界见 [认证方案](design/authentication.md)。
