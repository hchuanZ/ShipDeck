import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import {
  createContext,
  type ComponentProps,
  type FormEvent,
  type ReactElement,
  type ReactNode,
  useContext,
  useState,
} from "react";
import { CancelDialog, ManagementDialog } from "@/components/management-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BIND_ADDRESS, DELIVERY_QUERY, RELEASE_STATUS, type Status } from "./delivery-api";

const STATUS_LABEL: Record<Status, string> = {
  queued: "排队中",
  running: "发布中",
  succeeded: "成功",
  failed: "失败",
};
const FieldErrors = createContext<Record<string, string>>({});

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-4 rounded-panel border border-border bg-card p-5 shadow-panel">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function PageTitle({ title, description }: { title: string; description?: string }) {
  return (
    <header className="space-y-2">
      <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </header>
  );
}

function failureMessage(error: unknown) {
  return error instanceof Error ? error.message : "操作失败，请稍后重试。";
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="break-words text-sm text-status-error" role="alert">
      {failureMessage(error)}
    </p>
  );
}

/** A failed read together with a way to try it again. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-status-error">
      <span className="break-words">{failureMessage(error)}</span>
      <Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>
        重新加载
      </Button>
    </div>
  );
}

export function Loading() {
  return (
    <p role="status" className="text-sm text-muted-foreground">
      正在读取…
    </p>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        aria-hidden="true"
        className={`size-1.5 rounded-full ${status === RELEASE_STATUS.SUCCEEDED ? "bg-status-ready" : status === RELEASE_STATUS.FAILED ? "bg-status-error" : "bg-status-pending"}`}
      />
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function Field({
  id,
  label,
  hint,
  password = false,
  ...props
}: ComponentProps<typeof Input> & {
  id: string;
  label: string;
  hint?: string;
  password?: boolean;
}) {
  const Control = password ? PasswordInput : Input;
  const error = useContext(FieldErrors)[id];
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <Control
        id={id}
        name={props.name ?? id}
        className="h-11"
        aria-invalid={Boolean(error)}
        aria-describedby={
          [hint ? hintId : "", error ? errorId : ""].filter(Boolean).join(" ") || undefined
        }
        {...props}
      />
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs text-status-error">
          {error}
        </p>
      )}
    </div>
  );
}

type Option = { value: string; label: string };

export function SelectField({
  label,
  name,
  items,
  defaultValue,
  value,
  onValueChange,
  placeholder = "暂无可选项",
}: {
  label: string;
  name: string;
  items: Option[];
  defaultValue?: string;
  value?: string | null;
  onValueChange?: (value: string | null) => void;
  placeholder?: string;
}) {
  return (
    <div className="space-y-2">
      <Select
        name={name}
        items={items}
        defaultValue={value === undefined ? (defaultValue ?? items[0]?.value ?? null) : undefined}
        value={value}
        onValueChange={onValueChange}
        disabled={!items.length}
      >
        <SelectLabel className="block text-sm font-medium">{label}</SelectLabel>
        <SelectTrigger className="h-11 w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {items.map(({ value, label: text }) => (
            <SelectItem value={value} key={value}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function useDeliveryAction() {
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");

  async function run(action: () => Promise<void>, message?: string) {
    if (pending) return;
    setPending(true);
    setNotice("");
    setError(null);
    try {
      await action();
      await client.invalidateQueries({ queryKey: DELIVERY_QUERY });
      if (message) setNotice(message);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  return { pending, error, notice, run };
}

export function DeliveryForm({
  children,
  action,
  submit,
  done,
  cancel,
  disabled = false,
  destructive = false,
}: {
  children: ReactNode;
  action: (fields: Record<string, FormDataEntryValue>) => Promise<void>;
  submit: string;
  done?: string;
  cancel?: ReactNode;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const state = useDeliveryAction();
  const [validation, setValidation] = useState<Record<string, string>>({});
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const form = event.currentTarget;
    const invalid = Array.from(form.elements).filter(
      (element): element is HTMLInputElement =>
        element instanceof HTMLInputElement && element.willValidate && !element.validity.valid,
    );
    if (invalid.length) {
      setValidation(
        Object.fromEntries(
          invalid.map((input) => [
            input.id,
            input.validity.valueMissing ? "请填写此项。" : "请检查输入格式和范围。",
          ]),
        ),
      );
      invalid[0].focus();
      return;
    }
    setValidation({});
    const fields = Object.fromEntries(new FormData(form));
    void state.run(() => action(fields), done);
  }

  return (
    <form
      className="space-y-4"
      onSubmit={handleSubmit}
      onInput={(event) => {
        const input = event.target;
        if (input instanceof HTMLInputElement && input.validity.valid && validation[input.id]) {
          setValidation((errors) => ({ ...errors, [input.id]: "" }));
        }
      }}
      noValidate
    >
      <fieldset disabled={state.pending} className="min-w-0 space-y-4">
        <FieldErrors.Provider value={validation}>{children}</FieldErrors.Provider>
      </fieldset>
      <ErrorText error={state.error} />
      {state.notice && (
        <p role="status" className="text-sm text-status-ready">
          {state.notice}
        </p>
      )}
      <div className={cancel ? "flex justify-end gap-2" : undefined}>
        {cancel}
        <Button
          type="submit"
          variant={destructive ? "destructive" : "default"}
          disabled={disabled || state.pending}
          className="min-h-11 rounded-full px-4"
        >
          {state.pending ? "正在处理…" : submit}
        </Button>
      </div>
    </form>
  );
}

export function targetAddress(host: string, port: number, bindAddress: string) {
  return bindAddress === BIND_ADDRESS.LOCAL
    ? `服务器回环 ${BIND_ADDRESS.LOCAL}:${port}`
    : `http://${host}:${port}`;
}

/** The first and last page, the pages next to the current one, and gaps for everything between. */
function pageItems(current: number, pages: number): (number | "gap")[] {
  return Array.from({ length: pages }, (_, index) => index + 1)
    .filter((number) => number === 1 || number === pages || Math.abs(number - current) <= 1)
    .flatMap((number, index, kept) =>
      index > 0 && number - kept[index - 1] > 1 ? ["gap" as const, number] : [number],
    );
}

