# 登录、会话与账号管理

## 初始化首位管理员

首次安装时由能够操作 ShipDeck 容器的部署者运行初始化命令，自行指定账号名和密码。密码从标准输入读取。初始化事务串行检查账号表，只有空表可以创建首位管理员。命令及使用方式见 [README](../../README.md#创建首位管理员)。

业务账号由登录后的管理员在「账号管理」创建，角色可选管理员或开发者。管理员可以修改账号名与角色，或停用账号；停用后该账号不能登录，也不再出现在项目成员的候选列表中。账号列表分页。账号名按小写保存，密码使用 Argon2id 哈希。初始密码由管理员通过团队约定的私密渠道交付。用户界面提供账号密码登录入口。

## 权限与会话

| 身份 | 能力 |
| --- | --- |
| 匿名访问者 | 获取登录用 CSRF Token、提交登录、读取平台健康检查 |
| 开发者 | 登录、查看当前身份与服务状态、查看已加入的项目和应用、向测试目标发布、查看发布记录、退出 |
| 管理员 | 拥有开发者能力，管理账号新增、编辑与停用，管理全部项目、主机、部署目标和生产发布 |

NestJS 守卫默认要求有效会话。后端每次读取当前有效账号及角色，账号停用后会拒绝其旧会话。页面导航和操作按钮按角色显示，每个 API 独立校验权限：账号、主机和删除类接口只接受管理员，项目数据按成员关系过滤，生产发布只接受管理员，见 [第一阶段开发方案](platform-foundation.md)。

登录成功时更换 Session ID。Cookie 只保存不透明的会话标识，服务端会话存于 PostgreSQL 的 `auth_sessions` 表，Cookie 有效期 12 小时。退出后从数据库移除会话并清除 Cookie。写请求，包括登录，校验与当前会话绑定的 CSRF Token。登录失败也受 IP 频率限制。 [会话管理](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) · [CSRF 防护](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) · [密码存储](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

本机开发使用回环地址和 HTTP。部署到 HTTPS 反向代理后设置 `SHIPDECK_COOKIE_SECURE=true`，将 `SHIPDECK_PROXY_HOPS` 设置为实际受信任的代理跳数，并由代理写入正确的 `X-Forwarded-Proto: https`。同一套部署实例使用同一个高熵 `SHIPDECK_SESSION_SECRET`。 [Express Session 配置](https://expressjs.com/en/resources/middleware/session.html)

## 登录主视觉

资产为用内置 ImageGen 生成并压缩的 [黑白基础设施建筑图](../../apps/web/src/assets/login-infrastructure.webp)。桌面大幅摄影建立品牌识别，白色表单提供主要操作，窄屏优先展示登录表单。

生成提示词：

> Generate one image as the full-height left-side visual asset for a premium developer operations console login, portrait 4:5 composition. A photorealistic monochrome architectural photograph inside a monumental but understated industrial data infrastructure hall, a sequence of stacked graphite steel horizontal decks and vertical columns, strict perspective toward a restrained narrow white light well, tactile brushed metal and smooth concrete, simple geometry, charcoal black and neutral grayscale only. Art direction: editorial architectural photography, cinematic scale with carefully controlled contrast, practical soft light, quiet and sophisticated. Main architectural interest in the center to lower right, the upper left quarter and lowest left edge mostly dark enough for white text to be overlaid separately. No human subjects, no text, no letters, no logos, no graphics, no UI, no neon, no colored highlights. The scene should remain legible behind a mild dark scrim and crop well in a vertical panel.
