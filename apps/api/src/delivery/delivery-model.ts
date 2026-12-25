import { BadRequestException } from "@nestjs/common";

export const ENVIRONMENT = { TEST: "test", PRODUCTION: "production" } as const;
export const RELEASE_STATUS = { QUEUED: "queued", RUNNING: "running", SUCCEEDED: "succeeded", FAILED: "failed" } as const;
export const IMAGE_SOURCE = { REGISTRY: "registry", LOCAL: "local" } as const;
export const BIND_ADDRESS = { LOCAL: "127.0.0.1", NETWORK: "0.0.0.0" } as const;
export const DELIVERY_PATH = {
  PROJECTS: "projects", HOSTS: "hosts", RELEASES: "releases", MEMBERS: "members",
  APPLICATIONS: "applications", TARGETS: "targets", CHECK: "check", ROLLBACK: "rollback", OUTPUT: "output",
} as const;
export const IMAGE_ID = /^sha256:[0-9a-f]{64}$/;
export const KEY_FILE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
export const LOG_LIMIT = 60_000;

export type EnvironmentKind = (typeof ENVIRONMENT)[keyof typeof ENVIRONMENT];
export type ReleaseStatus = (typeof RELEASE_STATUS)[keyof typeof RELEASE_STATUS];
export type ImageSource = (typeof IMAGE_SOURCE)[keyof typeof IMAGE_SOURCE];
export type BindAddress = (typeof BIND_ADDRESS)[keyof typeof BIND_ADDRESS];
export type HostConnection = { address: string; sshUser: string; sshPort: number; keyRef: string; fingerprint: string };
export type TargetConfig = { hostId: number; hostPort: number; containerPort: number; bindAddress: BindAddress; healthPath: string };
export type Target = TargetConfig & {
  id: string; projectId: number; applicationId: number; environmentId: number;
  kind: EnvironmentKind; currentReleaseId: string | null; hostName: string; hostAddress: string;
  currentImage: string | null; latestStatus: ReleaseStatus | null;
};

export function field(input: unknown, key: string): unknown {
  return input && typeof input === "object" ? (input as Record<string, unknown>)[key] : undefined;
}

export function textField(input: unknown, key: string, label: string, max: number, pattern?: RegExp): string {
  const value = field(input, key);
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max || (pattern && !pattern.test(text))) {
    throw new BadRequestException(`${label}格式不正确。`);
  }
  return text;
}

export function positiveInt(input: unknown, label: string, max = 2_147_483_647): number {
  const number = typeof input === "string" && /^\d+$/.test(input) ? Number(input) : input;
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > max) {
    throw new BadRequestException(`${label}须为 1–${max} 的整数。`);
  }
  return number;
}

export function imageReference(input: unknown): string {
  return textField(input, "image", "镜像地址", 400, /^[a-z0-9][a-zA-Z0-9_./:-]*(?:@sha256:[0-9a-f]{64})?$/);
}

export function imageSource(input: unknown): ImageSource {
  const source = field(input, "imageSource") ?? IMAGE_SOURCE.REGISTRY;
  if (source !== IMAGE_SOURCE.REGISTRY && source !== IMAGE_SOURCE.LOCAL) {
    throw new BadRequestException("请选择有效的镜像来源。");
  }
  return source;
}

export function targetConfig(input: unknown): TargetConfig {
  const bindAddress = field(input, "bindAddress") ?? BIND_ADDRESS.LOCAL;
  if (bindAddress !== BIND_ADDRESS.LOCAL && bindAddress !== BIND_ADDRESS.NETWORK) {
    throw new BadRequestException("请选择支持的入口绑定地址。");
  }
  return {
    hostId: positiveInt(field(input, "hostId"), "主机"),
    hostPort: positiveInt(field(input, "hostPort"), "主机端口", 65535),
    containerPort: positiveInt(field(input, "containerPort"), "容器端口", 65535),
    bindAddress,
    healthPath: textField(input, "healthPath", "健康检查路径", 180, /^\/(?!\/)[a-zA-Z0-9._~/%-]*$/),
  };
}
