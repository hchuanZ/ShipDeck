# ShipDeck 交付台

ShipDeck 是自托管 CI/CD 平台。当前支持项目权限、内置 Gitea、站内代码与提交浏览、个人 Git 凭据、仓库级流水线，以及 Docker 发布、日志和回滚。 [对照产品蓝图查看实现状态](docs/implementation-status.md)

## 项目结构

| 路径 | 职责 |
| --- | --- |
| `apps/web` | Vite+、React、TypeScript、TanStack Router / Query 和 shadcn/ui |
| `apps/api` | NestJS API、TypeORM 实体和迁移 |
| `Dockerfile` | 构建前端和后端，将前端静态文件放进 API 镜像 |
| `compose.yaml` | 启动数据库、运行迁移和启动应用 |
| `compose.dev.yaml` | 为本机开发额外暴露 PostgreSQL 的本地端口 |
| `compose.ci.yaml` | 启用 Gitea、BuildKit 和构建执行器 |

pnpm workspace 统一管理依赖和锁文件。发布时页面、业务 API 和 Git HTTP 使用同一个地址，开发时由 Vite+ 将 `/api` 和 `/git/` 转发给 NestJS。页面路由可直接打开和刷新。

## 用 Docker 启动

将 `.env.example` 复制为 `.env`，设置 `POSTGRES_PASSWORD` 和由至少 32 个随机字符组成的 `SHIPDECK_SESSION_SECRET`。已有安装时，在原 `.env` 追加会话密钥并保留现有数据库配置。可以用下面的 Node 命令生成一份会话密钥并将输出保存到 `.env`。

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Windows PowerShell 可用 `Copy-Item .env.example .env`，macOS 和 Linux 可用 `cp .env.example .env`。

```sh
docker compose up -d --build --wait
```

