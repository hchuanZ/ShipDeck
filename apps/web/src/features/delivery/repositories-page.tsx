import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import {
  Code,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  Play,
  Plus,
  Workflow,
} from "lucide-react";
import { PageBack } from "@/components/layout/page-back";
import { CancelDialog, ManagementDialog } from "@/components/management-dialog";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROLE, sessionQuery, writeApi } from "@/features/auth/auth-api";
import { PROJECT_TAB, REPOSITORY_TAB, repositoryRouteId, ROUTE } from "@/routes";
import { DELIVERY_API, deliveryQuery, ENVIRONMENT } from "./delivery-api";
import {
  DeliveryForm,
  ErrorText,
  Field,
  LoadError,
  Loading,
  PageTitle,
  Panel,
  SelectField,
  useDeliveryAction,
} from "./delivery-ui";
import {
  BuildHistory,
  CI_POLL_MS,
  CI_ROUTE,
  CI_STATE,
  ciLink,
  type Build,
  type Pipeline,
} from "./pipeline-panel";
import { RepositoryCode, RepositoryHistory } from "./repository-browser";
import { CloneRepository } from "./repository-git-setup";
import { MergeRequests } from "./merge-requests";

type RepositoryEntry = { id: number; fullName: string; pipelineCount: number };
type TargetOption = { id: string; applicationName: string; hostName: string };
type Repository = {
  id: number;
  fullName: string;
  repoUrl: string | null;
  gitPath: string | null;
  pipelines: Pipeline[];
  builds: Build[];
  targets: TargetOption[];
  webhookUrl?: string | null;
  webhookSecret?: string;
  canConfigureHook?: boolean;
};
const FIELD = {
  name: "name",
  repository: "repository",
  branch: "branch",
  context: "contextPath",
  dockerfile: "dockerfilePath",
  target: "targetId",
  state: "state",
} as const;
const pipelineStateOptions = [
  { value: CI_STATE.ENABLED, label: "启用" },
  { value: CI_STATE.PAUSED, label: "暂停" },
];

