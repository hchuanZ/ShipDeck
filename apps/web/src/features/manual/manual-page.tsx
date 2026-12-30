import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  CircleHelp,
  FolderKanban,
  GitBranch,
  History,
  KeyRound,
  Server,
} from "lucide-react";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { ROLE, sessionQuery } from "@/features/auth/auth-api";
import { PageTitle } from "@/features/delivery/delivery-ui";
import { cn } from "@/lib/utils";
import { MANUAL_CHAPTER, ROUTE, type ManualChapter } from "@/routes";

type ManualDestination =
  | typeof ROUTE.ACCOUNTS
  | typeof ROUTE.PROJECTS
  | typeof ROUTE.GIT_CREDENTIALS
  | typeof ROUTE.HOSTS
  | typeof ROUTE.RELEASES
  | typeof ROUTE.STATUS;
type Chapter = {
  id: ManualChapter;
  title: string;
  icon: typeof BookOpen;
  intro: string;
  sections: { title: string; steps: ReactNode[] }[];
  actions?: { label: string; to: ManualDestination; adminOnly?: boolean }[];
};

const chapters: Chapter[] = [
  {
    id: MANUAL_CHAPTER.START,
    title: "快速上手",
    icon: BookOpen,
    intro: "先选你要完成的任务，再按对应章节操作。",
    sections: [
      {
        title: "开发者接入",
        steps: [
          "用管理员分配的账号登录，打开「项目」。项目列表展示你已加入的项目。",
          "要提交代码，先在「Git 凭据」生成令牌，再到项目「仓库」复制克隆地址。",
          "要交付版本，在仓库手动运行流水线，或在已配置的应用测试环境中发布已有镜像。结果统一在「发布记录」查看。",
        ],
      },
      {
        title: "管理员首次配置",
        steps: [
          "在「账号管理」创建开发者账号，再到项目的「成员与权限」分配成员。",
          "在「资源」登记 Docker 主机。回到项目创建应用，为应用的测试环境配置部署目标。",
          "选择交付方式。手上已有镜像就直接从应用发布，有代码仓就从「仓库」配置流水线。",
        ],
      },
    ],
    actions: [{ label: "打开项目", to: ROUTE.PROJECTS }],
  },
  {
    id: MANUAL_CHAPTER.PROJECTS,
    title: "项目与权限",
    icon: FolderKanban,
    intro: "项目管理成员、仓库和应用。部署目标属于某个应用的具体环境。",
    sections: [
      {
        title: "从代码到运行",
        steps: [
          "仓库存放代码和分支。流水线配置在仓库下，决定哪些分支触发、拿什么路径构建、发布给哪个应用的哪个测试目标。",
          "应用是可独立发布的单元，比如 Web 或 API。在应用里为测试和生产选择部署目标，每个目标记录主机、端口和健康检查。",
          "在项目的应用表按行查看代码仓库、流水线和各环境目标。点击仓库名打开对应分支，点击流水线名查看其配置，点击主机名称和端口进入对应环境。",
        ],
      },
      {
        title: "管理员分配权限",
        steps: [
          "在「账号管理」新增账号并选择角色。点击开发者账号的项目数量，可以查看分配了哪些项目。",
          "在「项目」打开目标项目，切到「成员与权限」，选择账号并添加成员。",
          "开发者可以操作已加入项目的仓库和测试环境。平台管理员负责配置部署目标和发起生产发布。",
        ],
      },
      {
        title: "移除成员",
        steps: [
          "在项目的「成员与权限」移除该账号。之后发起的网页和 Git 请求都会重新校验项目权限。",
          "被移除的是该项目权限。开发者的个人 Git 令牌仍可用于他有权访问的其他项目。",
        ],
      },
    ],
    actions: [
      { label: "打开项目", to: ROUTE.PROJECTS },
      { label: "打开账号管理", to: ROUTE.ACCOUNTS, adminOnly: true },
    ],
  },
  {
    id: MANUAL_CHAPTER.GIT,
    title: "Git 仓库与令牌",
    icon: KeyRound,
    intro: "在 ShipDeck 浏览获授权的代码库，使用个人 Git 令牌克隆和推送。",
    sections: [
      {
        title: "切换分支和浏览文件",
        steps: [
          "进入「项目 → 仓库」，打开仓库的「代码」页签。默认显示默认分支的根目录。",
          "点击分支按钮，可搜索并切换分支。点击目录或文件查看内容，使用路径导航返回上一级或根目录。",
          "可以复制浏览器地址分享当前分支和文件。接收者需要有该项目的访问权限。",
        ],
      },
      {
        title: "查看提交记录和 Diff",
        steps: [
          "打开「提交记录」，选择分支后，点击提交说明或 SHA 查看该次提交的文件变更。",
          "Diff 中的「+」是新增行，「-」是删除行。多文件变更可以用「跳到文件」定位，也可以点父提交继续追溯。",
          "大文件、二进制文件或被截断的 Diff，可以克隆后用本地 Git 查看。",
        ],
      },
      {
        title: "创建和合并 MR",
        steps: [
          "推送功能分支后，在仓库的「合并请求」页签点击「新建合并请求」。选择源分支和目标分支，核对文件差异，填写标题后创建。",
          "管理员打开合并请求，检查差异后点击「合并请求」并确认。分支更新时，先刷新差异再确认；仓库的分支保护和审批规则仍然适用。",
          "如果目标分支配置了推送触发的流水线，合并可能引起构建和发布。做流程验收时，给源分支和目标分支都选择不匹配现有流水线的独立分支。",
        ],
      },
      {
        title: "在 Gitea 评审",
        steps: [
          "使用 ShipDeck 的「代码」「提交记录」「合并请求」即可完成日常操作。",
          "需要行内评论或审批时，在 MR 详情点「在 Gitea 评审」。用有仓库权限的 Gitea 账号登录后，点「打开评审」进入对应请求。",
          "如果 Gitea 显示 404，请核对当前 Gitea 账号是否已登录且拥有私有仓库权限。",
        ],
      },
      {
        title: "克隆和推送",
        steps: [
          "管理员在项目的「仓库」中创建私有仓库或关联已有仓库，再为开发者分配项目权限。",
          "在「Git 凭据」点「新增令牌」并保存生成的令牌。令牌全文只显示一次，有效期为 90 天。",
          <>
            从仓库详情的「克隆与推送」复制克隆命令。使用 Git 客户端时可以直接复制仓库地址。Git
            提示认证时，用户名填 ShipDeck 账号名，密码填令牌。
          </>,
          "打开空仓库的「代码」页，选择「初始化本地目录」或「迁移已有 Git 仓库」，复制整段命令。迁移命令会把当前分支和它的提交历史推送到空仓库的默认分支，并保留原有远程。",
          <>
            提交代码后用 <code>git push</code> 推到目标分支。需要停用某把令牌时，在「Git
            凭据」点击「撤销」。
          </>,
        ],
      },
    ],
    actions: [{ label: "打开 Git 凭据", to: ROUTE.GIT_CREDENTIALS }],
  },
  {
    id: MANUAL_CHAPTER.PIPELINES,
    title: "仓库流水线",
    icon: GitBranch,
    intro: "流水线在仓库里集中管理。同一个 monorepo 可以为 Web、API 等应用分别配置流水线。",
    sections: [
      {
        title: "配置自动发布",
        steps: [
          "先为目标应用配置测试部署目标。进入仓库的「流水线」页签，点击「新增流水线」。",
          <>
            填写触发分支、构建目录和 Dockerfile
            路径，再选择应用测试目标。路径以仓库根目录为基准，例如 <code>services/web</code> 和{" "}
            <code>services/web/Dockerfile</code>。
          </>,
          "在「流水线」页签打开「推送触发设置」，点击「同步到 Gitea」。如果界面显示手动配置说明，在 Gitea 仓库按说明添加推送 Webhook。",
          "推送到已配置的分支。分支匹配且已启用的流水线会分别入队，并在构建成功后发布到各自的测试目标。",
        ],
      },
      {
        title: "手动运行和查看结果",
        steps: [
          "在具体流水线行点击「运行」，构建该分支当前提交。",
          "在「构建历史」点击「查看日志」检查构建，通过发布状态链接进入发布详情。在构建历史或发布详情点击提交 SHA，可以直接打开站内 Diff。",
        ],
      },
    ],
    actions: [{ label: "打开项目", to: ROUTE.PROJECTS }],
  },
  {
    id: MANUAL_CHAPTER.HOSTS,
    title: "接入 Docker 主机",
    icon: Server,
    intro: "管理员登记可从 ShipDeck 访问的 Linux Docker 主机，再把主机绑定到应用的测试或生产环境。",
    sections: [
      {
        title: "登记和测试连接",
        steps: [
          "在「资源」新增主机。填写主机地址、SSH 用户和端口，并将部署私钥放入 ShipDeck 的只读密钥目录。表单填写其中的文件名。",
          <>
            通过可信的云终端登录目标主机，用{" "}
            <code>ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub</code> 查看 SSH
            主机公钥指纹，复制输出里的 <code>SHA256:</code> 字段。
          </>,
          "登记后进入主机详情，点击「测试连接」。看到「SSH 正常 · Docker …」后，主机可作为部署目标。",
          "在主机详情的「端口与服务」查看 ShipDeck 已绑定的主机入口、容器端口、关联应用和当前版本。点击应用可直达对应环境。",
          "用「探测端口」查看系统监听和 Docker 映射。在应用首次配置部署目标时，从空闲 TCP 端口中选一个，或指定需要核对的端口。",
        ],
      },
      {
        title: "预览阿里云安全组变更",
        steps: [
          "平台管理员配置 RAM 凭据后，在资源详情关联阿里云 ECS 地域和实例 ID。",
          "打开「批量放行端口」，选择安全组，填写协议、端口范围和来源 IPv4 地址段。核对关联的 ECS、网卡和待新增规则，再确认放行。",
          "同一目标后续发布复用已绑定的主机端口。需要外部连接时，还要选择合适的监听地址并核对主机防火墙。",
        ],
      },
      {
        title: "为应用配置入口",
        steps: [
          "进入「项目 → 应用」，在测试或生产区选择主机，填写主机入口端口、容器监听端口、入口绑定和健康检查路径，再保存部署目标。",
          <>
            主机入口端口用于访问，容器监听端口要和镜像里的服务一致。若入口绑定{" "}
            <code>127.0.0.1</code>，先在该主机的终端访问回环地址验收。
          </>,
        ],
      },
    ],
    actions: [{ label: "打开资源", to: ROUTE.HOSTS, adminOnly: true }],
  },
  {
    id: MANUAL_CHAPTER.RELEASES,
    title: "发布与回滚",
    icon: History,
    intro: "在应用里发起发布，在发布记录里查看入口、日志和可恢复的版本。",
    sections: [
      {
        title: "发布已有镜像",
        steps: [
          "在应用的测试或生产区找到发布表单，填写镜像地址。已导入目标主机的镜像，选「使用主机已有镜像」；需要目标主机拉取时，选「从镜像仓库拉取」。",
          "点击对应环境的发布按钮，进入详情检查健康检查、日志和当前版本。新版本通过健康检查后，入口才会切换。",
        ],
      },
      {
        title: "回滚到可用版本",
        steps: [
          "在「发布记录」筛选应用与环境，打开同一部署目标下一个曾经成功的版本，点击「回滚到此版本」。",
          "等待回滚任务成功，再核对目标入口的实际响应。回滚依赖目标主机保留的历史镜像。",
        ],
      },
    ],
    actions: [{ label: "打开发布记录", to: ROUTE.RELEASES }],
  },
  {
    id: MANUAL_CHAPTER.TROUBLESHOOTING,
    title: "常见问题",
    icon: CircleHelp,
    intro: "先判断问题停在授权、构建、部署，还是入口访问。",
    sections: [
      {
        title: "Git 连不上或提示仓库不存在",
        steps: [
          "确认使用仓库页提供的 ShipDeck 克隆地址。检查用户名、令牌是否过期或已撤销。",
          "令牌有效但提示仓库不存在时，请管理员检查账号是否仍是项目成员。",
        ],
      },
      {
        title: "代码已推送，流水线没运行",
        steps: [
          "检查推送分支是否匹配、流水线是否启用、仓库 Webhook 是否已同步。",
          "如果构建历史有记录，先看构建日志。构建成功后，再到对应发布记录确认部署和健康检查结果。",
        ],
      },
      {
        title: "发布成功，浏览器却打不开",
        steps: [
          <>
            先核对发布详情的入口绑定。<code>127.0.0.1</code>{" "}
            是目标主机的回环地址，可以先在目标主机终端请求该入口确认服务是否在线。
          </>,
          "公网访问需要对外监听或配置反向代理，也需要网络规则放行相应端口。",
        ],
      },
    ],
    actions: [
      { label: "打开发布记录", to: ROUTE.RELEASES },
      { label: "查看服务状态", to: ROUTE.STATUS },
    ],
  },
];