打开 [ShipDeck 登录页](http://127.0.0.1:3400/login)，或访问 [健康检查接口](http://127.0.0.1:3400/api/health)。默认监听本机。`SHIPDECK_PORT` 可用于切换宿主机端口。

登录后可从左侧「操作手册」查找账号权限、Git、流水线、主机接入、发布回滚和排障步骤。

Compose 等 PostgreSQL 就绪后运行 `migrate`，迁移成功才启动应用。`migrate` 正常退出是预期行为。已有安装升级到新版本时使用同一命令，Compose 会先执行新增的迁移再启动应用。数据库保存在 `pgdata` 命名卷中。

```sh
docker compose ps -a
docker compose logs migrate
docker compose logs -f app
```

## 创建首位管理员

数据库迁移完成后，由平台部署者运行一次初始化命令。账号名可以指定，这里以 `admin` 为例。密码至少 6 个字符，通过标准输入传入。

PowerShell 7：

```powershell
$firstPassword = Read-Host "首个管理员密码" -MaskInput
$firstPassword | docker compose exec -T app node dist/auth/bootstrap-admin.js admin
Remove-Variable firstPassword
```

macOS 或 Linux 的 Bash：

```bash
read -r -s -p '首个管理员密码 ' first_password
printf '\n'
printf '%s\n' "$first_password" | docker compose exec -T app node dist/auth/bootstrap-admin.js admin
unset first_password
```

用刚设置的账号登录，进入「账号管理」创建其他管理员或开发者。需要从源码运行初始化脚本时，先执行 `pnpm db:migrate`，再把密码通过标准输入传给 `node apps/api/dist/auth/bootstrap-admin.js admin`。使用 HTTPS 反向代理发布时，会话 Cookie 与代理配置见 [认证方案](docs/design/authentication.md)。

## 使用内置 Git 和流水线

启用 `compose.ci.yaml` 后，管理员可以在项目的「仓库」中建仓、添加流水线和设置推送触发。开发者在「Git 凭据」生成令牌，从仓库详情复制克隆地址，在 Git 客户端输入 ShipDeck 账号名和令牌。从项目移除成员后，该成员的原令牌无法继续克隆或推送该项目的仓库。 [安装、凭据与推送触发](docs/design/gitea-ci.md)

## 发布已有镜像

1. 在与 ShipDeck 同台的机器，把供部署使用的 SSH 私钥放到 `.shipdeck/keys/`，或用 `SHIPDECK_DEPLOY_KEYS_DIRECTORY` 指定绝对目录。Compose 只读挂载这个目录，应用进程需有读权限。源码运行可用 `SHIPDECK_DEPLOY_KEY_DIR` 指定密钥目录。
2. 在「资源」登记 Linux Docker 主机，使用部署账号的用户名、SSH 端口、私钥文件名和事先从可信渠道确认的远程主机公钥指纹。部署账号需能直接执行 Docker，主机需提供 `flock`。保存后点击「测试连接」。
3. 在「项目」创建项目和应用，按需要添加成员。在应用的测试或生产环境内绑定主机、容器监听端口、主机入口端口和健康检查路径。回环入口可用 `ssh -L 本地端口:127.0.0.1:远程入口端口 用户@主机` 从本地访问。
4. 输入镜像地址并选择来源。「从镜像仓库拉取」由目标主机执行 Docker 拉取；私有仓库复用部署账号已有的 Docker 登录。「使用主机已有镜像」从目标主机本地镜像读取版本，适用于通过 `docker load` 接入镜像的主机。无法访问镜像仓库的主机还需预先加载入口使用的 `nginx:alpine`。
5. 在发布记录查看镜像 ID、健康检查和日志。回滚会使用成功发布时记录的本地镜像 ID 和运行配置，保留对应镜像即可从历史发布发起回滚。开发者可发布获授权项目的测试目标，生产由管理员操作。

第一版面向提供 HTTP 入口的单容器应用。平台数据库的备份不包含部署密钥或主机上的应用镜像，搬迁时分别保管。 [发布方案](docs/design/platform-foundation.md)

## 删除与列表

管理员可以删除项目、应用和主机，或移除应用的部署目标，开发者没有删除入口。删除均为逻辑删除：数据保留在数据库中，不再出现在列表、详情和发布记录里，名称、标识、主机地址和端口可以重新使用。删除项目或应用时，会一并移除其下尚未移除的部署目标。以下情况会拒绝删除：

- 项目、应用或部署目标有发布处于排队或运行中。
- 主机仍绑定未移除的部署目标。

删除不会连接目标主机，已发布版本的入口和容器会继续运行并占用端口。需要在同一主机端口上重新发布时，先在主机上清理原目标的入口容器、发布容器和网络，名称分别为 `shipdeck-<目标 ID>-proxy`、`shipdeck-release-<发布 ID>` 和 `shipdeck-<目标 ID>-net`，`docker ps --filter label=shipdeck.target` 可以列出 ShipDeck 创建的容器。

账号、项目、主机和发布记录列表每页默认 20 条，接口接受 `page` 和 `pageSize`（上限 100），返回 `{ items, total, page, pageSize }`。下拉选择使用不分页的 `options` 接口。

## 本地开发

使用 `.node-version` 中的 Node 版本和 `package.json` 中的 pnpm 版本。准备好 `.env`，在应用容器已停止或端口空闲时运行以下命令。

```sh
pnpm install --frozen-lockfile
docker compose -f compose.yaml -f compose.dev.yaml up -d --wait db
pnpm db:migrate
```

在两个终端分别运行 `pnpm dev:api` 和 `pnpm dev:web`。前端默认地址是 [http://localhost:5173](http://localhost:5173)，API 使用本机 `3401`，数据库使用本机 `5433`。单独运行 Gitea 时使用其他宿主机端口，避免与源码 API 占用同一个 `3401`。

新增或调整前端页面时，参考 [ShipDeck 界面规范](rules/ui.md) 和 [技能索引](skills/README.md)。

## 迁移到另一台机器

目标机器可以用相同的源码和 Compose 配置重新构建。两台机器的容器架构一致时，也可以导出镜像，在目标机器直接加载。将 `compose.yaml`、妥善保存的 `.env` 和镜像归档复制到目标机器。

```sh
# 源机器
docker image save -o shipdeck-images.tar shipdeck:local postgres:17-alpine

# 目标机器
docker image load -i shipdeck-images.tar
docker compose up -d --no-build --wait
```

镜像与数据库是两份产物。有数据需要搬迁时，先在源机器导出和复制数据库，再在一套全新的目标实例上恢复。以下命令在 PowerShell 7、macOS 和 Linux 中均可使用。

```sh
# 源机器
docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /tmp/shipdeck.dump'
docker compose cp db:/tmp/shipdeck.dump ./shipdeck.dump
docker compose exec -T db rm /tmp/shipdeck.dump

# 将 shipdeck.dump 复制到目标机器，在新数据卷上先启动数据库
docker compose up -d --wait db
docker compose cp ./shipdeck.dump db:/tmp/shipdeck.dump
docker compose exec -T db sh -c 'pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB" /tmp/shipdeck.dump'
docker compose exec -T db rm /tmp/shipdeck.dump
docker compose up -d --no-build --wait
```

恢复后打开 `/api/health` 检查应用与数据库。应用重建会复用原有数据卷。`docker compose down -v` 会删除该 Compose 项目的数据卷。

启用 Git 和流水线时，仓库内容与 Gitea 配置还要通过 `gitea-data` 卷单独迁移。ShipDeck 的项目仓库关联、个人令牌摘要和构建记录随 PostgreSQL 迁移，Gitea 服务端凭据随受保护的 `.env` 配置迁移。 [Gitea 数据与配置](docs/design/gitea-ci.md)
