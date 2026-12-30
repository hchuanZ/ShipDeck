import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { PageBack } from "@/components/layout/page-back";
import { Button } from "@/components/ui/button";
import { ROLE, sessionQuery, writeApi } from "@/features/auth/auth-api";
import { UserAvatar } from "@/features/auth/user-avatar";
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
  releaseSearch,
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
import { RepositoryCommitLink } from "./repository-commit-link";

const ALL = "all";
const releasePoll = 1500;
const releaseListRouteId = "/workspace/releases";
const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "medium" });

function ReleaseActor({ release }: { release: Release }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 align-middle">
      <UserAvatar
        user={{
          id: release.actorId,
          username: release.actor,
          avatarVersion: release.actorAvatarVersion,
        }}
        className="size-5 text-[0.625rem]"
      />
      <span className="truncate">{release.actor}</span>
    </span>
  );
}

function ReleaseFilters({ filters }: { filters: ReturnType<typeof releaseSearch> }) {
  const navigate = useNavigate({ from: ROUTE.RELEASES });
  const [projectId, setProjectId] = useState(String(filters.projectId ?? ALL));
  const [applicationId, setApplicationId] = useState(String(filters.applicationId ?? ALL));
  const projects = useQuery(deliveryQuery<ProjectOption[]>(DELIVERY_API.projectOptions));
  const project = useQuery({
    ...deliveryQuery<ProjectDetail>(DELIVERY_API.project(projectId)),
    enabled: projectId !== ALL,
  });
  return (
    <Panel title="按项目、应用和环境筛选">
      <LoadError error={projects.error} onRetry={() => void projects.refetch()} />
      <LoadError error={project.error} onRetry={() => void project.refetch()} />
      <DeliveryForm
        submit="应用筛选"
        action={async (fields) => {
          await navigate({
            search: releaseSearch({ projectId, applicationId, kind: fields.kind }),
            replace: true,
            resetScroll: false,
          });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField
            name="projectId"
            label="项目"
            value={projectId}
            onValueChange={(value) => {
              setProjectId(value ?? ALL);
              setApplicationId(ALL);
            }}
            items={[
              { value: ALL, label: "全部项目" },
              ...(projects.data ?? []).map((item) => ({
                value: String(item.id),
                label: item.name,
              })),
            ]}
          />
          <SelectField
            name="applicationId"
            label="应用"
            value={applicationId}
            onValueChange={(value) => setApplicationId(value ?? ALL)}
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
            defaultValue={filters.kind ?? ALL}
            items={[
              { value: ALL, label: "全部环境" },
              { value: ENVIRONMENT.TEST, label: "测试" },
              { value: ENVIRONMENT.PRODUCTION, label: "生产" },
            ]}
          />
        </div>
      </DeliveryForm>
    </Panel>
  );
}

export function ReleasesPage() {
  const filters = useSearch({ from: releaseListRouteId });
  const releases = usePagedQuery<Release>(DELIVERY_API.releases, {
    route: ROUTE.RELEASES,
    query: {
      projectId: filters.projectId,
      applicationId: filters.applicationId,
      kind: filters.kind,
    },
    polling: {
      every: releasePoll,
      when: ({ items }) => items.some(({ status }) => isPendingRelease(status)),
    },
  });
  return (
    <div className="space-y-6">
      <PageTitle title="发布记录" description="查看部署进度、运行镜像和历史回滚。" />
      <ReleaseFilters
        key={JSON.stringify([filters.projectId, filters.applicationId, filters.kind])}
        filters={filters}
      />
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
                  state={{ shipdeckBackLabel: "发布记录" }}
                  className="block break-all font-medium hover:underline"
                >
                  {release.projectName} / {release.applicationName} ·{" "}
                  {environmentLabel[release.kind]}
                </Link>
                <p className="break-all text-xs text-muted-foreground">
                  {release.image} · <ReleaseActor release={release} /> ·{" "}
                  {dateTime.format(new Date(release.createdAt))}
                </p>
                {release.commitSha && (
                  <p className="font-mono text-xs text-muted-foreground">
                    {release.pipelineName && `${release.pipelineName} · `}
                    {release.branch} · {release.commitSha.slice(0, 12)}
                  </p>
                )}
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
  const back = <PageBack label="发布记录" to={ROUTE.RELEASES} />;
  if (!data) {
    return (
      <div className="space-y-5">
        {back}
        {release.isPending ? (
          <Loading />
        ) : (
          <LoadError error={release.error} onRetry={() => void release.refetch()} />
        )}
      </div>
    );
  }
  const canRollback =
    (session.data?.role === ROLE.ADMIN || data.kind === ENVIRONMENT.TEST) &&
    data.status === RELEASE_STATUS.SUCCEEDED &&
    !data.current;
  return (
    <div className="space-y-6">
      {back}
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
              state={{ shipdeckBackLabel: "回滚记录" }}
            >
              回滚来源
            </Link>
          )}
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {data.commitSha && (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Git 提交</dt>
              {data.pipelineName && <dd className="mt-1 font-medium">{data.pipelineName}</dd>}
              <dd className="mt-1 break-all">
                <span className="text-muted-foreground">
                  {data.repository} · {data.branch}{" "}
                </span>
                <RepositoryCommitLink
                  projectId={data.projectId}
                  repositoryId={data.repositoryId}
                  branch={data.branch}
                  sha={data.commitSha}
                  label={data.commitSha}
                  origin="发布详情"
                />
              </dd>
            </div>
          )}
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
              <ReleaseActor release={data} /> · {dateTime.format(new Date(data.createdAt))}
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
                      await navigate({
                        to: ROUTE.RELEASE,
                        params: { releaseId: next.id },
                        replace: true,
                        state: (previous) => previous,
                      });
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
