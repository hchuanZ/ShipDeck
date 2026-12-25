import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { type SubmitEvent, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  accountsQuery,
  AuthRequestError,
  createAccount,
  ROLE,
  type Role,
  roleLabel,
} from "./auth-api";
import { ACCOUNT_INPUT, AUTH_FIELD, readCredentials } from "./credential-form";

const ACCOUNT_ROLES = [ROLE.DEVELOPER, ROLE.ADMIN].map((value) => ({
  value,
  label: roleLabel[value],
}));
const DEFAULT_ROLE = ROLE.DEVELOPER;
const ACCOUNT_FIELD_MESSAGE_ID = {
  [AUTH_FIELD.USERNAME]: `${AUTH_FIELD.USERNAME}-error`,
  [AUTH_FIELD.PASSWORD]: `${AUTH_FIELD.PASSWORD}-message`,
} as const;
const PASSWORD_HINT = `至少 ${ACCOUNT_INPUT.PASSWORD_MIN} 个字符。`;
type CredentialField = keyof typeof ACCOUNT_FIELD_MESSAGE_ID;

function validateUsername(username: string): string {
  const length = username.trim().length;
  if (!length) return "请输入账号。";
  if (length < ACCOUNT_INPUT.USERNAME_MIN) return `账号至少 ${ACCOUNT_INPUT.USERNAME_MIN} 个字符。`;
  return "";
}

function validatePassword(password: string): string {
  if (!password) return "请输入初始密码。";
  if (password.length < ACCOUNT_INPUT.PASSWORD_MIN) return `初始密码${PASSWORD_HINT}`;
  return "";
}

export default function AccountsPage() {
  const client = useQueryClient();
  const accounts = useQuery(accountsQuery);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const [role, setRole] = useState<Role>(DEFAULT_ROLE);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<CredentialField, string>>>({});

  async function handleCreate(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const credentials = readCredentials(new FormData(form));
    const errors = {
      [AUTH_FIELD.USERNAME]: validateUsername(credentials.username),
      [AUTH_FIELD.PASSWORD]: validatePassword(credentials.password),
    };
    setFieldErrors(errors);
    setFailure("");
    setNotice("");
    if (errors.username || errors.password) {
      const field = errors.username ? AUTH_FIELD.USERNAME : AUTH_FIELD.PASSWORD;
      const input = form.elements.namedItem(field);
      if (input instanceof HTMLInputElement) input.focus();
      return;
    }
    setPending(true);
    try {
      const account = await createAccount({ ...credentials, role });
      form.reset();
      setRole(DEFAULT_ROLE);
      setNotice(`已创建账号 ${account.username}。`);
      await client.invalidateQueries({ queryKey: accountsQuery.queryKey });
    } catch (error) {
      setFailure(
        error instanceof AuthRequestError ? error.message : "暂时无法创建账号，请稍后重试。",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6 md:space-y-8">
      <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">账号管理</h1>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="accounts-heading"
          className="rounded-panel border border-border bg-card shadow-panel"
        >
          <h2 id="accounts-heading" className="border-b border-border px-5 py-5 font-semibold">
            平台账号
          </h2>
          {accounts.isPending && (
            <p role="status" className="p-5 text-sm text-muted-foreground">
              正在读取账号…
            </p>
          )}
          {accounts.isError && (
            <div className="space-y-3 p-5">
              <p role="alert" className="text-sm text-status-error">
                账号列表加载失败。
              </p>
              <Button variant="outline" onClick={() => void accounts.refetch()}>
                重新加载
              </Button>
            </div>
          )}
          {accounts.data && (
            <ul className="divide-y divide-border px-5">
              {accounts.data.map((account) => (
                <li key={account.id} className="flex items-center justify-between gap-3 py-4">
                  <span className="min-w-0 wrap-anywhere font-medium">{account.username}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="secondary">{roleLabel[account.role]}</Badge>
                    {!account.active && <Badge variant="outline">已停用</Badge>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="create-account-heading"
          className="rounded-panel border border-border bg-card p-5 shadow-panel"
        >
          <h2 id="create-account-heading" className="mb-5 font-semibold">
            创建账号
          </h2>
          <form className="space-y-4" noValidate onSubmit={(event) => void handleCreate(event)}>
            <div className="space-y-2">
              <label htmlFor={AUTH_FIELD.USERNAME} className="block text-sm font-medium">
                账号
              </label>
              <Input
                id={AUTH_FIELD.USERNAME}
                name={AUTH_FIELD.USERNAME}
                minLength={ACCOUNT_INPUT.USERNAME_MIN}
                maxLength={ACCOUNT_INPUT.USERNAME_MAX}
                required
                autoComplete="off"
                className="h-11"
                disabled={pending}
                aria-invalid={Boolean(fieldErrors.username)}
                aria-describedby={
                  fieldErrors.username ? ACCOUNT_FIELD_MESSAGE_ID.username : undefined
                }
                onChange={(event) => {
                  if (!fieldErrors.username) return;
                  const message = validateUsername(event.currentTarget.value);
                  setFieldErrors((errors) => ({ ...errors, [AUTH_FIELD.USERNAME]: message }));
                }}
              />
              {fieldErrors.username && (
                <p
                  id={ACCOUNT_FIELD_MESSAGE_ID.username}
                  role="alert"
                  className="text-sm text-status-error"
                >
                  {fieldErrors.username}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <label htmlFor={AUTH_FIELD.PASSWORD} className="block text-sm font-medium">
                初始密码
              </label>
              <PasswordInput
                id={AUTH_FIELD.PASSWORD}
                name={AUTH_FIELD.PASSWORD}
                minLength={ACCOUNT_INPUT.PASSWORD_MIN}
                maxLength={ACCOUNT_INPUT.PASSWORD_MAX}
                required
                autoComplete="new-password"
                className="h-11"
                disabled={pending}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={ACCOUNT_FIELD_MESSAGE_ID.password}
                onChange={(event) => {
                  if (!fieldErrors.password) return;
                  const message = validatePassword(event.currentTarget.value);
                  setFieldErrors((errors) => ({ ...errors, [AUTH_FIELD.PASSWORD]: message }));
                }}
              />
              <p
                id={ACCOUNT_FIELD_MESSAGE_ID.password}
                role={fieldErrors.password ? "alert" : undefined}
                className={
                  fieldErrors.password
                    ? "text-sm text-status-error"
                    : "text-xs text-muted-foreground"
                }
              >
                {fieldErrors.password || PASSWORD_HINT}
              </p>
            </div>
            <div className="space-y-2">
              <Select<Role>
                name={AUTH_FIELD.ROLE}
                items={ACCOUNT_ROLES}
                value={role}
                disabled={pending}
                onValueChange={(value) => {
                  if (value !== null) setRole(value);
                }}
              >
                <SelectLabel className="block text-sm font-medium">角色</SelectLabel>
                <SelectTrigger className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_ROLES.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {failure && (
              <p role="alert" className="text-sm text-status-error">
                {failure}
              </p>
            )}
            {notice && (
              <p role="status" className="text-sm text-status-ready">
                {notice}
              </p>
            )}
            <Button type="submit" disabled={pending} className="min-h-11 rounded-full px-4">
              <UserPlus aria-hidden="true" />
              {pending ? "正在创建…" : "创建账号"}
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}
