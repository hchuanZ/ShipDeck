import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ROLE, sessionQuery, writeApi } from "@/features/auth/auth-api";
import { ROUTE } from "@/routes";
import {
  DELIVERY_API,
  ENVIRONMENT,
  RELEASE_STATUS,
  deliveryQuery,
  environmentLabel,
  imageSourceLabel,
  isPendingRelease,
  PAGE_SIZE,
  usePagedQuery,
  type ProjectDetail,
  type ProjectOption,
  type Release,
  type ReleaseDetail,
} from "./delivery-api";
import {
  DeliveryForm,
  ErrorText,
  LoadError,
  Loading,
  PageTitle,
  Pager,
  Panel,
  SelectField,
  StatusBadge,
  targetAddress,
  useDeliveryAction,
} from "./delivery-ui";

const ALL = "all";
const releasePoll = 1500;
const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "medium" });

function selected(value: FormDataEntryValue | undefined): string {
  return typeof value === "string" ? value : ALL;
}

function optional(value: string): string | undefined {
  return value === ALL ? undefined : value;
}

export function ReleasesPage() {
  const [filters, setFilters] = useState({ projectId: ALL, applicationId: ALL, kind: ALL });
  const projects = useQuery(deliveryQuery<ProjectOption[]>(DELIVERY_API.projectOptions));
  const project = useQuery({
    ...deliveryQuery<ProjectDetail>(DELIVERY_API.project(filters.projectId)),
    enabled: filters.projectId !== ALL,
  });
  const releases = usePagedQuery<Release>(DELIVERY_API.releases, {
    query: {
      projectId: optional(filters.projectId),
      applicationId: optional(filters.applicationId),
      kind: optional(filters.kind),
    },
    polling: {
      every: releasePoll,
      when: ({ items }) => items.some(({ status }) => isPendingRelease(status)),
    },
  });
  return (
    <div className="space-y-6">
      <PageTitle title="发布记录" description="查看部署进度、运行镜像和历史回滚。" />
      <Panel title="按项目、应用和环境筛选">
        <LoadError error={projects.error} onRetry={() => void projects.refetch()} />
        <DeliveryForm
          submit="应用筛选"
          action={async (fields) => {
            const projectId = selected(fields.projectId);
            setFilters({
              projectId,
              applicationId: projectId === filters.projectId ? selected(fields.applicationId) : ALL,
              kind: selected(fields.kind),
            });
            releases.setPage(1);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField
              name="projectId"
              label="项目"
              defaultValue={filters.projectId}
              items={[
                { value: ALL, label: "全部项目" },
                ...(projects.data ?? []).map((item) => ({
                  value: String(item.id),
                  label: item.name,
                })),
              ]}
            />
            <SelectField
              key={filters.projectId}
              name="applicationId"
              label="应用"
              defaultValue={filters.applicationId}
              items={[
                { value: ALL, label: "全部应用" },
                ...(project.data?.applications ?? []).map((item) => ({
                  value: String(item.id),
                  label: item.name,
                })),
              ]}
            />
            <SelectField
              name="kind"
              label="环境"
              defaultValue={filters.kind}
              items={[
                { value: ALL, label: "全部环境" },
                { value: ENVIRONMENT.TEST, label: "测试" },
                { value: ENVIRONMENT.PRODUCTION, label: "生产" },
              ]}
            />
          </div>
        </DeliveryForm>
      </Panel>
      <Panel title="最近发布">
        {releases.isPending && <Loading />}
        <LoadError error={releases.error} onRetry={() => void releases.refetch()} />
        {releases.data?.items.length === 0 && (
          <p className="text-sm text-muted-foreground">没有符合条件的发布。</p>
        )}
        <ul className="divide-y divide-border">
          {releases.data?.items.map((release) => (
            <li key={release.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0 space-y-1">
                <Link
                  to={ROUTE.RELEASE}
                  params={{ releaseId: release.id }}
                  className="block break-all font-medium hover:underline"
                >
                  {release.projectName} / {release.applicationName} ·{" "}
                  {environmentLabel[release.kind]}
                </Link>
                <p className="break-all text-xs text-muted-foreground">
                  {release.image} · {release.actor} · {dateTime.format(new Date(release.createdAt))}
                </p>
              </div>
              <StatusBadge status={release.status} />
            </li>
          ))}
        </ul>
      </Panel>
      {releases.data && (
        <Pager
          page={releases.page}
          pageSize={PAGE_SIZE}
          total={releases.data.total}
          onChange={releases.setPage}
        />
      )}
    </div>
  );
}

export function ReleasePage() {
  const { releaseId } = useParams({ from: "/workspace/releases/$releaseId" });
  const release = useQuery({
    ...deliveryQuery<ReleaseDetail>(DELIVERY_API.release(releaseId)),
    refetchInterval: (result) =>
      result.state.data && isPendingRelease(result.state.data.status) ? releasePoll : false,
  });
  const session = useQuery(sessionQuery);
  const navigate = useNavigate();
  const action = useDeliveryAction();
  const [confirm, setConfirm] = useState(false);
  const [showOutput, setShowOutput] = useState(false);
  const output = useQuery({
    ...deliveryQuery<{ output: string }>(DELIVERY_API.output(releaseId)),
    enabled: showOutput && Boolean(release.data?.current),
  });
  const data = release.data;
  if (!data) {
    return release.isPending ? (
      <Loading />
    ) : (
      <LoadError error={release.error} onRetry={() => void release.refetch()} />
    );
  }
  const canRollback =
    (session.data?.role === ROLE.ADMIN || data.kind === ENVIRONMENT.TEST) &&
    data.status === RELEASE_STATUS.SUCCEEDED &&
    !data.current;
  return (
    <div className="space-y-6">
      <Link to={ROUTE.RELEASES} className="text-sm text-muted-foreground hover:underline">
        返回发布记录
      </Link>
      <PageTitle
        title={`${data.applicationName} · ${environmentLabel[data.kind]}`}
        description={`${data.projectName} / ${data.id}`}
      />
      <Panel title="发布详情">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={data.status} />
          {data.current && <span className="text-sm text-status-ready">当前运行版本</span>}
          {data.rollbackOf && (
            <Link
              className="text-sm underline"
              to={ROUTE.RELEASE}
              params={{ releaseId: data.rollbackOf }}
            >
              回滚来源
            </Link>
          )}
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">镜像</dt>
            <dd className="break-all font-mono">{data.image}</dd>
            <dd className="text-xs text-muted-foreground">{imageSourceLabel[data.imageSource]}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">目标入口</dt>
            <dd className="break-all">
              {data.hostName} ·{" "}
              {targetAddress(data.hostAddress, data.config.hostPort, data.config.bindAddress)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">操作者</dt>
            <dd>
              {data.actor} · {dateTime.format(new Date(data.createdAt))}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">镜像 ID</dt>
            <dd className="break-all font-mono">{data.imageId ?? "—"}</dd>
          </div>
        </dl>
        <ErrorText error={action.error} />
        {canRollback &&
          (confirm ? (
            <div className="space-y-2">
              <p className="text-sm">
                确认将该镜像版本重新部署到 {environmentLabel[data.kind]} 环境？
              </p>
              <div className="flex gap-2">
                <Button
                  className="min-h-11 rounded-full"
                  disabled={action.pending}
                  onClick={() =>
                    void action.run(async () => {
                      const next = await writeApi<{ id: string }>(DELIVERY_API.rollback(data.id));
                      setConfirm(false);
                      await navigate({ to: ROUTE.RELEASE, params: { releaseId: next.id } });
                    })
                  }
                >
                  确认回滚
                </Button>
                <Button
                  variant="outline"
                  className="min-h-11 rounded-full"
                  onClick={() => setConfirm(false)}
                >
                  取消
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="outline"
              className="min-h-11 rounded-full"
              onClick={() => setConfirm(true)}
            >
              回滚到此版本
            </Button>
          ))}
      </Panel>
      <Panel title="部署日志">
        <pre
          className="max-h-[30rem] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-4 font-mono text-xs"
          tabIndex={0}
        >
          {data.logs || "等待执行器处理。"}
        </pre>
      </Panel>
      {data.current && (
        <Panel title="运行实例日志">
          <Button
            variant="outline"
            className="min-h-11 rounded-full"
            disabled={output.isFetching}
            onClick={() => {
              if (showOutput) void output.refetch();
              else setShowOutput(true);
            }}
          >
            {output.isFetching ? "正在读取…" : "读取最近日志"}
          </Button>
          {showOutput && <ErrorText error={output.error} />}
          {output.data && (
            <pre
              className="max-h-[24rem] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-4 font-mono text-xs"
              tabIndex={0}
            >
              {output.data.output || "当前无应用输出。"}
            </pre>
          )}
        </Panel>
      )}
    </div>
  );
}
