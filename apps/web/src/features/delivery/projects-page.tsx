import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Pencil, Plus } from "lucide-react";
import { Fragment } from "react";
import { CancelDialog, ManagementDialog, managementDate } from "@/components/management-dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { accountOptionsQuery, ROLE, sessionQuery, writeApi } from "@/features/auth/auth-api";
import { ROUTE } from "@/routes";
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

export function ProjectsPage() {
  const projects = usePagedQuery<ProjectListEntry>(DELIVERY_API.projects);
  const session = useQuery(sessionQuery);
  const admin = session.data?.role === ROLE.ADMIN;
  const columnCount = admin ? 6 : 5;
  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle title="项目管理" description="管理项目成员、应用与测试和生产环境。" />
        {admin && <ProjectDialog />}
      </div>
      <Table aria-label="项目列表">
        <TableHeader>
          <TableRow>
            <TableHead>项目</TableHead>
            <TableHead>标识</TableHead>
            <TableHead className="text-right">成员</TableHead>
            <TableHead className="text-right">应用</TableHead>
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
                >
                  {project.name}
                </Link>
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">
                {project.slug}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {project.memberCount}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {project.applicationCount}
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
                      action={() => writeApi(DELIVERY_API.project(project.id), undefined, "DELETE")}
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
            if (project) await writeApi(DELIVERY_API.project(project.id), fields, "PATCH");
            else await writeApi(DELIVERY_API.projects, fields);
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
  const accounts = useQuery({ ...accountOptionsQuery, enabled: admin });
  const action = useDeliveryAction();
  const candidates =
    accounts.data?.filter(
      (account) => !project.members.some((member) => member.id === account.id),
    ) ?? [];
  return (
    <Panel title="项目成员">
      <ErrorText error={action.error ?? accounts.error} />
      {project.members.length === 0 && <p className="text-sm text-muted-foreground">暂无成员。</p>}
      <ul className="divide-y divide-border">
        {project.members.map((member) => (
          <li key={member.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span>
              {member.username}
              {!member.active && "（已停用）"}
            </span>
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

export function ProjectPage() {
  const { projectId } = useParams({ from: "/workspace/projects/$projectId" });
  const project = useQuery(deliveryQuery<ProjectDetail>(DELIVERY_API.project(projectId)));
  const session = useQuery(sessionQuery);
  const data = project.data;
  if (!data) {
    return project.isPending ? (
      <Loading />
    ) : (
      <LoadError error={project.error} onRetry={() => void project.refetch()} />
    );
  }
  const admin = session.data?.role === ROLE.ADMIN;
  return (
    <div className="space-y-6">
      <Link to={ROUTE.PROJECTS} className="text-sm text-muted-foreground hover:underline">
        返回项目
      </Link>
      <PageTitle
        title={data.name}
        description={`${data.slug} · ${data.environments.map(({ kind }) => environmentLabel[kind]).join(" / ")}`}
      />
      <div className="grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Panel title="应用">
          {data.applications.length === 0 && (
            <p className="text-sm text-muted-foreground">暂无应用。</p>
          )}
          <ul className="divide-y divide-border">
            {data.applications.map((app) => (
              <li key={app.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 space-y-1">
                  <Link
                    className={linkClass}
                    to={ROUTE.APPLICATION}
                    params={{ projectId, applicationId: String(app.id) }}
                  >
                    {app.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {data.environments
                      .map(({ id, kind }) => {
                        const target = data.targets.find(
                          (item) => item.applicationId === app.id && item.environmentId === id,
                        );
                        return `${environmentLabel[kind]}：${target?.currentImage ?? (target ? "待发布" : "未配置")}`;
                      })
                      .join(" · ")}
                  </p>
                </div>
                {admin && (
                  <RemoveApplication projectId={projectId} applicationId={app.id} name={app.name} />
                )}
              </li>
            ))}
          </ul>
          {admin && (
            <DeliveryForm
              submit="创建应用"
              done="应用已创建。"
              action={async (fields) => {
                await writeApi(DELIVERY_API.applications(data.id), fields);
              }}
            >
              <Field id="name" label="应用名称" required maxLength={120} />
            </DeliveryForm>
          )}
        </Panel>
        <Membership project={data} admin={admin} />
      </div>
    </div>
  );
}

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
  return (
    <DeliveryForm
      submit="保存部署目标"
      done="部署目标已保存。"
      action={async (fields) => {
        await writeApi(DELIVERY_API.targets(application.project.id, application.id), {
          ...fields,
          environmentId: environment.id,
        });
      }}
    >
      {/* Remount the fields, not the form, when the target changes so stale values go and the result notice stays. */}
      <Fragment key={target?.id ?? "new"}>
        <SelectField
          key={target?.hostId}
          name="hostId"
          label="Docker 主机"
          defaultValue={target ? String(target.hostId) : undefined}
          items={hosts.map((host) => ({
            value: String(host.id),
            label: `${host.name} · ${host.address}`,
          }))}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id={`host-port-${suffix}`}
            name="hostPort"
            label="主机入口端口"
            type="number"
            required
            min={1}
            max={65535}
            defaultValue={target?.hostPort}
          />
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
          ]}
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
                await navigate({ to: ROUTE.RELEASE, params: { releaseId: release.id } });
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
  const { projectId, applicationId } = useParams({
    from: "/workspace/projects/$projectId/applications/$applicationId",
  });
  const session = useQuery(sessionQuery);
  const navigate = useNavigate();
  const admin = session.data?.role === ROLE.ADMIN;
  const application = useQuery({
    ...deliveryQuery<ApplicationDetail>(DELIVERY_API.application(projectId, applicationId)),
    refetchInterval: (query) =>
      query.state.data?.targets.some(({ latestStatus }) => isPendingRelease(latestStatus))
        ? 1000
        : false,
  });
  const hosts = useQuery({ ...deliveryQuery<HostOption[]>(DELIVERY_API.hostOptions), enabled: admin });
  const data = application.data;
  if (!data) {
    return application.isPending ? (
      <Loading />
    ) : (
      <LoadError error={application.error} onRetry={() => void application.refetch()} />
    );
  }
  return (
    <div className="space-y-6">
      <Link
        to={ROUTE.PROJECT}
        params={{ projectId }}
        className="text-sm text-muted-foreground hover:underline"
      >
        {data.project.name}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle title={data.name} description="按环境配置部署目标并发布已有 Docker 镜像。" />
        {admin && (
          <RemoveApplication
            projectId={projectId}
            applicationId={data.id}
            name={data.name}
            onRemoved={() => navigate({ to: ROUTE.PROJECT, params: { projectId } })}
          />
        )}
      </div>
      <ErrorText error={hosts.error} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {data.environments.map((environment) => (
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
