import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { ChevronRight, Pencil, Plus } from "lucide-react";
import { Fragment, useState } from "react";
import { PageBack, usePageOrigin } from "@/components/layout/page-back";
import { CancelDialog, ManagementDialog, managementDate } from "@/components/management-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  accountOptionsQuery,
  accountsKey,
  ROLE,
  sessionQuery,
  writeApi,
} from "@/features/auth/auth-api";
import { UserAvatar } from "@/features/auth/user-avatar";
import { applicationRouteId, PROJECT_TAB, REPOSITORY_TAB, ROUTE } from "@/routes";
import { PipelinePanel } from "./pipeline-panel";
import { ProjectRepositories } from "./repositories-page";
import {
  BIND_ADDRESS,
  DELIVERY_API,
  ENVIRONMENT,
  IMAGE_SOURCE,
  imageSourceLabel,
  deliveryQuery,
  environmentLabel,
  isPendingRelease,
  PAGE_SIZE,
  usePagedQuery,
  type ApplicationDetail,
  type Environment,
  type HostOption,
  type HostPortInventory,
  type Project,
  type ProjectDetail,
  type ProjectListEntry,
  type Target,
} from "./delivery-api";
import {
  DeliveryForm,
  ErrorText,
  Field,
  LoadError,
  Loading,
  PageTitle,
  Pager,
  Panel,
  RemoveDialog,
  SelectField,
  StatusBadge,
  targetAddress,
  useDeliveryAction,
} from "./delivery-ui";

const linkClass = "font-medium underline-offset-4 hover:underline";
const projectRouteId = "/workspace/projects/$projectId";
const projectListOrigin = { shipdeckBackLabel: "项目列表" };
const projectAppsOrigin = { shipdeckBackLabel: "项目应用" };
const applicationOrigin = { shipdeckBackLabel: "应用详情" };

