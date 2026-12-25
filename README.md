# ShipDeck 交付台

一站式 CI/CD 平台。当前工程底座提供登录、账号管理、React 状态页、NestJS API、PostgreSQL 和 TypeORM 迁移。

## 项目结构

| 路径 | 职责 |
| --- | --- |
| `apps/web` | Vite+、React、TypeScript、TanStack Router / Query 和 shadcn/ui |
| `apps/api` | NestJS API、TypeORM 实体和迁移 |
| `Dockerfile` | 构建前端和后端，将前端静态文件放进 API 镜像 |
| `compose.yaml` | 启动数据库、运行迁移和启动应用 |
| `compose.dev.yaml` | 为本机开发额外暴露 PostgreSQL 的本地端口 |

pnpm workspace 统一管理依赖和锁文件。发布时页面和 `/api` 使用同一个地址，开发时由 Vite+ 把 `/api` 转发给 NestJS。容器内由 NestJS 为页面路由提供 SPA 回退，`/status` 可以直接打开和刷新。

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

Compose 等 PostgreSQL 就绪后运行 `migrate`，迁移成功才启动应用。`migrate` 正常退出是预期行为。数据库保存在 `pgdata` 命名卷中。

```sh
docker compose ps -a
docker compose logs migrate
docker compose logs -f app
```

## 创建首位管理员

数据库迁移完成后，由平台部署者运行一次初始化命令。账号名可以指定，这里以 `admin` 为例。密码至少 12 个字符，通过标准输入传入。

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

## 本地开发

使用 `.node-version` 中的 Node 版本和 `package.json` 中的 pnpm 版本。准备好 `.env`，在应用容器已停止或端口空闲时运行以下命令。

```sh
pnpm install --frozen-lockfile
docker compose -f compose.yaml -f compose.dev.yaml up -d --wait db
pnpm db:migrate
```

在两个终端分别运行 `pnpm dev:api` 和 `pnpm dev:web`。前端默认地址是 [http://localhost:5173](http://localhost:5173)，API 使用本机 `3401`，数据库使用本机 `5433`。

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
