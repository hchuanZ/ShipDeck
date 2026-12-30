import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Pencil, Plus } from "lucide-react";
import { PageBack, usePageOrigin } from "@/components/layout/page-back";
import { CancelDialog, ManagementDialog, managementDate } from "@/components/management-dialog";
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
import { writeApi } from "@/features/auth/auth-api";
import { ROUTE } from "@/routes";
import {
  DELIVERY_API,
  deliveryQuery,
  environmentLabel,
  PAGE_SIZE,
  usePagedQuery,
  type Host,
  type HostDetail,
  type HostListEntry,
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
  StatusBadge,
  useDeliveryAction,
} from "./delivery-ui";
import { AliyunSecurityGroupsPanel } from "./aliyun-security-groups";
import { LiveHostPorts } from "./live-host-ports";

const boundHint = "请先移除这台主机上的部署目标";

function hostStatus(host: Host) {
  return host.checkOk === null ? "待检查" : host.checkOk ? "连接正常" : "连接失败";
}

function HostDialog({ host }: { host?: HostListEntry }) {
  const bound = Boolean(host?.targetCount);
  return (
    <ManagementDialog
      title={host ? "编辑主机" : "新增主机"}
      description={
        bound
          ? "主机已绑定部署目标，可以修改名称。连接设置关联现有目标。"
          : "填写 Docker 主机的 SSH 连接信息。登记后可在主机详情测试连接。"
      }
      trigger={
        host ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            aria-label={`编辑主机 ${host.name}`}
          >
            <Pencil aria-hidden="true" />
            编辑
          </Button>
        ) : (
          <Button type="button" className="min-h-11 rounded-full px-4">
            <Plus aria-hidden="true" />
            新增主机
          </Button>
        )
      }
    >
      {(close) => (
        <DeliveryForm
          submit={host ? "保存修改" : "登记主机"}
          cancel={<CancelDialog />}
          action={async (fields) => {
            if (host) await writeApi(DELIVERY_API.host(host.id), fields, "PATCH");
            else await writeApi(DELIVERY_API.hosts, fields);
            close();
          }}
        >
          <Field
            id="host-name"
            name="name"
            label="主机名称"
            required
            maxLength={120}
            defaultValue={host?.name}
          />
          <Field
            id="host-address"
            name="address"
            label="主机地址"
            required
            maxLength={253}
            defaultValue={host?.address}
            readOnly={bound}
            placeholder="host.example.com"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="host-ssh-user"
              name="sshUser"
              label="SSH 用户"
              required
              maxLength={64}
              defaultValue={host?.sshUser}
              readOnly={bound}
            />
            <Field
              id="host-ssh-port"
              name="sshPort"
              label="SSH 端口"
              required
              type="number"
              min={1}
              max={65535}
              defaultValue={host?.sshPort ?? 22}
              readOnly={bound}
            />
          </div>
          <Field
            id="host-key"
            name="keyRef"
            label="密钥文件名"
            required
            maxLength={80}
            defaultValue={host?.keyRef}
            readOnly={bound}
            hint="填写 ShipDeck 只读密钥目录中的文件名。"
          />
          <Field
            id="host-fingerprint"
            name="fingerprint"
            label="远程主机公钥指纹"
            required
            maxLength={60}
            defaultValue={host?.fingerprint}
            readOnly={bound}
            placeholder="SHA256:…"
          />
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}

export function HostsPage() {
  const hosts = usePagedQuery<HostListEntry>(DELIVERY_API.hosts, { route: ROUTE.HOSTS });
  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle title="Docker 主机" description="管理服务器、连接状态和已绑定的部署目标。" />
        <HostDialog />
      </div>
      <Table aria-label="Docker 主机列表">
        <TableHeader>
          <TableRow>
            <TableHead>主机</TableHead>
            <TableHead>SSH 地址</TableHead>
            <TableHead>连接状态</TableHead>
            <TableHead className="text-right">部署目标</TableHead>
            <TableHead>最后检查</TableHead>
            <TableHead className="text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {hosts.isPending && (
            <TableRow>
              <TableCell colSpan={6}>
                <Loading />
              </TableCell>
            </TableRow>
          )}
          {hosts.isError && (
            <TableRow>
              <TableCell colSpan={6}>
                <LoadError error={hosts.error} onRetry={() => void hosts.refetch()} />
              </TableCell>
            </TableRow>
          )}
          {hosts.data?.items.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-muted-foreground">
                暂无主机。
              </TableCell>
            </TableRow>
          )}
          {hosts.data?.items.map((host) => {
            const address = `${host.sshUser}@${host.address}:${host.sshPort}`;
            return (
              <TableRow key={host.id}>
                <TableCell>
                  <Link
                    className="block max-w-52 truncate font-medium underline-offset-4 hover:underline"
                    to={ROUTE.HOST}
                    state={{ shipdeckBackLabel: "资源列表" }}
                    params={{ hostId: String(host.id) }}
                    title={host.name}
                  >
                    {host.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <span
                    className="block max-w-52 truncate font-mono text-xs text-muted-foreground"
                    title={address}
                  >
                    {address}
                  </span>
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">
                    <span
                      aria-hidden="true"
                      className={`size-1.5 rounded-full ${host.checkOk === null ? "bg-status-pending" : host.checkOk ? "bg-status-ready" : "bg-status-error"}`}
                    />
                    {hostStatus(host)}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {host.targetCount}
                </TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {host.checkedAt ? managementDate.format(new Date(host.checkedAt)) : "—"}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <HostDialog host={host} />
                    <RemoveDialog
                      ariaLabel={`删除主机 ${host.name}`}
                      title="删除主机"
                      description={`从资源中移除 ${host.name}（${address}），之后可以用相同的地址和端口重新登记。`}
                      confirm="删除主机"
                      disabledReason={host.targetCount > 0 ? boundHint : undefined}
                      action={() => writeApi(DELIVERY_API.host(host.id), undefined, "DELETE")}
                    />
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {hosts.data && (
        <Pager
          page={hosts.page}
          pageSize={PAGE_SIZE}
          total={hosts.data.total}
          onChange={hosts.setPage}
        />
      )}
    </div>
  );
}

export function HostPage() {
  const { hostId } = useParams({ from: "/workspace/hosts/$hostId" });
  const host = useQuery(deliveryQuery<HostDetail>(DELIVERY_API.host(hostId)));
  const action = useDeliveryAction();
  const navigate = useNavigate();
  const origin = usePageOrigin();
  const data = host.data;
  const back = <PageBack label="资源列表" to={ROUTE.HOSTS} />;
  if (!data) {
    return (
      <div className="space-y-5">
        {back}
        {host.isPending ? (
          <Loading />
        ) : (
          <LoadError error={host.error} onRetry={() => void host.refetch()} />
        )}
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle
          title={data.name}
          description={`${data.sshUser}@${data.address}:${data.sshPort}`}
        />
        <RemoveDialog
          ariaLabel={`删除主机 ${data.name}`}
          title="删除主机"
          description={`从资源中移除 ${data.name}，之后可以用相同的地址和端口重新登记。`}
          confirm="删除主机"
          disabledReason={data.targets.length > 0 ? boundHint : undefined}
          action={async () => {
            await writeApi(DELIVERY_API.host(data.id), undefined, "DELETE");
            if (origin) origin.goBack();
            else await navigate({ to: ROUTE.HOSTS, replace: true });
          }}
        />
      </div>
      <Panel title="SSH 与 Docker">
        <Badge variant="secondary">{hostStatus(data)}</Badge>
        {data.checkMessage && (
          <p role="status" className="break-words text-sm text-muted-foreground">
            {data.checkMessage}
          </p>
        )}
        <ErrorText error={action.error} />
        <Button
          className="min-h-11 rounded-full"
          disabled={action.pending}
          onClick={() =>
            void action.run(async () => {
              await writeApi(DELIVERY_API.check(data.id));
            })
          }
        >
          {action.pending ? "检查中…" : "测试连接"}
        </Button>
      </Panel>
      <AliyunSecurityGroupsPanel hostId={hostId} />
      <LiveHostPorts hostId={hostId} />
      <section aria-labelledby="host-ports-heading" className="space-y-3">
        <h2 id="host-ports-heading" className="text-lg font-semibold">
          端口与服务
        </h2>
        <p className="text-sm text-muted-foreground">
          以下端口来自 ShipDeck 的部署目标与发布记录。
        </p>
        <Table aria-label="端口与服务">
          <TableHeader>
            <TableRow>
              <TableHead>主机入口</TableHead>
              <TableHead>容器端口</TableHead>
              <TableHead>应用与环境</TableHead>
              <TableHead>当前版本</TableHead>
              <TableHead>最近发布</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!data.targets.length && (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  这台主机尚未绑定部署目标。
                </TableCell>
              </TableRow>
            )}
            {data.targets.map((target) => (
              <TableRow key={target.id}>
                <TableCell>
                  <code className="font-medium">
                    {target.bindAddress}:{target.hostPort}
                  </code>
                </TableCell>
                <TableCell>
                  <code>{target.containerPort}</code>
                </TableCell>
                <TableCell>
                  <Link
                    className="font-medium underline-offset-4 hover:underline"
                    to={ROUTE.APPLICATION}
                    params={{
                      projectId: String(target.projectId),
                      applicationId: String(target.applicationId),
                    }}
                    search={{ environment: target.kind }}
                    state={{ shipdeckBackLabel: "主机详情" }}
                  >
                    {target.applicationName} · {environmentLabel[target.kind]}
                  </Link>
                  <p className="text-xs text-muted-foreground">{target.projectName}</p>
                </TableCell>
                <TableCell className="max-w-56">
                  {target.currentImage && target.currentReleaseId ? (
                    <Link
                      className="block truncate font-mono text-xs underline-offset-4 hover:underline"
                      to={ROUTE.RELEASE}
                      params={{ releaseId: target.currentReleaseId }}
                      state={{ shipdeckBackLabel: "主机详情" }}
                      title={target.currentImage}
                    >
                      {target.currentImage}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">未发布</span>
                  )}
                </TableCell>
                <TableCell>
                  {target.latestStatus ? (
                    <StatusBadge status={target.latestStatus} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
