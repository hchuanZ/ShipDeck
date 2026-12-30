import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CancelDialog, ManagementDialog } from "@/components/management-dialog";
import { Button } from "@/components/ui/button";
import { writeApi } from "@/features/auth/auth-api";
import { DELIVERY_API, deliveryQuery } from "./delivery-api";
import { DeliveryForm, Field, LoadError, Loading, Panel, SelectField } from "./delivery-ui";

const CLOUD_PATH = {
  BINDING: "binding",
  GROUPS: "groups",
  PREVIEW: "preview",
  APPLY: "apply",
} as const;
const FIELD = {
  REGION: "region",
  INSTANCE: "instanceId",
  GROUP: "groupId",
  PROTOCOL: "protocol",
  PORTS: "ports",
  SOURCE: "source",
} as const;
type Binding = { region: string; instanceId: string };
type Status = { configured: boolean; binding: Binding | null };
type Preview = {
  previewId: string;
  groupId: string;
  canApply: boolean;
  expiresAt: string;
  rules: { start: number; end: number; protocol: string; source: string; exists: boolean }[];
  instances: { id: string; name: string; addresses: string[] }[];
  interfaces: { id: string; instanceId: string; address: string }[];
};
type Result = {
  submitted: number;
  existing: number;
  confirmed: number | null;
  requestId: string | null;
};