export function ProjectsPage() {
  const client = useQueryClient();
  const projects = usePagedQuery<ProjectListEntry>(DELIVERY_API.projects, {
    route: ROUTE.PROJECTS,
  });
  const session = useQuery(sessionQuery);
  const admin = session.data?.role === ROLE.ADMIN;
  const columnCount = admin ? 6 : 5;
  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle title="项目管理" description="查看项目应用、部署概况和成员权限。" />
        {admin && <ProjectDialog />}
      </div>
      <Table aria-label="项目列表">
        <TableHeader>
          <TableRow>
            <TableHead>项目</TableHead>
            <TableHead>标识</TableHead>
            <TableHead className="text-right">应用</TableHead>
            <TableHead className="text-right">成员</TableHead>
            <TableHead>创建时间</TableHead>
            {admin && <TableHead className="text-right">操作</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {projects.isPending && (
            <TableRow>
              <TableCell colSpan={columnCount}>
                <Loading />
              </TableCell>
            </TableRow>
          )}
          {projects.isError && (
            <TableRow>
              <TableCell colSpan={columnCount}>
                <LoadError error={projects.error} onRetry={() => void projects.refetch()} />
              </TableCell>
            </TableRow>
          )}
          {projects.data?.items.length === 0 && (
            <TableRow>
              <TableCell colSpan={columnCount} className="text-muted-foreground">
                暂无可访问的项目。
              </TableCell>
            </TableRow>
          )}
          {projects.data?.items.map((project) => (
            <TableRow key={project.id}>
              <TableCell>
                <Link
                  className={linkClass}
                  to={ROUTE.PROJECT}
                  params={{ projectId: String(project.id) }}
                  state={projectListOrigin}
                >
                  {project.name}
                </Link>
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">
                {project.slug}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {project.applicationCount}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {project.memberCount}
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">
                {managementDate.format(new Date(project.createdAt))}
              </TableCell>
              {admin && (
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <ProjectDialog project={project} />
                    <RemoveDialog
                      ariaLabel={`删除项目 ${project.name}`}
                      title="删除项目"
                      description={`删除 ${project.name} 后，项目下的应用和部署目标一并移除，发布记录不再显示。主机上正在运行的容器不受影响。`}
                      confirm="删除项目"
                      action={async () => {
                        await writeApi(DELIVERY_API.project(project.id), undefined, "DELETE");
                        await client.invalidateQueries({ queryKey: accountsKey });
                      }}
                    />
                  </div>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {projects.data && (
        <Pager
          page={projects.page}
          pageSize={PAGE_SIZE}
          total={projects.data.total}
          onChange={projects.setPage}
        />
      )}
    </div>
  );
}

function ProjectDialog({ project }: { project?: Project }) {
  const client = useQueryClient();
  return (
    <ManagementDialog
      trigger={
        project ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            aria-label={`编辑项目 ${project.name}`}
          >
            <Pencil aria-hidden="true" />
            编辑
          </Button>
        ) : (
          <Button type="button" className="min-h-11 rounded-full px-4">
            <Plus aria-hidden="true" />
            新增项目
          </Button>
        )
      }
      title={project ? "编辑项目" : "新增项目"}
      description={project ? "修改项目名称和标识。" : "创建项目后自动建立测试和生产环境。"}
    >
      {(close) => (
        <DeliveryForm
          submit={project ? "保存修改" : "创建项目"}
          cancel={<CancelDialog />}
          action={async (fields) => {
            if (project) {
              await writeApi(DELIVERY_API.project(project.id), fields, "PATCH");
              await client.invalidateQueries({ queryKey: accountsKey });
            } else {
              await writeApi(DELIVERY_API.projects, fields);
            }
            close();
          }}
        >
          <Field
            id="project-name"
            name="name"
            label="项目名称"
            required
            maxLength={120}
            defaultValue={project?.name}
          />
          <Field
            id="project-slug"
            name="slug"
            label="项目标识"
            required
            maxLength={80}
            placeholder="orders"
            defaultValue={project?.slug}
            hint="使用小写字母、数字和连字符。"
          />
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}

function Membership({ project, admin }: { project: ProjectDetail; admin: boolean }) {
  const client = useQueryClient();
  const accounts = useQuery({ ...accountOptionsQuery, enabled: admin });
  const action = useDeliveryAction();
  const candidates =
    accounts.data?.filter(
      (account) => !project.members.some((member) => member.id === account.id),
    ) ?? [];
  return (
    <Panel title="项目成员">
      {admin && (
        <p className="text-sm text-muted-foreground">
          开发者加入后可以查看项目并发布到测试环境。管理员通过平台角色访问全部项目。
        </p>
      )}
      <ErrorText error={action.error ?? accounts.error} />
      {project.members.length === 0 && <p className="text-sm text-muted-foreground">暂无成员。</p>}
      <ul className="divide-y divide-border">
        {project.members.map((member) => (
          <li key={member.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar user={member} className="size-8 text-xs" />
              <span className="truncate">
                {member.username}
                {!member.active && "（已停用）"}
              </span>
            </div>
            {admin && (
              <Button
                variant="ghost"
                type="button"
                disabled={action.pending}
                aria-label={`移除 ${member.username}`}
                onClick={() =>
                  void action.run(async () => {
                    await writeApi(DELIVERY_API.members(project.id), {
                      userId: member.id,
                      remove: true,
                    });
                    await client.invalidateQueries({ queryKey: accountsKey });
                  })
                }
              >
                移除
              </Button>
            )}
          </li>
        ))}
      </ul>
      {admin && candidates.length > 0 && (
        <DeliveryForm
          submit="添加成员"
          action={async (fields) => {
            await writeApi(DELIVERY_API.members(project.id), fields);
            await client.invalidateQueries({ queryKey: accountsKey });
          }}
        >
          <SelectField
            name="userId"
            label="选择账号"
            items={candidates.map((account) => ({
              value: String(account.id),
              label: account.username,
            }))}
          />
        </DeliveryForm>
      )}
    </Panel>
  );
}

function RemoveApplication({
  projectId,
  applicationId,
  name,
  onRemoved,
}: {
  projectId: string;
  applicationId: number;
  name: string;
  onRemoved?: () => Promise<void>;
}) {
  return (
    <RemoveDialog
      ariaLabel={`删除应用 ${name}`}
      title="删除应用"
      description={`删除 ${name} 后，它的部署目标一并移除，发布记录不再显示。主机上正在运行的容器不受影响。`}
      confirm="删除应用"
      action={async () => {
        await writeApi(DELIVERY_API.application(projectId, applicationId), undefined, "DELETE");
        await onRemoved?.();
      }}
    />
  );
}

function NewApplicationDialog({ project }: { project: Project }) {
  return (
    <ManagementDialog
      trigger={
        <Button type="button" className="min-h-11 rounded-full px-4">
          <Plus aria-hidden="true" />
          新增应用
        </Button>
      }
      title="新增应用"
      description={`在 ${project.name} 中创建一个独立发布的应用。`}
    >
      {(close) => (
        <DeliveryForm
          submit="创建应用"
          cancel={<CancelDialog />}
          action={async (fields) => {
            await writeApi(DELIVERY_API.applications(project.id), fields);
            close();
          }}
        >
          <Field id="application-name" name="name" label="应用名称" required maxLength={120} />
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}

function ProjectApplications({ project, admin }: { project: ProjectDetail; admin: boolean }) {
  const projectId = String(project.id);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">应用列表</h2>
          <p className="text-sm text-muted-foreground">
            点击仓库、流水线或部署目标，查看对应配置。
          </p>
        </div>
        {admin && <NewApplicationDialog project={project} />}
      </div>
      <Table aria-label="应用列表" className="min-w-0 table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-[18%]">应用</TableHead>
            <TableHead className="w-[20%]">代码仓库</TableHead>
            <TableHead className="w-[21%]">流水线</TableHead>
            {project.environments.map(({ id, kind }) => (
              <TableHead key={id} className={kind === ENVIRONMENT.TEST ? "w-[22%]" : "w-[10%]"}>
                {environmentLabel[kind]}目标
              </TableHead>
            ))}
            {admin && <TableHead className="w-20 text-right">操作</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {project.applications.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={3 + project.environments.length + Number(admin)}
                className="text-muted-foreground"
              >
                暂无应用。
              </TableCell>
            </TableRow>
          )}
          {project.applications.map((app) => {
            const associated = project.pipelines.filter(
              ({ applicationId }) => applicationId === app.id,
            );
            const pipelines = associated.length ? associated : [null];
            const targets = project.targets.filter(({ applicationId }) => applicationId === app.id);
            const applicationId = String(app.id);
            return pipelines.map((pipeline, index) => (
              <TableRow key={pipeline?.id ?? app.id}>
                {index === 0 && (
                  <TableCell
                    rowSpan={pipelines.length}
                    className="whitespace-normal [overflow-wrap:anywhere]"
                  >
                    <Link
                      className={`${linkClass} inline-flex min-h-11 items-center gap-1.5`}
                      to={ROUTE.APPLICATION}
                      params={{ projectId, applicationId }}
                      state={projectAppsOrigin}
                    >
                      {app.name}
                      <ChevronRight
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Link>
                  </TableCell>
                )}
                <TableCell className="whitespace-normal [overflow-wrap:anywhere]">
                  {pipeline ? (
                    <Link
                      className={`${linkClass} font-mono text-xs`}
                      to={ROUTE.REPOSITORY}
                      params={{ projectId, repositoryId: String(pipeline.repositoryId) }}
                      search={{ branch: pipeline.branch }}
                      state={projectAppsOrigin}
                    >
                      {pipeline.repository}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="whitespace-normal [overflow-wrap:anywhere]">
                  {pipeline ? (
                    <div className="space-y-1">
                      <Link
                        className={linkClass}
                        to={ROUTE.REPOSITORY}
                        params={{ projectId, repositoryId: String(pipeline.repositoryId) }}
                        search={{ tab: REPOSITORY_TAB.PIPELINES, pipeline: pipeline.id }}
                        state={projectAppsOrigin}
                      >
                        {pipeline.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        <code>{pipeline.branch}</code>
                        {!pipeline.enabled && " · 已暂停"}
                      </p>
                    </div>
                  ) : (
                    <span className="text-muted-foreground">无关联流水线</span>
                  )}
                </TableCell>
                {project.environments.map(({ id, kind }) => {
                  if (kind === ENVIRONMENT.PRODUCTION && index > 0) return null;
                  const target = targets.find((item) => item.environmentId === id);
                  const detached =
                    kind === ENVIRONMENT.TEST &&
                    Boolean(pipeline && target?.id !== pipeline.targetId);
                  return (
                    <TableCell
                      key={id}
                      rowSpan={kind === ENVIRONMENT.PRODUCTION ? pipelines.length : undefined}
                      className="whitespace-normal [overflow-wrap:anywhere]"
                    >
                      <ProjectTargetLink
                        projectId={projectId}
                        applicationId={applicationId}
                        environment={kind}
                        target={detached ? undefined : target}
                        detached={detached}
                        admin={admin}
                      />
                    </TableCell>
                  );
                })}
                {admin && index === 0 && (
                  <TableCell rowSpan={pipelines.length} className="text-right">
                    <RemoveApplication
                      projectId={projectId}
                      applicationId={app.id}
                      name={app.name}
                    />
                  </TableCell>
                )}
              </TableRow>
            ));
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function ProjectTargetLink({
  projectId,
  applicationId,
  environment,
  target,
  detached,
  admin,
}: {
  projectId: string;
  applicationId: string;
  environment: Environment["kind"];
  target?: Target;
  detached: boolean;
  admin: boolean;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <Link
        className={linkClass}
        to={ROUTE.APPLICATION}
        params={{ projectId, applicationId }}
        search={{ environment }}
        state={projectAppsOrigin}
      >
        {target ? (
          <>
            {target.hostName} <code className="text-xs">:{target.hostPort}</code>
          </>
        ) : (
          <span className="text-muted-foreground">{detached ? "流水线目标不可用" : "未配置"}</span>
        )}
      </Link>
      {target && (
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <code className="min-w-0 truncate" title={target.currentImage ?? undefined}>
            {target.currentImage ?? "待发布"}
          </code>
          {admin && (
            <Link
              className={`${linkClass} shrink-0`}
              to={ROUTE.HOST}
              params={{ hostId: String(target.hostId) }}
              state={projectAppsOrigin}
              aria-label={`查看主机 ${target.hostName} 的端口与服务`}
            >
              主机
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export function ProjectPage() {
  const { projectId } = useParams({ from: projectRouteId });
  const { tab = PROJECT_TAB.APPLICATIONS } = useSearch({ from: projectRouteId });
  const navigate = useNavigate({ from: ROUTE.PROJECT });
  const project = useQuery(deliveryQuery<ProjectDetail>(DELIVERY_API.project(projectId)));
  const session = useQuery(sessionQuery);
  const data = project.data;
  const admin = session.data?.role === ROLE.ADMIN;
  return (
    <div className="space-y-5">
      <PageBack label="项目列表" to={ROUTE.PROJECTS} />
      {data ? (
        <>
          <PageTitle title={data.name} description={data.slug} />
          <Tabs
            value={tab}
            onValueChange={(value) =>
              void navigate({
                search: {
                  tab:
                    value === PROJECT_TAB.MEMBERS || value === PROJECT_TAB.REPOSITORIES
                      ? value
                      : undefined,
                },
                state: (previous) => previous,
                replace: true,
                resetScroll: false,
              })
            }
          >
            <TabsList aria-label="项目详情">
              <TabsTrigger value={PROJECT_TAB.APPLICATIONS} className="min-h-11 px-4">
                应用
              </TabsTrigger>
              <TabsTrigger value={PROJECT_TAB.REPOSITORIES} className="min-h-11 px-4">
                仓库
              </TabsTrigger>
              <TabsTrigger value={PROJECT_TAB.MEMBERS} className="min-h-11 px-4">
                成员与权限
              </TabsTrigger>
            </TabsList>
            <TabsContent value={PROJECT_TAB.APPLICATIONS} className="pt-3">
              <ProjectApplications project={data} admin={admin} />
            </TabsContent>
            <TabsContent value={PROJECT_TAB.REPOSITORIES} className="pt-3">
              <ProjectRepositories projectId={projectId} admin={admin} />
            </TabsContent>
            <TabsContent value={PROJECT_TAB.MEMBERS} className="pt-3">
              <Membership project={data} admin={admin} />
            </TabsContent>
          </Tabs>
        </>
      ) : project.isPending ? (
        <Loading />
      ) : (
        <LoadError error={project.error} onRetry={() => void project.refetch()} />
      )}
    </div>
  );
}

const PORT_CHOICE = { PICK: "pick", CUSTOM: "custom" } as const;
const TCP = "tcp";

function TargetEditor({
  application,
  environment,
  target,
  hosts,
}: {
  application: ApplicationDetail;
  environment: Environment;
  target?: Target;
  hosts: HostOption[];
}) {
  const suffix = environment.kind;
  const locked = target?.entryLocked === true;
  const [hostChoice, setHostChoice] = useState<string>();
  const [portChoice, setPortChoice] = useState<string>();
  const [customPort, setCustomPort] = useState("");
  const targetHost = target ? String(target.hostId) : undefined;
  const hostId = locked ? targetHost : (hostChoice ?? targetHost);
  const sameHost = target && hostId === targetHost;
  const inventory = useQuery({
    ...deliveryQuery<HostPortInventory>(DELIVERY_API.hostPorts(hostId ?? "")),
    enabled: Boolean(hostId) && !locked,
    refetchOnWindowFocus: false,
  });
  const ownPort = sameHost ? String(target.hostPort) : undefined;
  const choice = portChoice ?? ownPort ?? PORT_CHOICE.PICK;
  const port = locked
    ? target?.hostPort
    : Number(choice === PORT_CHOICE.CUSTOM ? customPort : choice);
  const reusing = sameHost && port === target.hostPort;
  const occupied = Boolean(
    !reusing &&
    port &&
    inventory.data &&
    (inventory.data.reserved.some((entry) => entry.port === port) ||
      inventory.data.ports.some(
        (entry) => entry.protocol === TCP && entry.port <= port && port <= entry.endPort,
      )),
  );
  const choices = [
    { value: PORT_CHOICE.PICK, label: "选择一个空闲端口" },
    ...(ownPort ? [{ value: ownPort, label: `${ownPort} · 当前入口` }] : []),
    ...(inventory.data?.available ?? []).map((value) => ({
      value: String(value),
      label: String(value),
    })),
    { value: PORT_CHOICE.CUSTOM, label: "指定其他端口" },
  ];
  return (
    <DeliveryForm
      submit="保存部署目标"
      done="部署目标已保存。"
      disabled={
        !hostId ||
        !port ||
        occupied ||
        (!locked && !reusing && (inventory.isFetching || !inventory.data || inventory.isError))
      }
      action={async (fields) => {
        await writeApi(DELIVERY_API.targets(application.project.id, application.id), {
          ...fields,
          hostId,
          hostPort: port,
          environmentId: environment.id,
        });
      }}
    >
      {/* Remount the fields, not the form, when the target changes so stale values go and the result notice stays. */}
      <Fragment key={target?.id ?? "new"}>
        <SelectField
          name="hostId"
          label="Docker 主机"
          value={hostId ?? null}
          placeholder="选择一台 Docker 主机"
          onValueChange={(value) => {
            if (value === null || value === hostId || locked) return;
            setHostChoice(value);
            setPortChoice(PORT_CHOICE.PICK);
            setCustomPort("");
          }}
          items={hosts
            .filter((host) => !locked || String(host.id) === hostId)
            .map((host) => ({
              value: String(host.id),
              label: `${host.name} · ${host.address}`,
            }))}
        />
        {locked ? (
          <Field
            id={`host-port-${suffix}`}
            label="主机入口端口"
            value={target.hostPort}
            readOnly
            hint="后续发布复用此入口，候选版本通过健康检查后再切换。"
          />
        ) : (
          <div className="space-y-2">
            <SelectField
              name="hostPortChoice"
              label="空闲 TCP 端口"
              items={choices}
              value={choice}
              onValueChange={(value) => setPortChoice(value ?? PORT_CHOICE.PICK)}
            />
            {inventory.isFetching && (
              <p role="status" className="text-xs text-muted-foreground">
                正在检查主机监听和部署绑定…
              </p>
            )}
            <LoadError error={inventory.error} onRetry={() => void inventory.refetch()} />
            {choice === PORT_CHOICE.CUSTOM && (
              <Field
                id={`host-port-${suffix}`}
                label="指定主机入口端口"
                type="number"
                min={1}
                max={65535}
                value={customPort}
                onChange={(event) => setCustomPort(event.target.value)}
                required
              />
            )}
            {occupied && (
              <p role="alert" className="text-sm text-destructive">
                该端口已被使用，请选择其他端口。
              </p>
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id={`container-port-${suffix}`}
            name="containerPort"
            label="容器监听端口"
            type="number"
            required
            min={1}
            max={65535}
            defaultValue={target?.containerPort ?? 80}
          />
        </div>
        <Field
          id={`health-path-${suffix}`}
          name="healthPath"
          label="HTTP 健康检查路径"
          required
          maxLength={180}
          defaultValue={target?.healthPath ?? "/"}
        />
        <SelectField
          name="bindAddress"
          label="入口绑定"
          defaultValue={target?.bindAddress}
          items={[
            { value: BIND_ADDRESS.LOCAL, label: "主机回环地址（可通过 SSH 隧道访问）" },
            { value: BIND_ADDRESS.NETWORK, label: "主机所有网卡" },
          ].filter(({ value }) => !locked || value === target?.bindAddress)}
        />
      </Fragment>
    </DeliveryForm>
  );
}

function EnvironmentPanel({
  application,
  environment,
  admin,
  hosts,
}: {
  application: ApplicationDetail;
  environment: Environment;
  admin: boolean;
  hosts: HostOption[];
}) {
  const target = application.targets.find((item) => item.environmentId === environment.id);
  const navigate = useNavigate();
  const kind = environmentLabel[environment.kind];
  return (
    <Panel title={kind}>
      {target ? (
        <div className="space-y-1 text-sm">
          <p className="font-medium">{target.hostName}</p>
          <p className="break-all font-mono text-xs text-muted-foreground">
            {targetAddress(target.hostAddress, target.hostPort, target.bindAddress)}
          </p>
          {!admin && (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">容器监听端口</dt>
              <dd className="font-mono">{target.containerPort}</dd>
              <dt className="text-muted-foreground">健康检查</dt>
              <dd className="font-mono break-all">{target.healthPath}</dd>
            </dl>
          )}
          <p className="break-all text-muted-foreground">
            当前镜像 {target.currentImage ?? "未发布"}
          </p>
          {target.latestStatus && <StatusBadge status={target.latestStatus} />}
          {target.currentReleaseId && (
            <p>
              <Link
                className={linkClass}
                to={ROUTE.RELEASE}
                params={{ releaseId: target.currentReleaseId }}
                state={applicationOrigin}
              >
                当前发布记录
              </Link>
            </p>
          )}
          {admin && (
            <RemoveDialog
              ariaLabel={`移除${kind}环境的部署目标`}
              label="移除部署目标"
              title="移除部署目标"
              description={`移除${kind}环境的部署目标后，该环境恢复为未配置，可以重新绑定。主机上正在运行的入口和容器不会停止，仍占用 ${target.bindAddress}:${target.hostPort}。`}
              confirm="移除目标"
              action={() =>
                writeApi(
                  DELIVERY_API.target(application.project.id, application.id, target.id),
                  undefined,
                  "DELETE",
                )
              }
            />
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">尚未配置部署目标。</p>
      )}
      {admin && hosts.length > 0 && (
        <TargetEditor
          application={application}
          environment={environment}
          target={target}
          hosts={hosts}
        />
      )}
      {admin && hosts.length === 0 && (
        <Link to={ROUTE.HOSTS} className={linkClass}>
          前往登记 Docker 主机
        </Link>
      )}
      {target && (admin || environment.kind === ENVIRONMENT.TEST) && (
        <div className="border-t border-border pt-4">
          {isPendingRelease(target.latestStatus) ? (
            <p className="text-sm text-muted-foreground">发布任务进行中，可在发布记录查看进度。</p>
          ) : (
            <DeliveryForm
              submit={`发布到${kind}`}
              action={async (fields) => {
                const release = await writeApi<{ id: string }>(
                  DELIVERY_API.deploy(target.id),
                  fields,
                );
                await navigate({
                  to: ROUTE.RELEASE,
                  params: { releaseId: release.id },
                  state: applicationOrigin,
                });
              }}
            >
              <Field
                id={`image-${environment.kind}`}
                name="image"
                label="镜像地址"
                placeholder="nginx:alpine"
                required
                maxLength={400}
              />
              <SelectField
                label="镜像来源"
                name="imageSource"
                items={[
                  { value: IMAGE_SOURCE.REGISTRY, label: imageSourceLabel[IMAGE_SOURCE.REGISTRY] },
                  { value: IMAGE_SOURCE.LOCAL, label: imageSourceLabel[IMAGE_SOURCE.LOCAL] },
                ]}
              />
            </DeliveryForm>
          )}
        </div>
      )}
    </Panel>
  );
}

export function ApplicationPage() {
  const { projectId, applicationId } = useParams({ from: applicationRouteId });
  const { environment: selectedEnvironment } = useSearch({ from: applicationRouteId });
  const session = useQuery(sessionQuery);
  const navigate = useNavigate();
  const origin = usePageOrigin();
  const admin = session.data?.role === ROLE.ADMIN;
  const application = useQuery({
    ...deliveryQuery<ApplicationDetail>(DELIVERY_API.application(projectId, applicationId)),
    refetchInterval: (query) =>
      query.state.data?.targets.some(({ latestStatus }) => isPendingRelease(latestStatus))
        ? 1000
        : false,
  });
  const hosts = useQuery({
    ...deliveryQuery<HostOption[]>(DELIVERY_API.hostOptions),
    enabled: admin,
  });
  const data = application.data;
  const back = <PageBack label="项目应用" to={ROUTE.PROJECT} params={{ projectId }} />;
  if (!data) {
    return (
      <div className="space-y-5">
        {back}
        {application.isPending ? (
          <Loading />
        ) : (
          <LoadError error={application.error} onRetry={() => void application.refetch()} />
        )}
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle title={data.name} description={`所属项目 · ${data.project.name}`} />
        {admin && (
          <RemoveApplication
            projectId={projectId}
            applicationId={data.id}
            name={data.name}
            onRemoved={async () => {
              if (origin) origin.goBack();
              else await navigate({ to: ROUTE.PROJECT, params: { projectId }, replace: true });
            }}
          />
        )}
      </div>
      <ErrorText error={hosts.error} />
      {selectedEnvironment ? (
        <Link
          className={linkClass}
          to={ROUTE.APPLICATION}
          params={{ projectId, applicationId }}
          state={(previous) => previous}
          replace
        >
          查看全部环境
        </Link>
      ) : (
        <PipelinePanel application={data} />
      )}
      <div className={selectedEnvironment ? "max-w-3xl" : "grid items-start gap-5 lg:grid-cols-2"}>
        {data.environments
          .filter(({ kind }) => !selectedEnvironment || selectedEnvironment === kind)
          .map((environment) => (
            <EnvironmentPanel
              key={environment.id}
              application={data}
              environment={environment}
              admin={admin}
              hosts={hosts.data ?? []}
            />
          ))}
      </div>
    </div>
  );
}
