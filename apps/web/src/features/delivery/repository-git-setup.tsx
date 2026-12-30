import { Link } from "@tanstack/react-router";
import { CopyValue } from "@/components/copy-value";
import { ManagementDialog } from "@/components/management-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROUTE } from "@/routes";

const SETUP = { NEW: "new", MIGRATE: "migrate" } as const;
const SHELL_SAFE_BRANCH = /^[a-z0-9_][a-z0-9_./-]*$/i;
const SHIPDECK_REMOTE = "shipdeck";

function GitAuthentication() {
  return (
    <p className="text-sm text-muted-foreground">
      Git 提示认证时，用户名填 ShipDeck 账号，密码填{" "}
      <Link
        to={ROUTE.GIT_CREDENTIALS}
        className="font-medium text-foreground underline underline-offset-4"
      >
        个人 Git 令牌
      </Link>
      。
    </p>
  );
}

function CloneCommand({ url }: { url: string }) {
  return <CopyValue label="克隆命令" value={`git clone ${url}`} />;
}

export function CloneRepository({ url }: { url: string }) {
  return (
    <ManagementDialog
      title="克隆与推送"
      description="复制仓库地址到 Git 客户端，或在终端执行克隆命令。"
      trigger={
        <Button type="button" variant="outline">
          克隆与推送
        </Button>
      }
    >
      {() => (
        <div className="space-y-4">
          <CopyValue label="克隆地址" value={url} />
          <CloneCommand url={url} />
          <GitAuthentication />
        </div>
      )}
    </ManagementDialog>
  );
}

export function EmptyRepositorySetup({ url, branch }: { url: string; branch?: string }) {
  const shellSafe = branch && SHELL_SAFE_BRANCH.test(branch);
  return (
    <section
      aria-labelledby="empty-repository-title"
      className="space-y-5 rounded-panel border border-border bg-card p-5 shadow-panel"
    >
      <div className="space-y-1.5">
        <h2 id="empty-repository-title" className="text-lg font-semibold">
          向空仓库推送代码
        </h2>
        <GitAuthentication />
      </div>
      <CloneCommand url={url} />
      {shellSafe ? (
        <Tabs defaultValue={SETUP.NEW}>
          <TabsList aria-label="首次推送方式">
            <TabsTrigger value={SETUP.NEW} className="min-h-9 px-3">
              初始化本地目录
            </TabsTrigger>
            <TabsTrigger value={SETUP.MIGRATE} className="min-h-9 px-3">
              迁移已有 Git 仓库
            </TabsTrigger>
          </TabsList>
          <TabsContent value={SETUP.NEW} className="space-y-3 pt-2">
            <p className="text-muted-foreground">
              在还未使用 Git 的代码目录中执行，首次提交会推送到 <code>{branch}</code>。
            </p>
            <CopyValue
              label="首次推送命令"
              multiline
              value={[
                `git init -b ${branch}`,
                "git add --all",
                'git commit -m "Initial commit"',
                `git remote add origin ${url}`,
                `git push -u origin ${branch}`,
              ].join("\n")}
            />
          </TabsContent>
          <TabsContent value={SETUP.MIGRATE} className="space-y-3 pt-2">
            <p className="text-muted-foreground">
              在已有 Git 仓库中执行。当前分支和它的提交历史会推送到 <code>{branch}</code>
              ，原有远程配置与其他本地分支保持原样。
            </p>
            <CopyValue
              label="迁移命令"
              multiline
              value={[
                `git remote add ${SHIPDECK_REMOTE} ${url}`,
                `git push ${SHIPDECK_REMOTE} HEAD:refs/heads/${branch}`,
              ].join("\n")}
            />
          </TabsContent>
        </Tabs>
      ) : (
        branch && (
          <p className="text-sm text-muted-foreground">
            默认分支 <code>{branch}</code> 包含需要转义的字符。可用 Git
            客户端选择该分支作为推送目标。
          </p>
        )
      )}
    </section>
  );
}
