import { queryOptions } from "@tanstack/react-query";
import { readApi } from "@/features/auth/auth-api";

export const ENVIRONMENT = { TEST: "test", PRODUCTION: "production" } as const;
export const RELEASE_STATUS = {
  QUEUED: "queued",
  RUNNING: "running",
  SUCCEEDED: "succeeded",
  FAILED: "failed",
} as const;
export const BIND_ADDRESS = { LOCAL: "127.0.0.1", NETWORK: "0.0.0.0" } as const;
export const IMAGE_SOURCE = { REGISTRY: "registry", LOCAL: "local" } as const;
export const imageSourceLabel = {
  [IMAGE_SOURCE.REGISTRY]: "从镜像仓库拉取",
  [IMAGE_SOURCE.LOCAL]: "使用主机已有镜像",
};
export const DELIVERY_QUERY = ["delivery"] as const;
const PROJECTS = "/api/projects";
const HOSTS = "/api/hosts";
const RELEASES = "/api/releases";

export const DELIVERY_API = {
  projects: PROJECTS,
  project: (id: string | number) => `${PROJECTS}/${id}`,
  members: (id: number) => `${PROJECTS}/${id}/members`,
  applications: (id: number) => `${PROJECTS}/${id}/applications`,
  application: (projectId: string, id: string) => `${PROJECTS}/${projectId}/applications/${id}`,
  targets: (projectId: number, id: number) => `${PROJECTS}/${projectId}/applications/${id}/targets`,
  hosts: HOSTS,
  host: (id: string | number) => `${HOSTS}/${id}`,
  check: (id: number) => `${HOSTS}/${id}/check`,
  releases: RELEASES,
  release: (id: string) => `${RELEASES}/${id}`,
  deploy: (id: string) => `${RELEASES}/targets/${id}`,
  rollback: (id: string) => `${RELEASES}/${id}/rollback`,
  output: (id: string) => `${RELEASES}/${id}/output`,
} as const;

export type EnvironmentKind = (typeof ENVIRONMENT)[keyof typeof ENVIRONMENT];
export type Status = (typeof RELEASE_STATUS)[keyof typeof RELEASE_STATUS];
export type Project = { id: number; name: string; slug: string };
export type ProjectListEntry = Project & {
  applicationCount: number;
  memberCount: number;
  createdAt: string;
};
export type Application = { id: number; name: string };
export type Environment = { id: number; kind: EnvironmentKind };
export type TargetConfig = {
  hostId: number;
  hostPort: number;
  containerPort: number;
  bindAddress: string;
  healthPath: string;
};
export type Target = TargetConfig & {
  id: string;
  projectId: number;
  applicationId: number;
  environmentId: number;
  kind: EnvironmentKind;
  hostName: string;
  hostAddress: string;
  currentReleaseId: string | null;
  currentImage: string | null;
  latestStatus: Status | null;
};
type WithTargets = { targets: Target[]; environments: Environment[] };
export type ProjectDetail = Project &
  WithTargets & {
    applications: Application[];
    members: { id: number; username: string; active: boolean }[];
  };
export type ApplicationDetail = Application & WithTargets & { project: Project };
export type Host = {
  id: number;
  name: string;
  address: string;
  sshUser: string;
  sshPort: number;
  keyRef: string;
  fingerprint: string;
  checkedAt: string | null;
  checkOk: boolean | null;
  checkMessage: string | null;
};
export type HostListEntry = Host & { targetCount: number };
export type HostDetail = Host & {
  targets: (Target & { projectName: string; applicationName: string })[];
};
export type Release = {
  imageSource: (typeof IMAGE_SOURCE)[keyof typeof IMAGE_SOURCE];
  id: string;
  targetId: string;
  image: string;
  imageId: string | null;
  status: Status;
  actor: string;
  kind: EnvironmentKind;
  projectId: number;
  applicationId: number;
  projectName: string;
  applicationName: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  rollbackOf: string | null;
  current: boolean | null;
};
export type ReleaseDetail = Release & {
  logs: string;
  config: TargetConfig;
  hostName: string;
  hostAddress: string;
};

export const environmentLabel: Record<EnvironmentKind, string> = {
  test: "测试",
  production: "生产",
};
export const isPendingRelease = (status: Status | null) =>
  status === RELEASE_STATUS.QUEUED || status === RELEASE_STATUS.RUNNING;

export function deliveryQuery<T>(path: string) {
  return queryOptions({
    queryKey: [...DELIVERY_QUERY, path],
    queryFn: ({ signal }) => readApi<T>(path, signal),
    retry: false,
  });
}
