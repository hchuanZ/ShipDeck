import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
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
import {
  DeliveryForm,
  ErrorText,
  Field,
  Loading,
  PageTitle,
  SelectField,
} from "@/features/delivery/delivery-ui";
import {
  accountsQuery,
  createAccount,
  disableAccount,
  ROLE,
  roleLabel,
  sessionQuery,
  type Account,
  updateAccount,
} from "./auth-api";
import { ACCOUNT_INPUT, AUTH_FIELD } from "./credential-form";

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
            await client.invalidateQueries({ queryKey: accountsQuery.queryKey });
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
    <ManagementDialog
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
      title="停用账号"
      description={`停用 ${account.username} 后，该账号无法登录，现有会话会失效。`}
    >
      {(close) => (
        <DeliveryForm
          submit="确认停用"
          destructive
          cancel={<CancelDialog />}
          action={async () => {
            await disableAccount(account.id);
            await client.invalidateQueries({ queryKey: accountsQuery.queryKey });
            close();
          }}
        >
          {null}
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}

export default function AccountsPage() {
  const accounts = useQuery(accountsQuery);
  const session = useQuery(sessionQuery);
  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle title="账号管理" description="管理平台账号、角色和登录状态。" />
        <AccountDialog />
      </div>
      <ErrorText error={accounts.error} />
      <Table aria-label="平台账号">
        <TableHeader>
          <TableRow>
            <TableHead>账号</TableHead>
            <TableHead>平台角色</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>创建时间</TableHead>
            <TableHead className="text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {accounts.isPending && (
            <TableRow>
              <TableCell colSpan={5}>
                <Loading />
              </TableCell>
            </TableRow>
          )}
          {accounts.isError && (
            <TableRow>
              <TableCell colSpan={5}>
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => void accounts.refetch()}
                >
                  重新加载
                </Button>
              </TableCell>
            </TableRow>
          )}
          {accounts.data?.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="text-muted-foreground">
                暂无账号。
              </TableCell>
            </TableRow>
          )}
          {accounts.data?.map((account) => (
            <TableRow key={account.id}>
              <TableCell className="font-medium">
                {account.username}
                {account.id === session.data?.id && (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">当前账号</span>
                )}
              </TableCell>
              <TableCell>
                <Badge variant="secondary">{roleLabel[account.role]}</Badge>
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
    </div>
  );
}
