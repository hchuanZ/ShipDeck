import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ManagementDialog, managementDate } from "@/components/management-dialog";
import { Button } from "@/components/ui/button";
import { PROJECT_TAB, REPOSITORY_TAB, ROUTE } from "@/routes";
import {
  DELIVERY_API,
  deliveryQuery,
  isPendingRelease,
  type ApplicationDetail,
  type Status,
} from "./delivery-api";
import { LoadError, Loading, Panel, StatusBadge } from "./delivery-ui";
import { RepositoryCommitLink } from "./repository-commit-link";

export const CI_POLL_MS = 4000;
export const CI_ROUTE = {
  pipelines: "pipelines",
  run: "run",
  builds: "builds",
  hook: "hook",
} as const;
export const CI_STATE = { ENABLED: "enabled", PAUSED: "paused" } as const;
export const ciLink = "inline-flex min-h-11 items-center hover:underline";
const PUSH = "push";

export type Pipeline = {
  id: string;
  repoId: number;
  repository: string;
  applicationId: number;
  applicationName: string;
  targetId: string;
  name: string;
  branch: string;
  contextPath: string;
  dockerfilePath: string;
  enabled: boolean;
  targetAvailable: boolean;
};
export type Build = {
  id: string;
  pipelineName: string | null;
  commitSha: string;
  repositoryId: number | null;
  branch: string;
  status: Status;
  trigger: "push" | "manual";
  createdAt: string;
  releaseId: string | null;
  releaseStatus: Status | null;
};

function BuildLogs({ path }: { path: string }) {
  const build = useQuery({
    ...deliveryQuery<Build & { logs: string }>(path),
    refetchInterval: ({ state }) =>
      state.data && isPendingRelease(state.data.status) ? CI_POLL_MS : false,
  });
  return (
    <>
      {build.isPending && <Loading />}
      <LoadError error={build.error} onRetry={() => void build.refetch()} />
      {build.data && (
        <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 font-mono text-xs">
          {build.data.logs || "等待构建执行器写入日志。"}
        </pre>
      )}
    </>
  );
}

export function BuildHistory({
  builds,
  path,
  origin,
  projectId,
}: {
  builds: Build[];
  path: string;
  origin: string;
  projectId: string;
}) {
  if (!builds.length) return <p className="text-sm text-muted-foreground">暂无构建记录。</p>;
  return (
    <ul className="divide-y divide-border">
      {builds.map((build) => (
        <li
          key={build.id}
          className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
        >
          <div className="min-w-0 flex flex-wrap items-center gap-2">
            {build.pipelineName && <span className="font-medium">{build.pipelineName}</span>}
            <RepositoryCommitLink
              projectId={projectId}
              repositoryId={build.repositoryId}
              branch={build.branch}
              sha={build.commitSha}
              label={build.commitSha.slice(0, 12)}
              origin={origin}
              className={ciLink}
            />
            <span className="text-muted-foreground">
              {build.trigger === PUSH ? "代码推送" : "手动触发"} ·{" "}
              {managementDate.format(new Date(build.createdAt))}
            </span>
            <StatusBadge status={build.status} />
          </div>
          <div className="flex items-center gap-3">
            <ManagementDialog
              title="构建日志"
              description={build.commitSha}
              trigger={
                <Button type="button" variant="ghost" className="min-h-11">
                  查看日志
                </Button>
              }
            >
              {() => <BuildLogs path={`${path}/${CI_ROUTE.builds}/${build.id}`} />}
            </ManagementDialog>
            {build.releaseId && (
              <Link
                className={`${ciLink} gap-1.5`}
                to={ROUTE.RELEASE}
                params={{ releaseId: build.releaseId }}
                state={{ shipdeckBackLabel: origin }}
              >
                发布{build.releaseStatus && <StatusBadge status={build.releaseStatus} />}
              </Link>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function PipelinePanel({ application }: { application: ApplicationDetail }) {
  const projectId = String(application.project.id);
  const path = DELIVERY_API.pipeline(application.project.id, application.id);
  const query = useQuery({
    ...deliveryQuery<{ enabled: boolean; builds: Build[]; pipelines: Pipeline[] }>(path),
    refetchInterval: ({ state }) => (state.data?.enabled ? CI_POLL_MS : false),
  });
  const data = query.data;
  if (data && !data.enabled && !data.pipelines.length && !data.builds.length) return null;
  return (
    <Panel title="关联流水线">
      <LoadError error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending && <Loading />}
      {data && (
        <>
          {data.pipelines.length > 0 ? (
            <ul className="divide-y divide-border">
              {data.pipelines.map((pipeline) => (
                <li key={pipeline.id} className="flex flex-wrap items-center gap-x-2 text-sm">
                  <Link
                    className={`${ciLink} font-medium`}
                    to={ROUTE.REPOSITORY}
                    params={{ projectId, repositoryId: String(pipeline.repoId) }}
                    search={{ tab: REPOSITORY_TAB.PIPELINES, pipeline: pipeline.id }}
                    state={{ shipdeckBackLabel: "应用详情" }}
                  >
                    {pipeline.name}
                  </Link>
                  <span className="text-muted-foreground">
                    {pipeline.repository} · {pipeline.branch}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <p className="text-muted-foreground">暂无流水线投递到此应用。</p>
              <Link
                className={ciLink}
                to={ROUTE.PROJECT}
                params={{ projectId }}
                search={{ tab: PROJECT_TAB.REPOSITORIES }}
              >
                查看项目仓库
              </Link>
            </div>
          )}
          {data.builds.length > 0 && (
            <BuildHistory
              builds={data.builds}
              path={path}
              origin="应用详情"
              projectId={projectId}
            />
          )}
        </>
      )}
    </Panel>
  );
}
