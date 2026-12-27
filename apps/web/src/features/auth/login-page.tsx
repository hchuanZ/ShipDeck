import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { type SubmitEvent, useState } from "react";
import loginArtwork from "@/assets/login-infrastructure.webp";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { ROUTE } from "@/routes";
import { AuthRequestError, sessionQuery, signIn } from "./auth-api";
import { ACCOUNT_INPUT, AUTH_FIELD, readCredentials } from "./credential-form";

const LOGIN_ERROR_ID = "login-error";
const LOGIN_FIELD_ERROR_ID = {
  [AUTH_FIELD.USERNAME]: `${AUTH_FIELD.USERNAME}-error`,
  [AUTH_FIELD.PASSWORD]: `${AUTH_FIELD.PASSWORD}-error`,
} as const;
const NO_MISSING_FIELDS = { [AUTH_FIELD.USERNAME]: false, [AUTH_FIELD.PASSWORD]: false };

export function LoginPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [missingFields, setMissingFields] = useState(NO_MISSING_FIELDS);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const credentials = readCredentials(new FormData(form));
    const missing = {
      [AUTH_FIELD.USERNAME]: !credentials.username.trim(),
      [AUTH_FIELD.PASSWORD]: !credentials.password,
    };
    setError("");
    setMissingFields(missing);
    if (missing.username || missing.password) {
      const firstMissing = missing.username ? AUTH_FIELD.USERNAME : AUTH_FIELD.PASSWORD;
      const input = form.elements.namedItem(firstMissing);
      if (input instanceof HTMLInputElement) input.focus();
      return;
    }
    setPending(true);
    try {
      const user = await signIn(credentials);
      form.reset();
      queryClient.setQueryData(sessionQuery.queryKey, user);
      await navigate({ to: ROUTE.STATUS, replace: true });
    } catch (failure) {
      setError(
        failure instanceof AuthRequestError
          ? failure.message
          : "暂时无法连接 ShipDeck，请稍后重试。",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-dvh bg-card md:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] md:gap-2 md:p-3">
      <aside
        aria-label="ShipDeck 交付台"
        className="login-artwork relative hidden min-h-[34rem] flex-col justify-between overflow-hidden rounded-panel bg-neutral-950 p-8 text-white md:flex lg:p-12 xl:p-16"
        style={{
          backgroundImage: `linear-gradient(180deg, rgb(0 0 0 / 0.18), transparent 35%, rgb(0 0 0 / 0.62)), url(${loginArtwork})`,
        }}
      >
        <BrandMark inverse />
        <div className="max-w-lg space-y-4">
          <p className="text-4xl leading-tight font-semibold tracking-tight text-balance lg:text-6xl">
            交付工作台
          </p>
          <p className="text-sm text-neutral-200 lg:text-base">
            一站式管理项目、代码、构建与环境发布。
          </p>
        </div>
      </aside>

      <section className="mx-auto flex w-full max-w-md flex-col justify-center px-6 py-12 sm:px-8 md:py-20">
        <div className="mb-12 md:hidden">
          <BrandMark subtitle />
        </div>
        <header className="mb-8 space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight lg:text-[2.5rem]">登录 ShipDeck</h1>
          <p className="text-sm text-muted-foreground">使用管理员分配的账号进入工作台。</p>
        </header>
        <form
          className="space-y-5"
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
          aria-describedby={error ? LOGIN_ERROR_ID : undefined}
        >
          <div className="space-y-2">
            <label htmlFor={AUTH_FIELD.USERNAME} className="block text-sm font-medium">
              账号
            </label>
            <Input
              id={AUTH_FIELD.USERNAME}
              name={AUTH_FIELD.USERNAME}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={ACCOUNT_INPUT.USERNAME_MAX}
              disabled={pending}
              required
              aria-invalid={missingFields.username}
              aria-describedby={missingFields.username ? LOGIN_FIELD_ERROR_ID.username : undefined}
              onChange={(event) => {
                if (missingFields.username && event.currentTarget.value.trim()) {
                  setMissingFields((fields) => ({ ...fields, [AUTH_FIELD.USERNAME]: false }));
                }
              }}
              className="h-12 bg-background px-3.5"
            />
            {missingFields.username && (
              <p
                id={LOGIN_FIELD_ERROR_ID.username}
                role="alert"
                className="text-sm text-status-error"
              >
                请输入账号。
              </p>
            )}
          </div>
          <div className="space-y-2">
            <label htmlFor={AUTH_FIELD.PASSWORD} className="block text-sm font-medium">
              密码
            </label>
            <PasswordInput
              id={AUTH_FIELD.PASSWORD}
              name={AUTH_FIELD.PASSWORD}
              autoComplete="current-password"
              maxLength={ACCOUNT_INPUT.PASSWORD_MAX}
              disabled={pending}
              required
              aria-invalid={missingFields.password}
              aria-describedby={missingFields.password ? LOGIN_FIELD_ERROR_ID.password : undefined}
              onChange={(event) => {
                if (missingFields.password && event.currentTarget.value) {
                  setMissingFields((fields) => ({ ...fields, [AUTH_FIELD.PASSWORD]: false }));
                }
              }}
              className="h-12 bg-background pl-3.5"
            />
            {missingFields.password && (
              <p
                id={LOGIN_FIELD_ERROR_ID.password}
                role="alert"
                className="text-sm text-status-error"
              >
                请输入密码。
              </p>
            )}
          </div>
          {error && (
            <p id={LOGIN_ERROR_ID} role="alert" className="text-sm text-status-error">
              {error}
            </p>
          )}
          <Button
            type="submit"
            disabled={pending}
            className="h-12 w-full rounded-full motion-reduce:transition-none"
          >
            {pending ? "正在登录…" : "进入工作台"}
            {pending ? (
              <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight aria-hidden="true" />
            )}
          </Button>
        </form>
      </section>
    </main>
  );
}
