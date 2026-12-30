import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, Injectable, Logger,
  NotFoundException, Param, ParseIntPipe, Post, Req,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { isIPv4 } from "node:net";
import { DataSource } from "typeorm";
import { RequireRole, type AuthenticatedRequest } from "../auth/auth-access.js";
import { USER_ROLE } from "../auth/user.entity.js";
import { positiveInt, textField } from "../validation.js";
import { AliyunEcs, type AliyunRule } from "./aliyun-ecs.js";
import { DELIVERY_PATH } from "./delivery-model.js";

const ALIYUN_ROUTE = { ROOT: "aliyun", BINDING: "binding", PREVIEW: "preview", APPLY: "apply" } as const;
const REGION = /^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const INSTANCE_ID = /^i-[a-zA-Z0-9]+$/;
const GROUP_ID = /^sg-[a-zA-Z0-9]+$/;
const PREVIEW_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const PREVIEW_TTL_MS = 5 * 60_000;
const MAX_RULES = 30;
type Binding = { region: string; instanceId: string };
type StoredHost = { address: string; region: string | null; instanceId: string | null };
type Preview = { id: string; expires: number; binding: Binding; groupId: string; rules: AliyunRule[]; fingerprint: string };

function cidr(input: unknown) {
  const source = textField(input, "source", "来源 IPv4 或 CIDR", 18);
  const [address, suffix, extra] = source.split("/");
  const length = suffix === undefined ? 32 : Number(suffix);
  if (!isIPv4(address) || extra !== undefined || (suffix !== undefined && !/^\d{1,2}$/.test(suffix)) || length > 32) {
    throw new BadRequestException("请输入 IPv4 地址或 CIDR，例如 192.0.2.4/32。");
  }
  const octets = address.split(".").map(Number);
  const network = octets.map((octet, index) => {
    const bits = Math.min(8, Math.max(0, length - index * 8));
    return octet & (256 - 2 ** (8 - bits));
  });
  return `${network.join(".")}/${length}`;
}

function requestedRules(input: unknown): AliyunRule[] {
  const protocol = textField(input, "protocol", "协议", 3);
  if (protocol !== "tcp" && protocol !== "udp") throw new BadRequestException("协议支持 TCP 或 UDP。");
  const source = cidr(input);
  const ranges = textField(input, "ports", "端口", 400).split(/[,，\s]+/);
  if (ranges.length > MAX_RULES) throw new BadRequestException(`一次最多输入 ${MAX_RULES} 个端口或范围。`);
  const rules = ranges.map((range): AliyunRule => {
    const match = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(range);
    if (!match) throw new BadRequestException("端口可写为 18541 或 18541-18543，多个用逗号隔开。");
    const start = positiveInt(match[1], "起始端口", 65535);
    const end = positiveInt(match[2] ?? start, "结束端口", 65535);
    if (start > end) throw new BadRequestException("结束端口不能小于起始端口。");
    return { start, end, protocol, source };
  });
  return [...new Map(rules.map((rule) => [`${rule.start}:${rule.end}`, rule])).values()];
}

function planRules(requested: AliyunRule[], current: Awaited<ReturnType<AliyunEcs["rules"]>>) {
  return requested.map((rule) => ({
    ...rule,
    exists: current.some((existing) => existing.policy === "accept" && existing.protocol === rule.protocol
      && existing.range === `${rule.start}/${rule.end}` && existing.source === rule.source),
  }));
}

const bindingOf = (host: StoredHost) => host.region && host.instanceId
  ? { region: host.region, instanceId: host.instanceId } : null;
const sortJson = <T>(items: T[]) => items.map((item) => JSON.stringify(item)).sort();
const writable = (groupId: string) =>
  (process.env.SHIPDECK_ALIYUN_WRITABLE_GROUPS ?? "").split(/[,\s]+/).includes(groupId);

@Injectable()
export class AliyunSecurityGroups {
  private readonly logger = new Logger(AliyunSecurityGroups.name);
  private readonly previews = new Map<string, Preview>();

  constructor(private readonly db: DataSource, private readonly ecs: AliyunEcs) {}

  private async host(hostId: number) {
    const [host] = await this.db.query<StoredHost[]>(`SELECT h.address, b.region, b.instance_id AS "instanceId"
      FROM delivery_hosts h LEFT JOIN aliyun_host_bindings b ON b.host_id = h.id
      WHERE h.id = $1 AND h.deleted_at IS NULL`, [hostId]);
    if (!host) throw new NotFoundException("主机不存在。");
    return host;
  }

  private async verifyInstance(host: StoredHost, binding: Binding) {
    const instances = await this.ecs.instances(binding.region, { instanceId: binding.instanceId });
    const instance = instances.find(({ id }) => id === binding.instanceId);
    if (!instance || !instance.addresses.includes(host.address)) {
      throw new ConflictException("实例地址与 ShipDeck 主机地址不匹配，请核对地域、实例 ID 和主机 IP。");
    }
    return instance;
  }

  async status(hostId: number) {
    const host = await this.host(hostId);
    return { binding: bindingOf(host), configured: this.ecs.configured };
  }

  async groups(hostId: number) {
    const host = await this.host(hostId);
    const binding = bindingOf(host);
    if (!binding) throw new ConflictException("请先关联阿里云 ECS 实例。");
    const instance = await this.verifyInstance(host, binding);
    return { items: [...new Set(instance.groupIds)].sort() };
  }