export function Pager({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.ceil(total / pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">共 {total} 条</p>
      {pages > 1 && (
        <Pagination className="w-auto">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious disabled={page <= 1} onClick={() => onChange(page - 1)} />
            </PaginationItem>
            {pageItems(page, pages).map((item, index) => (
              <PaginationItem key={item === "gap" ? `gap-${index}` : item}>
                {item === "gap" ? (
                  <PaginationEllipsis />
                ) : (
                  <PaginationLink
                    isActive={item === page}
                    aria-label={`第 ${item} 页`}
                    onClick={() => onChange(item)}
                  >
                    {item}
                  </PaginationLink>
                )}
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext disabled={page >= pages} onClick={() => onChange(page + 1)} />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
    </div>
  );
}

/** Asks for confirmation before a destructive action, keeping failures inside the dialog. */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirm,
  action,
}: {
  trigger: ReactElement;
  title: string;
  description: string;
  confirm: string;
  action: () => Promise<void>;
}) {
  return (
    <ManagementDialog trigger={trigger} title={title} description={description}>
      {(close) => (
        <DeliveryForm
          submit={confirm}
          destructive
          cancel={<CancelDialog />}
          action={async () => {
            await action();
            close();
          }}
        >
          {null}
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}

/** The row-level remove action. Only render it for roles that may remove the resource. */
export function RemoveDialog({
  ariaLabel,
  label = "删除",
  title,
  description,
  confirm,
  action,
  disabledReason,
}: {
  ariaLabel: string;
  label?: string;
  title: string;
  description: string;
  confirm: string;
  action: () => Promise<void>;
  disabledReason?: string;
}) {
  const trigger = (
    <Button
      type="button"
      variant="ghost"
      className="min-h-11 text-muted-foreground"
      aria-label={ariaLabel}
      disabled={Boolean(disabledReason)}
      title={disabledReason}
    >
      <Trash2 aria-hidden="true" />
      {label}
    </Button>
  );
  if (disabledReason) return trigger;
  return (
    <ConfirmDialog
      title={title}
      description={description}
      confirm={confirm}
      action={action}
      trigger={trigger}
    />
  );
}