function RegisterRepository({ projectId, create }: { projectId: string; create: boolean }) {
  const navigate = useNavigate();
  const title = create ? "新建仓库" : "关联已有仓库";
  const field = create ? FIELD.name : FIELD.repository;
  return (
    <ManagementDialog
      trigger={
        <Button type="button" variant={create ? "default" : "outline"} className="min-h-11">
          <Plus aria-hidden="true" />
          {title}
        </Button>
      }
      title={title}
      description={
        create
          ? "在内置 Gitea 中创建私有仓库，并关联到当前项目。"
          : "在当前项目下管理已有 Gitea 仓库和它的流水线。"
      }
    >
      {(close) => (
        <DeliveryForm
          submit={title}
          cancel={<CancelDialog />}
          action={async (fields) => {
            const row = await writeApi<{ id: number }>(
              DELIVERY_API.repositories(projectId),
              fields,
            );
            close();
            await navigate({
              to: ROUTE.REPOSITORY,
              params: { projectId, repositoryId: String(row.id) },
              state: { shipdeckBackLabel: "项目仓库" },
            });
          }}
        >
          <Field
            id={`repository-${field}`}
            name={field}
            label={create ? "仓库名称" : "仓库全名"}
            placeholder={create ? "orders-service" : "team/orders-service"}
            required
          />
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}

export function ProjectRepositories({ projectId, admin }: { projectId: string; admin: boolean }) {
  const list = useQuery(
    deliveryQuery<{ enabled: boolean; canCreate: boolean; items: RepositoryEntry[] }>(
      DELIVERY_API.repositories(projectId),
    ),
  );
  if (list.isPending) return <Loading />;
  if (list.isError) return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  const data = list.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">代码仓库</h2>
        {admin && data.enabled && (
          <div className="flex flex-wrap gap-2">
            {data.canCreate && <RegisterRepository projectId={projectId} create />}
            <RegisterRepository projectId={projectId} create={false} />
          </div>
        )}
      </div>
      {!data.enabled && <p className="text-sm text-muted-foreground">此实例尚未启用 Gitea。</p>}
      <Table aria-label="代码仓库">
        <TableHeader>
          <TableRow>
            <TableHead>仓库</TableHead>
            <TableHead className="text-right">流水线</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {!data.items.length && (
            <TableRow>
              <TableCell colSpan={2} className="text-muted-foreground">
                暂无关联仓库。
              </TableCell>
            </TableRow>
          )}
          {data.items.map((repo) => (
            <TableRow key={repo.id}>
              <TableCell>
                <Link
                  className={`${ciLink} font-medium`}
                  to={ROUTE.REPOSITORY}
                  params={{ projectId, repositoryId: String(repo.id) }}
                  state={{ shipdeckBackLabel: "项目仓库" }}
                >
                  {repo.fullName}
                </Link>
              </TableCell>
              <TableCell className="text-right font-mono">{repo.pipelineCount}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function EditPipeline({
  path,
  targets,
  pipeline,
}: {
  path: string;
  targets: TargetOption[];
  pipeline?: Pipeline;
}) {
  const title = pipeline ? "编辑流水线" : "新增流水线";
  return (
    <ManagementDialog
      trigger={
        <Button
          type="button"
          variant={pipeline ? "ghost" : "default"}
          className="min-h-11"
          aria-label={pipeline ? `编辑流水线 ${pipeline.name}` : title}
        >
          {!pipeline && <Plus aria-hidden="true" />}
          {title}
        </Button>
      }
      title={title}
      description="选择触发分支、构建路径和发布目标。构建路径以仓库根目录为基准。"
    >
      {(close) => (
        <DeliveryForm
          submit="保存流水线"
          cancel={<CancelDialog />}
          action={async (fields) => {
            await writeApi(
              pipeline ? `${path}/${pipeline.id}` : path,
              fields,
              pipeline ? "PUT" : "POST",
            );
            close();
          }}
        >
          <Field
            id="pipeline-name"
            name={FIELD.name}
            label="名称"
            defaultValue={pipeline?.name}
            required
          />
          <Field
            id="pipeline-branch"
            name={FIELD.branch}
            label="触发分支"
            defaultValue={pipeline?.branch ?? "test"}
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="pipeline-context"
              name={FIELD.context}
              label="构建目录"
              defaultValue={pipeline?.contextPath ?? "."}
              required
            />
            <Field
              id="pipeline-dockerfile"
              name={FIELD.dockerfile}
              label="Dockerfile 路径"
              defaultValue={pipeline?.dockerfilePath ?? "Dockerfile"}
              required
            />
          </div>
          <SelectField
            name={FIELD.target}
            label="应用测试目标"
            defaultValue={pipeline?.targetAvailable ? pipeline.targetId : undefined}
            items={targets.map((target) => ({
              value: target.id,
              label: `${target.applicationName} · ${target.hostName}`,
            }))}
          />
          {pipeline && (
            <SelectField
              name={FIELD.state}
              label="状态"
              defaultValue={pipeline.enabled ? CI_STATE.ENABLED : CI_STATE.PAUSED}
              items={pipelineStateOptions}
            />
          )}
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}

function RepositoryHook({ repository, path }: { repository: Repository; path: string }) {
  const action = useDeliveryAction();
  if (!repository.webhookUrl || !repository.webhookSecret) return null;
  return (
    <ManagementDialog
      trigger={
        <Button type="button" variant="outline" className="min-h-11">
          推送触发设置
        </Button>
      }
      title="仓库推送触发"
      description="仓库收到推送后，分支匹配且已启用的流水线各自入队。"
    >
      {() => (
        <div className="space-y-3 text-sm">
          <dl className="space-y-2 rounded-lg border border-border p-3">
            <div>
              <dt className="text-muted-foreground">目标 URL</dt>
              <dd className="break-all font-mono text-xs">{repository.webhookUrl}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">签名密钥</dt>
              <dd className="break-all font-mono text-xs">{repository.webhookSecret}</dd>
            </div>
          </dl>
          {repository.canConfigureHook ? (
            <Button
              type="button"
              className="min-h-11"
              disabled={action.pending}
              onClick={() =>
                void action.run(async () => {
                  await writeApi(`${path}/${CI_ROUTE.hook}`);
                }, "推送触发已配置。")
              }
            >
              同步到 Gitea
            </Button>
          ) : (
            <p>在 Gitea 仓库的 Webhooks 设置粘贴以上配置，内容类型选 JSON，事件选推送。</p>
          )}
          <ErrorText error={action.error} />
          {action.notice && <p role="status">{action.notice}</p>}
        </div>
      )}
    </ManagementDialog>
  );
}

export function RepositoryPage() {
  const { projectId, repositoryId } = useParams({ from: repositoryRouteId });
  const { tab = REPOSITORY_TAB.CODE, pipeline } = useSearch({ from: repositoryRouteId });
  const navigate = useNavigate({ from: ROUTE.REPOSITORY });
  const path = DELIVERY_API.repository(projectId, repositoryId);
  const user = useQuery(sessionQuery);
  const admin = user.data?.role === ROLE.ADMIN;
  const query = useQuery({
    ...deliveryQuery<Repository>(path),
    refetchInterval: tab === REPOSITORY_TAB.PIPELINES ? CI_POLL_MS : false,
  });
  const repo = query.data;
  const cloneUrl = repo?.gitPath
    ? new URL(repo.gitPath, window.location.origin).toString()
    : undefined;
  return (
    <div className="space-y-6">
      <PageBack
        label="项目仓库"
        to={ROUTE.PROJECT}
        params={{ projectId }}
        search={{ tab: PROJECT_TAB.REPOSITORIES }}
      />
      {query.isPending && <Loading />}
      <LoadError error={query.error} onRetry={() => void query.refetch()} />
      {repo && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PageTitle title={repo.fullName} />
            {cloneUrl && <CloneRepository url={cloneUrl} />}
          </div>
          <Tabs
            value={tab}
            onValueChange={(next) =>
              void navigate({
                search: (prev) => ({
                  ...prev,
                  tab: next === REPOSITORY_TAB.CODE ? undefined : next,
                }),
              })
            }
          >
            <TabsList
              aria-label="仓库详情"
              variant="line"
              className="w-full justify-start border-b border-border"
            >
              <TabsTrigger value={REPOSITORY_TAB.CODE} className="min-h-9 max-w-fit px-4">
                <Code aria-hidden="true" /> 代码
              </TabsTrigger>
              <TabsTrigger value={REPOSITORY_TAB.COMMITS} className="min-h-9 max-w-fit px-4">
                <GitCommitHorizontal aria-hidden="true" /> 提交记录
              </TabsTrigger>
              <TabsTrigger value={REPOSITORY_TAB.MERGE_REQUESTS} className="min-h-9 max-w-fit px-4">
                <GitPullRequest aria-hidden="true" /> 合并请求
              </TabsTrigger>
              <TabsTrigger value={REPOSITORY_TAB.PIPELINES} className="min-h-9 max-w-fit px-4">
                <Workflow aria-hidden="true" /> 流水线
              </TabsTrigger>
            </TabsList>
            <TabsContent value={REPOSITORY_TAB.CODE} className="space-y-4 pt-3">
              <RepositoryCode path={path} cloneUrl={cloneUrl} />
            </TabsContent>
            <TabsContent value={REPOSITORY_TAB.COMMITS} className="space-y-4 pt-3">
              <RepositoryHistory path={path} />
            </TabsContent>
            <TabsContent value={REPOSITORY_TAB.MERGE_REQUESTS} className="space-y-4 pt-3">
              <MergeRequests path={path} repoUrl={repo.repoUrl} />
            </TabsContent>
            <TabsContent value={REPOSITORY_TAB.PIPELINES} className="space-y-5 pt-3">
              <RepositoryPipelines
                repo={repo}
                path={path}
                projectId={projectId}
                admin={admin}
                selectedId={pipeline}
              />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

function RepositoryPipelines({
  repo,
  path,
  projectId,
  admin,
  selectedId,
}: {
  repo: Repository;
  path: string;
  projectId: string;
  admin: boolean;
  selectedId?: string;
}) {
  const configPath = `${path}/${CI_ROUTE.pipelines}`;
  const action = useDeliveryAction();
  const pipelines = selectedId
    ? repo.pipelines.filter(({ id }) => id === selectedId)
    : repo.pipelines;
  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{selectedId ? "流水线配置" : "仓库流水线"}</h2>
          {selectedId ? (
            <Link
              className={ciLink}
              from={ROUTE.REPOSITORY}
              to="."
              search={(previous) => ({ ...previous, pipeline: undefined })}
              state={(previous) => previous}
              replace
            >
              查看全部流水线
            </Link>
          ) : (
            admin && (
              <div className="flex items-center gap-2">
                <RepositoryHook repository={repo} path={path} />
                {repo.targets.length > 0 && (
                  <EditPipeline path={configPath} targets={repo.targets} />
                )}
              </div>
            )
          )}
        </div>
        <ErrorText error={action.error} />
        {action.notice && (
          <p role="status" className="text-sm">
            {action.notice}
          </p>
        )}
        {admin && !repo.targets.length && (
          <p className="text-sm text-muted-foreground">请先为此项目的应用配置测试部署目标。</p>
        )}
        <Table aria-label="仓库流水线">
          <TableHeader>
            <TableRow>
              <TableHead>流水线</TableHead>
              <TableHead>触发分支</TableHead>
              <TableHead>构建路径</TableHead>
              <TableHead>目标应用</TableHead>
              <TableHead>状态</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!pipelines.length && (
              <TableRow>
                <TableCell colSpan={6} className="text-muted-foreground">
                  {selectedId ? "此仓库中找不到这条流水线。" : "暂无流水线。"}
                </TableCell>
              </TableRow>
            )}
            {pipelines.map((pipeline) => (
              <TableRow key={pipeline.id}>
                <TableCell className="font-medium">{pipeline.name}</TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-1 font-mono text-xs">
                    <GitBranch className="size-3.5" aria-hidden="true" />
                    {pipeline.branch}
                  </span>
                </TableCell>
                <TableCell className="whitespace-normal break-all text-xs">
                  <code className="block">{pipeline.contextPath}</code>
                  <code className="block text-muted-foreground">{pipeline.dockerfilePath}</code>
                </TableCell>
                <TableCell>
                  <Link
                    className={ciLink}
                    to={ROUTE.APPLICATION}
                    params={{ projectId, applicationId: String(pipeline.applicationId) }}
                    search={{ environment: ENVIRONMENT.TEST }}
                    state={{ shipdeckBackLabel: "仓库详情" }}
                  >
                    {pipeline.applicationName}
                  </Link>
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">
                    {!pipeline.targetAvailable ? "目标不可用" : pipeline.enabled ? "启用" : "暂停"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11"
                      aria-label={`运行 ${pipeline.name}`}
                      disabled={action.pending || !pipeline.enabled || !pipeline.targetAvailable}
                      onClick={() =>
                        void action.run(async () => {
                          await writeApi(`${configPath}/${pipeline.id}/${CI_ROUTE.run}`);
                        }, `${pipeline.name}已入队。`)
                      }
                    >
                      <Play aria-hidden="true" />
                      运行
                    </Button>
                    {admin && repo.targets.length > 0 && (
                      <EditPipeline path={configPath} targets={repo.targets} pipeline={pipeline} />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {!selectedId && (
        <Panel title="构建历史">
          <BuildHistory builds={repo.builds} path={path} origin="仓库详情" projectId={projectId} />
        </Panel>
      )}
    </>
  );
}
