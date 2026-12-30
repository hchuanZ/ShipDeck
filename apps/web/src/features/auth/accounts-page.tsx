import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Pencil, Plus } from "lucide-react";
import { CancelDialog, ManagementDialog, managementDate } from "@/components/management-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PAGE_SIZE, usePagedQuery } from "@/features/delivery/delivery-api";
import { PROJECT_TAB, ROUTE } from "@/routes";
import {
  ConfirmDialog,
  DeliveryForm,
  Field,
  LoadError,
  Loading,
  PageTitle,
  Pager,
  SelectField,
} from "@/features/delivery/delivery-ui";
import {
  type Account,
  accountProjectAccessQuery,
  accountsKey,
  AUTH_API,
  createAccount,
  disableAccount,
  ROLE,
  roleLabel,
  sessionQuery,
  updateAccount,
} from "./auth-api";
import { ACCOUNT_INPUT, AUTH_FIELD } from "./credential-form";
import { UserAvatar } from "./user-avatar";

const ROLE_OPTIONS = Object.values(ROLE).map((value) => ({ value, label: roleLabel[value] }));
const DEFAULT_ROLE = ROLE.DEVELOPER;

function AccountDialog({ account, self = false }: { account?: Account; self?: boolean }) {
  const client = useQueryClient();
  const title = account ? "编辑账号" : "新增账号";
  const options = self ? ROLE_OPTIONS.filter(({ value }) => value === ROLE.ADMIN) : ROLE_OPTIONS;
  return (
    <ManagementDialog
      trigger={
        account ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            aria-label={`编辑账号 ${account.username}`}
          >
            <Pencil aria-hidden="true" />
            编辑
          </Button>
        ) : (
          <Button type="button" className="min-h-11 rounded-full px-4">
            <Plus aria-hidden="true" />
            新增账号
          </Button>
        )
      }
      title={title}
      description={
        account
          ? `修改 ${account.username} 的账号名称和平台角色。`
          : "创建供团队成员登录 ShipDeck 的账号。"
      }
    >
      {(close) => (
        <DeliveryForm
          submit={account ? "保存修改" : "创建账号"}
          cancel={<CancelDialog />}
          action={async (fields) => {
            const suppliedUsername = fields[AUTH_FIELD.USERNAME];
            const username = typeof suppliedUsername === "string" ? suppliedUsername : "";
            const role = fields[AUTH_FIELD.ROLE];
            if (role !== ROLE.ADMIN && role !== ROLE.DEVELOPER) throw new Error("请选择角色。");
            if (account) {
              const updated = await updateAccount(account.id, { username, role });
              if (self) client.setQueryData(sessionQuery.queryKey, updated);
            } else {
              const password = fields[AUTH_FIELD.PASSWORD];
              await createAccount({
                username,
                role,
                password: typeof password === "string" ? password : "",
              });
            }
            await client.invalidateQueries({ queryKey: accountsKey });
            close();
          }}
        >
          <Field
            id="account-username"
            name={AUTH_FIELD.USERNAME}
            label="账号"
            required
            minLength={ACCOUNT_INPUT.USERNAME_MIN}
            maxLength={ACCOUNT_INPUT.USERNAME_MAX}
            defaultValue={account?.username}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          {!account && (
            <Field
              id="account-password"
              name={AUTH_FIELD.PASSWORD}
              label="初始密码"
              required
              password
              autoComplete="new-password"
              minLength={ACCOUNT_INPUT.PASSWORD_MIN}
              maxLength={ACCOUNT_INPUT.PASSWORD_MAX}
              hint={`至少 ${ACCOUNT_INPUT.PASSWORD_MIN} 个字符。`}
            />
          )}
          <SelectField
            name={AUTH_FIELD.ROLE}
            label="角色"
            defaultValue={account?.role ?? DEFAULT_ROLE}
            items={options}
          />
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}

function DisableAccountDialog({ account }: { account: Account }) {
  const client = useQueryClient();
  return (
    <ConfirmDialog
      title="停用账号"
      description={`停用 ${account.username} 后，该账号无法登录，现有会话会失效。`}
      confirm="确认停用"
      action={async () => {
        await disableAccount(account.id);
        await client.invalidateQueries({ queryKey: accountsKey });
      }}
      trigger={
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 text-muted-foreground"
          aria-label={`停用账号 ${account.username}`}
        >
          停用
        </Button>
      }
    />
  );
}

function AccountProjects({ account, close }: { account: Account; close: () => void }) {
  const projects = useQuery(accountProjectAccessQuery(account.id));
  if (projects.isPending) return <Loading />;
  if (projects.isError)
    return <LoadError error={projects.error} onRetry={() => void projects.refetch()} />;
  if (projects.data.length === 0)
    return <p className="text-sm text-muted-foreground">暂无已分配项目。</p>;

  return (
    <ul className="max-h-72 divide-y divide-border overflow-auto rounded-lg border border-border">
      {projects.data.map((project) => (
        <li key={project.id}>
          <Link
            className="flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            to={ROUTE.PROJECT}
            params={{ projectId: String(project.id) }}
            search={{ tab: PROJECT_TAB.MEMBERS }}
            state={{ shipdeckBackLabel: "账号管理" }}
            onClick={close}
          >
            <span className="min-w-0 break-words">
              <span className="block font-medium">{project.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{project.slug}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ProjectAccess({ account }: { account: Account }) {
  if (account.role === ROLE.ADMIN) {
    return <span className="text-sm">{account.active ? "全部项目" : "无访问权限"}</span>;
  }
  if (!account.projectCount) {
    return (
      <span className="text-sm text-muted-foreground">
        {account.active ? "未分配" : "无访问权限"}
      </span>
    );
  }
  return (
    <ManagementDialog
      title="项目权限"
      description={
        account.active
          ? `${account.username} 可以查看以下项目并发布到测试环境。`
          : `${account.username} 已停用。以下是保留的项目成员关系。`
      }
      trigger={
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          aria-label={`查看 ${account.username} 的项目权限`}
        >
          {account.active
            ? `${account.projectCount} 个项目`
            : `停用 · ${account.projectCount} 个关联`}
          <ChevronRight aria-hidden="true" />
        </Button>
      }
    >
      {(close) => <AccountProjects account={account} close={close} />}
    </ManagementDialog>
  );
}

export function AccountsPage() {
  const accounts = usePagedQuery<Account>(AUTH_API.users, {
    route: ROUTE.ACCOUNTS,
    scope: accountsKey,
  });
  const session = useQuery(sessionQuery);
  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle title="账号管理" description="管理平台账号、角色和登录状态，查看项目权限。" />
        <AccountDialog />
      </div>
      <Table aria-label="平台账号">
        <TableHeader>
          <TableRow>
            <TableHead>账号</TableHead>
            <TableHead>平台角色</TableHead>
            <TableHead>项目权限</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>创建时间</TableHead>
            <TableHead className="text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {accounts.isPending && (
            <TableRow>
              <TableCell colSpan={6}>
                <Loading />
              </TableCell>
            </TableRow>
          )}
          {accounts.isError && (
            <TableRow>
              <TableCell colSpan={6}>
                <LoadError error={accounts.error} onRetry={() => void accounts.refetch()} />
              </TableCell>
            </TableRow>
          )}
          {accounts.data?.items.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-muted-foreground">
                暂无账号。
              </TableCell>
            </TableRow>
          )}
          {accounts.data?.items.map((account) => (
            <TableRow key={account.id}>
              <TableCell className="font-medium">
                <div className="flex items-center gap-2.5">
                  <UserAvatar user={account} className="size-8 text-xs" />
                  <span>{account.username}</span>
                  {account.id === session.data?.id && (
                    <span className="text-xs font-normal text-muted-foreground">当前账号</span>
                  )}
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="secondary">{roleLabel[account.role]}</Badge>
              </TableCell>
              <TableCell>
                <ProjectAccess account={account} />
              </TableCell>
              <TableCell>
                <Badge variant={account.active ? "secondary" : "outline"}>
                  <span
                    className={`size-1.5 rounded-full ${account.active ? "bg-status-ready" : "bg-status-pending"}`}
                    aria-hidden="true"
                  />
                  {account.active ? "启用" : "已停用"}
                </Badge>
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">
                {managementDate.format(new Date(account.createdAt))}
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-1">
                  <AccountDialog account={account} self={account.id === session.data?.id} />
                  {account.active && session.data && session.data.id !== account.id && (
                    <DisableAccountDialog account={account} />
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {accounts.data && (
        <Pager
          page={accounts.page}
          pageSize={PAGE_SIZE}
          total={accounts.data.total}
          onChange={accounts.setPage}
        />
      )}
    </div>
  );
}
