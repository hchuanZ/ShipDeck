import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { CopyValue } from "@/components/copy-value";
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
  ConfirmDialog,
  DeliveryForm,
  Field,
  LoadError,
  Loading,
  PageTitle,
} from "@/features/delivery/delivery-ui";
import { readApi, sessionQuery, writeApi } from "./auth-api";

const GIT_TOKENS = "/api/auth/git-tokens";
const TOKEN_NAME = "name";
type Credential = {
  id: string;
  name: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
};
type CreatedCredential = Credential & { token: string };
const gitCredentialsQuery = queryOptions({
  queryKey: ["auth", "git-tokens"],
  queryFn: ({ signal }) => readApi<{ enabled: boolean; items: Credential[] }>(GIT_TOKENS, signal),
  retry: false,
});

function GenerateCredential({ close, username }: { close: () => void; username: string }) {
  const client = useQueryClient();
  const [created, setCreated] = useState<CreatedCredential | null>(null);
  if (created) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Git 提示输入密码时粘贴此令牌。关闭窗口后，令牌全文将无法再次查看。
        </p>
        <div className="text-sm">
          用户名 <code className="ml-1 font-medium">{username}</code>
        </div>
        <CopyValue label="Git 令牌" value={created.token} />
        <p className="text-sm text-muted-foreground">
          到期时间 {managementDate.format(new Date(created.expiresAt))}
        </p>
        <div className="flex justify-end">
          <Button type="button" className="min-h-11" onClick={close}>
            完成
          </Button>
        </div>
      </div>
    );
  }
  return (
    <DeliveryForm
      submit="生成令牌"
      cancel={<CancelDialog />}
      action={async (fields) => {
        const credential = await writeApi<CreatedCredential>(GIT_TOKENS, fields);
        setCreated(credential);
        await client.invalidateQueries({ queryKey: gitCredentialsQuery.queryKey });
      }}
    >
      <Field
        id="git-token-name"
        name={TOKEN_NAME}
        label="令牌名称"
        placeholder="例如 开发电脑"
        required
        maxLength={80}
      />
    </DeliveryForm>
  );
}

function RevokeCredential({ token }: { token: Credential }) {
  const client = useQueryClient();
  return (
    <ConfirmDialog
      title="撤销 Git 令牌"
      description={`撤销「${token.name}」后，使用此令牌发起的 Git 请求会被拒绝。`}
      confirm="撤销令牌"
      trigger={
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          aria-label={`撤销 ${token.name}`}
        >
          撤销
        </Button>
      }
      action={async () => {
        await writeApi(`${GIT_TOKENS}/${token.id}`, undefined, "DELETE");
        await client.invalidateQueries({ queryKey: gitCredentialsQuery.queryKey });
      }}
    />
  );
}

export function GitCredentialsPage() {
  const list = useQuery(gitCredentialsQuery);
  const user = useQuery(sessionQuery);
  const username = user.data?.username;
  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle
          title="Git 凭据"
          description="使用个人令牌通过 Git 克隆和推送你有权访问的仓库。"
        />
        {list.data?.enabled && username && (
          <ManagementDialog
            title="生成 Git 令牌"
            description="给令牌起一个便于识别的名称。"
            trigger={
              <Button type="button" className="min-h-11 rounded-full px-4">
                <KeyRound aria-hidden="true" />
                新增令牌
              </Button>
            }
          >
            {(close) => <GenerateCredential close={close} username={username} />}
          </ManagementDialog>
        )}
      </div>
      {list.isPending && <Loading />}
      <LoadError error={list.error} onRetry={() => void list.refetch()} />
      {list.data && (
        <>
          {!list.data.enabled && (
            <p className="text-sm text-muted-foreground">此实例尚未启用 Git 令牌访问。</p>
          )}
          <Table aria-label="个人 Git 令牌">
            <TableHeader>
              <TableRow>
                <TableHead>名称</TableHead>
                <TableHead>状态</TableHead>
                <TableHead>到期</TableHead>
                <TableHead>最近使用</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!list.data.items.length && (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground">
                    暂无 Git 令牌。
                  </TableCell>
                </TableRow>
              )}
              {list.data.items.map((item) => {
                const expires = new Date(item.expiresAt);
                const expired = expires.getTime() <= Date.now();
                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.name}</TableCell>
                    <TableCell>
                      <Badge variant={expired ? "outline" : "secondary"}>
                        {expired ? "已过期" : "有效"}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {managementDate.format(expires)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {item.lastUsedAt
                        ? managementDate.format(new Date(item.lastUsedAt))
                        : "尚未使用"}
                    </TableCell>
                    <TableCell className="text-right">
                      <RevokeCredential token={item} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </>
      )}
    </div>
  );
}
