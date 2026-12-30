import { ForbiddenException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { createRequire } from "node:module";
import { Config } from "@alicloud/openapi-core/dist/utils.js";
import { RuntimeOptions } from "@darabonba/typescript";

const {
  default: Ecs,
  AuthorizeSecurityGroupRequest,
  AuthorizeSecurityGroupRequestPermissions,
  DescribeInstancesRequest,
  DescribeNetworkInterfacesRequest,
  DescribeSecurityGroupAttributeRequest,
} = createRequire(import.meta.url)("@alicloud/ecs20140526") as typeof import("@alicloud/ecs20140526");

const PAGE_LIMIT = 30;
const PAGE_SIZE = 100;
const NETWORK_TIMEOUT_MS = 8_000;
const ALLOW = "accept";
const INGRESS = "ingress";
const RULE_PRIORITY = "100";
export type AliyunRule = { start: number; end: number; protocol: "tcp" | "udp"; source: string };

type Page<T> = { items: T[]; next?: string; total?: number };
async function pages<T>(read: (nextToken?: string) => Promise<Page<T>>) {
  const items: T[] = [];
  let next: string | undefined;
  for (let page = 0; page < PAGE_LIMIT; page++) {
    const result = await read(next);
    items.push(...result.items);
    if (!result.next && (result.total === undefined || items.length >= result.total)) return items;
    if (!result.next || result.next === next) break;
    next = result.next;
  }
  throw new ServiceUnavailableException("安全组影响范围没有完整返回，请缩小管理范围或稍后重试。");
}

function sdkError(error: unknown) {
  const code = error instanceof Object && "code" in error ? String(error.code) : "";
  const safeCode = /^[\w.-]{1,80}$/.test(code) ? `（${code}）` : "";
  if (error instanceof Object && "statusCode" in error && Number(error.statusCode) === 403) {
    return new ForbiddenException(`阿里云拒绝请求，请检查 RAM 权限${safeCode}。`);
  }
  return new ServiceUnavailableException(`阿里云请求未完成${safeCode}，请重新读取状态后再试。`);
}

@Injectable()
export class AliyunEcs {
  get configured() {
    return Boolean(process.env.ALIBABA_CLOUD_ACCESS_KEY_ID && process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET);
  }

  private client(region: string) {
    if (!this.configured) throw new ServiceUnavailableException("尚未配置阿里云 RAM 凭据。");
    return new Ecs(new Config({
      accessKeyId: process.env.ALIBABA_CLOUD_ACCESS_KEY_ID,
      accessKeySecret: process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET,
      securityToken: process.env.ALIBABA_CLOUD_SECURITY_TOKEN || undefined,
      endpoint: `ecs.${region}.aliyuncs.com`,
      protocol: "HTTPS",
    }));
  }

  private async call<T>(region: string, operation: (client: InstanceType<typeof Ecs>, runtime: RuntimeOptions) => Promise<T>) {
    const client = this.client(region);
    const runtime = new RuntimeOptions({
      connectTimeout: NETWORK_TIMEOUT_MS, readTimeout: NETWORK_TIMEOUT_MS, autoretry: false,
    });
    return operation(client, runtime).catch((error: unknown) => { throw sdkError(error); });
  }

  instances(region: string, filter: { instanceId: string } | { groupId: string }) {
    return pages(async (nextToken) => {
      const { body } = await this.call(region, (client, runtime) => client.describeInstancesWithOptions(
        new DescribeInstancesRequest({
          regionId: region, nextToken, maxResults: PAGE_SIZE,
          ...("instanceId" in filter ? { instanceIds: JSON.stringify([filter.instanceId]) } : { securityGroupId: filter.groupId }),
        }), runtime,
      ));
      const items = (body?.instances?.instance ?? []).map((instance) => ({
        id: instance.instanceId ?? "",
        name: instance.instanceName ?? "",
        addresses: [
          ...(instance.publicIpAddress?.ipAddress ?? []),
          ...(instance.vpcAttributes?.privateIpAddress?.ipAddress ?? []),
          ...(instance.innerIpAddress?.ipAddress ?? []),
          ...(instance.eipAddress?.ipAddress ? [instance.eipAddress.ipAddress] : []),
        ],
        groupIds: instance.securityGroupIds?.securityGroupId ?? [],
      }));
      return { items, next: body?.nextToken, total: body?.totalCount };
    });
  }

  interfaces(region: string, groupId: string) {
    return pages(async (nextToken) => {
      const { body } = await this.call(region, (client, runtime) => client.describeNetworkInterfacesWithOptions(
        new DescribeNetworkInterfacesRequest({ regionId: region, securityGroupId: groupId, nextToken, maxResults: PAGE_SIZE }), runtime,
      ));
      const items = (body?.networkInterfaceSets?.networkInterfaceSet ?? []).map((item) => ({
        id: item.networkInterfaceId ?? "",
        instanceId: item.instanceId ?? "",
        address: item.privateIpAddress ?? "",
      }));
      return { items, next: body?.nextToken, total: body?.totalCount };
    });
  }

  rules(region: string, groupId: string) {
    return pages(async (nextToken) => {
      const { body } = await this.call(region, (client, runtime) => client.describeSecurityGroupAttributeWithOptions(
        new DescribeSecurityGroupAttributeRequest({
          regionId: region, securityGroupId: groupId, direction: INGRESS, nextToken, maxResults: PAGE_SIZE,
        }), runtime,
      ));
      const items = (body?.permissions?.permission ?? []).map((rule) => ({
        id: rule.securityGroupRuleId ?? "",
        protocol: rule.ipProtocol?.toLowerCase() ?? "",
        range: rule.portRange ?? "",
        policy: rule.policy?.toLowerCase() ?? "",
        priority: rule.priority ?? "",
        source: rule.sourceCidrIp || rule.ipv6SourceCidrIp || rule.sourceGroupId || rule.sourcePrefixListId || "",
      }));
      return { items, next: body?.nextToken };
    });
  }

  async allow(region: string, groupId: string, rules: AliyunRule[], previewId: string) {
    const { body } = await this.call(region, (client, runtime) => client.authorizeSecurityGroupWithOptions(
      new AuthorizeSecurityGroupRequest({
        regionId: region, securityGroupId: groupId, clientToken: previewId,
        permissions: rules.map(({ protocol, start, end, source }) => new AuthorizeSecurityGroupRequestPermissions({
          ipProtocol: protocol, portRange: `${start}/${end}`, sourceCidrIp: source, policy: ALLOW,
          priority: RULE_PRIORITY, description: `ShipDeck ${previewId}`,
        })),
      }), runtime,
    ));
    return body?.requestId ?? null;
  }
}