  async bind(hostId: number, input: unknown) {
    const host = await this.host(hostId);
    const binding = {
      region: textField(input, "region", "地域", 40, REGION),
      instanceId: textField(input, "instanceId", "实例 ID", 64, INSTANCE_ID),
    };
    await this.verifyInstance(host, binding);
    const [saved] = await this.db.query(`INSERT INTO aliyun_host_bindings (host_id, region, instance_id)
      SELECT id, $2, $3 FROM delivery_hosts WHERE id = $1 AND deleted_at IS NULL AND address = $4
      ON CONFLICT (host_id) DO UPDATE SET region = EXCLUDED.region, instance_id = EXCLUDED.instance_id
      RETURNING host_id`, [hostId, binding.region, binding.instanceId, host.address]);
    if (!saved) throw new ConflictException("主机已变更，请刷新后重试。");
    return { binding };
  }

  private async snapshot(hostId: number, groupId: string) {
    const host = await this.host(hostId);
    const binding = bindingOf(host);
    if (!binding) throw new ConflictException("请先关联阿里云 ECS 实例。");
    const bound = await this.verifyInstance(host, binding);
    if (!bound.groupIds.includes(groupId)) throw new ConflictException("该安全组未绑定到此 ECS 实例。");
    const [members, interfaces, rules] = await Promise.all([
      this.ecs.instances(binding.region, { groupId }),
      this.ecs.interfaces(binding.region, groupId),
      this.ecs.rules(binding.region, groupId),
    ]);
    if (!members.some(({ id }) => id === binding.instanceId)) {
      throw new ConflictException("安全组关联列表尚未确认该实例，请刷新后重试。");
    }
    const instances = members.map(({ id, name, addresses }) => ({ id, name, addresses: [...addresses].sort() }));
    const fingerprint = JSON.stringify([binding, groupId, sortJson(instances), sortJson(interfaces), sortJson(rules)]);
    return { binding, fingerprint, instances, interfaces, rules };
  }

  async preview(hostId: number, actor: number, input: unknown) {
    const groupId = textField(input, "groupId", "安全组 ID", 64, GROUP_ID);
    const rules = requestedRules(input);
    const snapshot = await this.snapshot(hostId, groupId);
    const now = Date.now();
    for (const [key, preview] of this.previews) {
      if (preview.expires <= now) this.previews.delete(key);
    }
    const preview = {
      id: randomUUID(), expires: now + PREVIEW_TTL_MS, binding: snapshot.binding, groupId, rules,
      fingerprint: snapshot.fingerprint,
    };
    this.previews.set(`${actor}:${hostId}`, preview);
    return {
      previewId: preview.id, groupId, canApply: writable(groupId),
      expiresAt: new Date(preview.expires).toISOString(), rules: planRules(rules, snapshot.rules),
      instances: snapshot.instances, interfaces: snapshot.interfaces,
    };
  }

  async apply(hostId: number, actor: number, input: unknown) {
    const id = textField(input, "previewId", "预览凭据", 36, PREVIEW_ID);
    const key = `${actor}:${hostId}`;
    const preview = this.previews.get(key);
    if (!preview || preview.id !== id || preview.expires <= Date.now()) {
      throw new ConflictException("预览已失效，请重新查看影响范围。");
    }
    if (!writable(preview.groupId)) throw new ForbiddenException("此安全组尚未加入 ShipDeck 可写名单。");
    this.previews.delete(key);
    const current = await this.snapshot(hostId, preview.groupId);
    if (current.fingerprint !== preview.fingerprint) throw new ConflictException("安全组成员或规则已变化，请重新预览。");
    const pending = planRules(preview.rules, current.rules).filter(({ exists }) => !exists);
    const requestId = pending.length
      ? await this.ecs.allow(preview.binding.region, preview.groupId, pending, preview.id)
      : null;
    if (pending.length) {
      this.logger.log(`Aliyun ingress: host=${hostId} actor=${actor} group=${preview.groupId} added=${pending.length} request=${requestId ?? "unknown"}`);
    }
    const recorded = pending.length
      ? await this.ecs.rules(preview.binding.region, preview.groupId).catch(() => null)
      : current.rules;
    const confirmed = recorded ? planRules(preview.rules, recorded).filter(({ exists }) => exists).length : null;
    return { submitted: pending.length, existing: preview.rules.length - pending.length, confirmed, requestId };
  }
}

@RequireRole(USER_ROLE.ADMIN)
@Controller(`${DELIVERY_PATH.HOSTS}/:id/${ALIYUN_ROUTE.ROOT}`)
export class AliyunSecurityGroupsController {
  constructor(private readonly groupsService: AliyunSecurityGroups) {}

  @Get()
  @Header("Cache-Control", "no-store")
  status(@Param("id", ParseIntPipe) id: number) { return this.groupsService.status(id); }

  @Get("groups")
  @Header("Cache-Control", "no-store")
  groups(@Param("id", ParseIntPipe) id: number) { return this.groupsService.groups(id); }

  @Post(ALIYUN_ROUTE.BINDING)
  bind(@Param("id", ParseIntPipe) id: number, @Body() body: unknown) { return this.groupsService.bind(id, body); }

  @Post(ALIYUN_ROUTE.PREVIEW)
  preview(@Param("id", ParseIntPipe) id: number, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.groupsService.preview(id, req.currentUser.id, body);
  }

  @Post(ALIYUN_ROUTE.APPLY)
  apply(@Param("id", ParseIntPipe) id: number, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.groupsService.apply(id, req.currentUser.id, body);
  }
}
