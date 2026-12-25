import { useQuery } from "@tanstack/react-query";
import { Database, RefreshCw, Server } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { healthQueryOptions } from "./health";

const statusDots = {
  ready: "bg-status-ready",
  error: "bg-status-error",
  pending: "bg-status-pending",
} as const;

const states = {
  pending: {
    summary: { label: "检查中", tone: "pending" },
    api: { label: "检查中", tone: "pending" },
    database: { label: "等待检查", tone: "pending" },
  },
  ready: {
    summary: { label: "全部正常", tone: "ready" },
    api: { label: "正常", tone: "ready" },
    database: { label: "已连接", tone: "ready" },
  },
  "database-error": {
    summary: { label: "数据库异常", tone: "error" },
    api: { label: "正常", tone: "ready" },
    database: { label: "连接或迁移异常", tone: "error" },
  },
  "api-error": {
    summary: { label: "API 异常", tone: "error" },
    api: { label: "暂不可用", tone: "error" },
    database: { label: "等待 API 响应", tone: "pending" },
  },
} as const;

const timeFormatter = new Intl.DateTimeFormat("zh-CN", { timeStyle: "medium", hour12: false });

function StatusBadge({ label, tone }: { label: string; tone: keyof typeof statusDots }) {
  return (
    <Badge variant="outline" className="h-auto min-h-6 gap-1.5 bg-card px-2.5 transition-none">
      <span className={`size-1.5 rounded-full ${statusDots[tone]}`} aria-hidden="true" />
      {label}
    </Badge>
  );
}

export function StatusPage() {
  const health = useQuery(healthQueryOptions);
  const current = states[health.data ?? (health.isError ? "api-error" : "pending")];
  const checkedAt = health.dataUpdatedAt ? new Date(health.dataUpdatedAt) : undefined;

  return (
    <div className="space-y-6 md:space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">服务状态</h1>
        <Button
          type="button"
          size="lg"
          className="min-h-11 cursor-pointer rounded-full px-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none md:min-h-9"
          disabled={health.isFetching}
          onClick={() => void health.refetch()}
        >
          <RefreshCw
            className={health.isFetching ? "motion-safe:animate-spin" : undefined}
            aria-hidden="true"
          />
          {health.isFetching ? "检查中…" : "重新检查"}
        </Button>
      </header>

      <section
        aria-labelledby="service-heading"
        className="overflow-hidden rounded-panel border border-border bg-card shadow-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-5 sm:px-6">
          <h2 id="service-heading" className="font-semibold">
            服务连接
          </h2>
          <span role="status">
            <StatusBadge {...current.summary} />
          </span>
        </div>
        <dl className="divide-y divide-border px-5 sm:px-6">
          <div className="flex items-center justify-between gap-3 py-5">
            <dt className="flex min-w-0 items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                <Server className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 space-y-0.5">
                <span className="block font-medium">API</span>
                <code className="block text-xs text-muted-foreground">/api/health</code>
              </span>
            </dt>
            <dd className="text-right">
              <StatusBadge {...current.api} />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-5">
            <dt className="flex min-w-0 items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                <Database className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 space-y-0.5">
                <span className="block font-medium">PostgreSQL</span>
                <span className="block text-xs text-muted-foreground">平台数据库</span>
              </span>
            </dt>
            <dd className="text-right">
              <StatusBadge {...current.database} />
            </dd>
          </div>
        </dl>
        {checkedAt && (
          <div className="flex items-center justify-between gap-3 border-t border-border bg-background px-5 py-3 text-xs text-muted-foreground sm:px-6">
            <span>上次检查</span>
            <time dateTime={checkedAt.toISOString()} className="font-mono tabular-nums">
              {timeFormatter.format(checkedAt)}
            </time>
          </div>
        )}
      </section>
    </div>
  );
}