function BindInstance({ root, binding }: { root: string; binding: Binding | null }) {
  return (
    <ManagementDialog
      title="关联阿里云 ECS"
      description="填写实例所在地域和实例 ID。ShipDeck 会核对实例 IP 和登记的主机地址。"
      trigger={
        <Button type="button" variant="outline">
          {binding ? "修改 ECS 关联" : "关联 ECS 实例"}
        </Button>
      }
    >
      {(close) => (
        <DeliveryForm
          submit="核验并关联"
          cancel={<CancelDialog />}
          action={async (fields) => {
            await writeApi(`${root}/${CLOUD_PATH.BINDING}`, fields);
            close();
          }}
        >
          <Field
            id="aliyun-region"
            name={FIELD.REGION}
            label="地域"
            required
            placeholder="cn-chengdu"
            defaultValue={binding?.region}
          />
          <Field
            id="aliyun-instance"
            name={FIELD.INSTANCE}
            label="实例 ID"
            required
            placeholder="i-…"
            defaultValue={binding?.instanceId}
          />
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}

function Impact({ preview }: { preview: Preview }) {
  return (
    <div className="max-h-[50vh] space-y-3 overflow-auto">
      <h3 className="text-sm font-semibold">
        影响范围 · <code>{preview.groupId}</code>
      </h3>
      <ul
        className="divide-y divide-border rounded-lg border border-border px-3 text-sm"
        aria-label="关联 ECS 实例"
      >
        {preview.instances.map((instance) => (
          <li key={instance.id} className="py-2">
            <p>
              {instance.name || "ECS 实例"} · <code>{instance.id}</code>
            </p>
            <p className="font-mono text-xs text-muted-foreground">
              {[...new Set(instance.addresses)].join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      {preview.interfaces.length > 0 && (
        <>
          <h3 className="text-sm font-semibold">关联弹性网卡</h3>
          <ul
            className="divide-y divide-border rounded-lg border border-border px-3 font-mono text-xs"
            aria-label="关联弹性网卡"
          >
            {preview.interfaces.map((networkInterface) => (
              <li key={networkInterface.id} className="py-2">
                {networkInterface.id} · {networkInterface.address || "无地址"} ·{" "}
                {networkInterface.instanceId || "未挂载"}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="text-sm font-semibold">入站规则</h3>
      <ul
        className="divide-y divide-border rounded-lg border border-border px-3 font-mono text-xs"
        aria-label="将放行的规则"
      >
        {preview.rules.map((rule) => (
          <li key={`${rule.start}-${rule.end}`} className="flex justify-between gap-2 py-2">
            <span>
              {rule.protocol.toUpperCase()} {rule.start}
              {rule.end === rule.start ? "" : `–${rule.end}`} · {rule.source}
            </span>
            <span className="text-muted-foreground">{rule.exists ? "已存在" : "新增"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RulesForm({
  root,
  groups,
  onApplied,
  close,
}: {
  root: string;
  groups: string[];
  onApplied: (result: Result) => void;
  close: () => void;
}) {
  const [preview, setPreview] = useState<Preview>();
  const [draft, setDraft] = useState<Record<string, string>>({});
  if (preview) {
    return (
      <DeliveryForm
        submit="确认放行"
        disabled={!preview.canApply}
        cancel={
          <Button type="button" variant="outline" onClick={() => setPreview(undefined)}>
            返回修改
          </Button>
        }
        action={async () => {
          const result = await writeApi<Result>(`${root}/${CLOUD_PATH.APPLY}`, {
            previewId: preview.previewId,
          });
          onApplied(result);
          close();
        }}
      >
        {!preview.canApply && (
          <p className="text-sm text-muted-foreground">此安全组尚未加入 ShipDeck 可写名单。</p>
        )}
        <Impact preview={preview} />
      </DeliveryForm>
    );
  }
  return (
    <DeliveryForm
      submit="预览影响范围"
      cancel={<CancelDialog />}
      action={async (fields) => {
        const next = await writeApi<Preview>(`${root}/${CLOUD_PATH.PREVIEW}`, fields);
        setDraft(
          Object.fromEntries(
            Object.entries(fields).flatMap(([key, value]) =>
              typeof value === "string" ? [[key, value]] : [],
            ),
          ),
        );
        setPreview(next);
      }}
    >
      <SelectField
        name={FIELD.GROUP}
        label="安全组"
        items={groups.map((group) => ({ value: group, label: group }))}
        defaultValue={draft[FIELD.GROUP]}
      />
      <SelectField
        name={FIELD.PROTOCOL}
        label="协议"
        items={[
          { value: "tcp", label: "TCP" },
          { value: "udp", label: "UDP" },
        ]}
        defaultValue={draft[FIELD.PROTOCOL]}
      />
      <Field
        id="aliyun-ports"
        name={FIELD.PORTS}
        label="端口或范围"
        required
        placeholder="18541, 18544-18546"
        defaultValue={draft[FIELD.PORTS]}
      />
      <Field
        id="aliyun-source"
        name={FIELD.SOURCE}
        label="来源 IPv4 或 CIDR"
        required
        placeholder="192.0.2.4/32"
        defaultValue={draft[FIELD.SOURCE]}
      />
    </DeliveryForm>
  );
}

export function AliyunSecurityGroupsPanel({ hostId }: { hostId: string }) {
  const root = DELIVERY_API.aliyun(hostId);
  const status = useQuery(deliveryQuery<Status>(root));
  const [result, setResult] = useState<Result>();
  const ready = Boolean(status.data?.configured && status.data.binding);
  const groups = useQuery({
    ...deliveryQuery<{ items: string[] }>(`${root}/${CLOUD_PATH.GROUPS}`),
    enabled: ready,
  });
  return (
    <Panel title="阿里云安全组">
      {status.isPending && <Loading />}
      <LoadError error={status.error} onRetry={() => void status.refetch()} />
      {status.data && (
        <>
          {status.data.binding && (
            <p className="font-mono text-xs">
              {status.data.binding.region} · {status.data.binding.instanceId}
            </p>
          )}
          {status.data.configured ? (
            <BindInstance root={root} binding={status.data.binding} />
          ) : (
            <p className="text-sm text-muted-foreground">
              配置 RAM API 凭据后，可关联 ECS 并管理入站规则。
            </p>
          )}
        </>
      )}
      {ready && groups.isPending && <Loading />}
      <LoadError error={groups.error} onRetry={() => void groups.refetch()} />
      {ready && groups.data && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">关联安全组 {groups.data.items.length} 个</p>
          {groups.data.items.length > 0 && (
            <ManagementDialog
              title="批量放行端口"
              description="先查看关联实例和将新增的规则，再提交放行。"
              trigger={<Button type="button">批量放行端口</Button>}
            >
              {(close) => (
                <RulesForm
                  root={root}
                  groups={groups.data.items}
                  onApplied={setResult}
                  close={close}
                />
              )}
            </ManagementDialog>
          )}
        </div>
      )}
      {result && (
        <p role="status" className="text-sm">
          已提交 {result.submitted} 条规则，{result.existing} 条已存在。
          {result.confirmed === null
            ? "暂未核对到云端结果。"
            : `已核对 ${result.confirmed} 条规则。`}
          {result.requestId && (
            <>
              {" "}
              请求 ID <code>{result.requestId}</code>
            </>
          )}
        </p>
      )}
    </Panel>
  );
}