export function ManualPage() {
  const { chapter: chapterId } = useSearch({ from: "/workspace/manual" });
  const chapter = chapters.find(({ id }) => id === chapterId) ?? chapters[0];
  const admin = useQuery(sessionQuery).data?.role === ROLE.ADMIN;
  const actions = chapter.actions?.filter(({ adminOnly }) => !adminOnly || admin) ?? [];

  return (
    <div className="space-y-6">
      <PageTitle title="操作手册" description="按任务查找 ShipDeck 的配置步骤和排障方法。" />
      <div className="grid items-start gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav
          aria-label="手册章节"
          className="rounded-panel border border-border bg-card p-2 shadow-panel lg:sticky lg:top-8"
        >
          <h2 className="px-3 pt-2 pb-1 text-sm font-semibold text-muted-foreground">章节目录</h2>
          <ul className="space-y-1">
            {chapters.map(({ id, title, icon: Icon }) => (
              <li key={id}>
                <Link
                  to={ROUTE.MANUAL}
                  search={{ chapter: id === MANUAL_CHAPTER.START ? undefined : id }}
                  activeOptions={{ exact: true, explicitUndefined: true }}
                  aria-current={chapter.id === id ? "page" : undefined}
                  className={buttonVariants({
                    variant: chapter.id === id ? "secondary" : "ghost",
                    className: cn(
                      "min-h-10 w-full justify-start gap-2.5 px-3",
                      chapter.id === id ? "font-semibold text-foreground" : "text-muted-foreground",
                    ),
                  })}
                >
                  <Icon aria-hidden="true" />
                  <span>{title}</span>
                  {chapter.id === id && (
                    <ChevronRight className="ml-auto size-3.5" aria-hidden="true" />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <article
          aria-labelledby="manual-chapter-title"
          className="min-w-0 rounded-panel border border-border bg-card shadow-panel"
        >
          <header className="space-y-2 border-b border-border px-6 py-5">
            <h2 id="manual-chapter-title" className="text-2xl font-semibold tracking-tight">
              {chapter.title}
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">{chapter.intro}</p>
          </header>
          <div className="space-y-6 px-6 py-5">
            {chapter.sections.map(({ title, steps }) => (
              <section key={title} className="space-y-2">
                <h3 className="text-base font-semibold">{title}</h3>
                <ol className="list-decimal space-y-2 pl-5 text-sm leading-6 marker:font-medium marker:text-muted-foreground [&_code]:break-all [&_code]:rounded-sm [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.83rem]">
                  {steps.map((step, index) => (
                    <li key={index} className="pl-1">
                      {step}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
            {actions.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                {actions.map(({ label, to }) => (
                  <Link
                    key={to}
                    to={to}
                    className={buttonVariants({ variant: "outline", className: "min-h-9 gap-2" })}
                  >
                    {label}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
