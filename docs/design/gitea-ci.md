# Gitea 测试流水线

仓库归属项目，流水线归属仓库。一个 Gitea 仓库可以配置多条流水线，每条流水线选择触发分支、构建目录、Dockerfile 和同项目的应用测试目标。构建记录与发布记录共享同一个 Git 提交。ShipDeck 提供站内代码浏览、提交记录、单提交 Diff 和合并请求。评论和审批使用 Gitea。

## 安装

将 `compose.ci.yaml` 加到现有 Compose 命令中。启动前在 `.env` 设置随机且持久保存的 `SHIPDECK_GITEA_SECRET_KEY`。默认 Gitea 页面是本机 `http://localhost:3401`。迁移部署时按实际域名和端口设置 `SHIPDECK_GITEA_PUBLIC_URL` 和 `SHIPDECK_GITEA_PORT`。

```sh
docker compose -f compose.yaml -f compose.ci.yaml up -d --build
```

通过 Gitea 容器的 `gitea admin user create --help` 查看初始账号创建方法。私有仓库需要在 `.env` 配置 `SHIPDECK_GITEA_READ_TOKEN`，令牌的账号应能读取关联仓库，并具备 `read:repository` 权限。配置 `SHIPDECK_GITEA_PROVISION_TOKEN` 可从 ShipDeck 新建私有仓库和同步推送 Webhook。当前 Gitea 的个人仓库创建接口要求 `write:user`，管理 Webhook 要求 `write:repository` 以及对应仓库的管理权限。保留 Gitea 的 `gitea-data` 卷和配置中的密钥可迁移仓库、账号及 webhook。ShipDeck 的项目、构建和发布记录继续使用 PostgreSQL。

## 关联仓库

1. 从项目的「仓库」页签创建私有仓库或关联已有仓库。在同一项目为应用配置测试部署目标。
2. 进入仓库的「流水线」页签，逐条选择分支、构建目录、Dockerfile 路径和应用测试目标。目录和 Dockerfile 均相对仓库根目录。monorepo 可用两个子目录分别构建，也可以用仓库根目录作为构建上下文，选不同的 Dockerfile。执行器目前构建 `linux/amd64`。
3. 在仓库的「推送触发设置」同步到 Gitea。手动配置时，复制 URL 和签名密钥，设置 Gitea 类型、JSON 内容、推送事件。第一版的应用级 Webhook 地址迁移后仍可接收事件，并分发给相应仓库下的流水线。
4. 向流水线配置的分支推送。也可以在仓库详情手动运行该分支当前提交。管理员配置仓库和流水线，项目开发者可以查看记录并运行获授权的测试流水线。

## 站内浏览

- 「代码」显示默认分支的文件目录。可以搜索切换分支、逐级浏览目录、预览 UTF-8 文本。文件预览上限 128 KiB。
- 「提交记录」按分支分页，点击提交查看它的统一 Diff 和父提交。多文件补丁可以按文件跳转。Diff 预览上限 256 KiB 或 3,000 行。
- 分支、文件路径、提交和页码放在页面 URL 中。每个浏览接口先用 ShipDeck 会话核对项目及仓库权限，再由服务端以 Gitea 只读凭据读取。目录和文件正文按同一个提交 SHA 读取，仓库内容按文本渲染。浏览无需个人 Git 令牌。

## 合并请求

- 仓库的「合并请求」页签显示 Gitea 中的请求。项目成员可比较同一仓库的两个分支并创建 MR，平台管理员执行合并。ShipDeck 在每次请求中验证会话和项目权限。
- 读取使用 Gitea 只读凭据。创建和合并使用现有的 `SHIPDECK_GITEA_PROVISION_TOKEN`，需具备 `write:repository` 和对应仓库权限。Gitea 记录服务账号身份，ShipDeck 应用日志记录发起操作的用户 ID、仓库 ID 和 MR 编号。
- 创建和合并前核对已查看的源、目标提交。合并时将源提交 SHA 传给 Gitea，采用仓库默认的合并策略，遵守分支保护，不自动删除源分支。和普通推送一样，目标分支更新可能匹配现有流水线。
- MR 详情的「在 Gitea 评审」直达 Gitea 对应的评审页面，用于评论和审批。需要单独登录有权限的 Gitea 账号。Gitea 会以 404 响应未授权的私有仓库页面。

## 个人 Git 凭据

在 `.env` 配置 `SHIPDECK_GITEA_GIT_USER` 和 `SHIPDECK_GITEA_GIT_TOKEN`。这是服务端 Git 传输凭据，账号需要有目标仓库的访问权限，令牌使用 `write:repository`。个人令牌从 ShipDeck 生成，日常 Git 操作使用仓库详情里的 ShipDeck 克隆地址。在跨机器访问时给 ShipDeck 配置 HTTPS。

仓库详情的「克隆与推送」提供可复制的地址和克隆命令。空仓库的「代码」页提供初始化本地目录和迁移已有仓库的命令。迁移命令添加 `shipdeck` 远程，将当前分支及其提交历史推送到默认分支。其他分支和标签可按需单独推送。

```sh
git clone https://shipdeck.example.com/git/项目标识/仓库所有者/仓库名.git
```

Git 提示认证时，用户名填 ShipDeck 账号名，密码填「Git 凭据」中生成的令牌。令牌有效期为 90 天，创建时显示一次，用户可随时撤销。服务端只存摘要。Git 克隆、拉取和推送使用相同的项目成员权限，每个 Git HTTP 请求都会重新检查账号、令牌和项目成员关系。成员移除后，后续请求立即被拒绝。 [Gitea 反向代理文档](https://docs.gitea.com/administration/reverse-proxies/)

ShipDeck 记录发起 Git 拉取或推送请求的真实账号、令牌引用和仓库。Gitea 侧的传输身份是 ShipDeck 服务账号；用户提交对象里的作者和提交者信息由 Git 原样保留。个人令牌仅用于 ShipDeck 提供的 Git HTTP 入口，管理凭据和令牌的列表、新建、撤销使用已有的 ShipDeck 登录态。

## 执行与追踪

- ShipDeck 对 Gitea Webhook 原始请求体做签名校验，按仓库和分支查找启用的流水线。每条流水线对同一分支和提交的推送只入队一次，可手动重跑该提交。暂停和修改流水线会影响后续入队，已入队任务使用记录中的运行配置。
- 执行器从 Gitea 读取指定提交的源码压缩包，交给独立 BuildKit 构建。BuildKit 通过容器内的共享 Unix 套接字提供构建服务。Compose 中的 BuildKit 容器以特权模式运行，适用于受信的团队仓库。
- 执行器通过已验证主机指纹的 SSH 连接导入镜像，并按目标主机返回的镜像 ID 创建发布任务。测试阶段可使用已有的 SSH 链路，后续接入镜像仓库时再增加镜像拉取交付模式。
- 构建、健康检查、入口切换和回滚都有对应记录。构建失败时不会创建发布，发布失败时入口继续服务旧版本。构建记录和发布详情里的提交 SHA 直达 ShipDeck 仓库的提交 Diff。
