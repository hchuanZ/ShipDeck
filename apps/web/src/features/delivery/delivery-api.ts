import { useCallback, useEffect } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type AvatarIdentity, readApi } from "@/features/auth/auth-api";
import { listSearch, ROUTE } from "@/routes";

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
export const PAGE_SIZE = 20;
export type PageResult<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};
const PROJECTS = "/api/projects";
const HOSTS = "/api/hosts";
const RELEASES = "/api/releases";

export const DELIVERY_API = {
  projects: PROJECTS,
  repositories: (projectId: number | string) => `${PROJECTS}/${projectId}/repositories`,
  repository: (projectId: number | string, repoId: number | string) =>
    `${PROJECTS}/${projectId}/repositories/${repoId}`,
  projectOptions: `${PROJECTS}/options`,
  project: (id: string | number) => `${PROJECTS}/${id}`,
  members: (id: number) => `${PROJECTS}/${id}/members`,
  applications: (id: number) => `${PROJECTS}/${id}/applications`,
  application: (projectId: string | number, id: string | number) =>
    `${PROJECTS}/${projectId}/applications/${id}`,
  pipeline: (projectId: number, applicationId: number) =>
    `${PROJECTS}/${projectId}/applications/${applicationId}/pipeline`,
  targets: (projectId: number, id: number) => `${PROJECTS}/${projectId}/applications/${id}/targets`,
  target: (projectId: string | number, applicationId: number, targetId: string) =>
    `${PROJECTS}/${projectId}/applications/${applicationId}/targets/${targetId}`,
  hosts: HOSTS,
  hostOptions: `${HOSTS}/options`,
  host: (id: string | number) => `${HOSTS}/${id}`,
  hostPorts: (id: string | number) => `${HOSTS}/${id}/ports`,
  aliyun: (id: string | number) => `${HOSTS}/${id}/aliyun`,
  check: (id: number) => `${HOSTS}/${id}/check`,
  releases: RELEASES,
  release: (id: string) => `${RELEASES}/${id}`,
  deploy: (id: string) => `${RELEASES}/targets/${id}`,
  rollback: (id: string) => `${RELEASES}/${id}/rollback`,
  output: (id: string) => `${RELEASES}/${id}/output`,
} as const;

export type EnvironmentKind = (typeof ENVIRONMENT)[keyof typeof ENVIRONMENT];
export function applicationSearch(search: Record<string, unknown>): {
  environment?: EnvironmentKind;
} {
  const environment = search.environment;
  return {
    environment:
      environment === ENVIRONMENT.TEST || environment === ENVIRONMENT.PRODUCTION
        ? environment
        : undefined,
  };
}
type ReleaseSearch = ReturnType<typeof listSearch> & {
  projectId?: number;
  applicationId?: number;
  kind?: EnvironmentKind;
};

export function releaseSearch(search: Record<string, unknown>): ReleaseSearch {
  const id = (value: unknown) => {
    const text = typeof value === "number" || typeof value === "string" ? String(value) : "";
    const number = Number(text);
    return /^[1-9][0-9]*$/.test(text) && Number.isSafeInteger(number) ? number : undefined;
  };
  const projectId = id(search.projectId);
  return {
    ...listSearch(search),
    projectId,
    applicationId: projectId ? id(search.applicationId) : undefined,
    kind:
      search.kind === ENVIRONMENT.TEST || search.kind === ENVIRONMENT.PRODUCTION
        ? search.kind
        : undefined,
  };
}
export type Status = (typeof RELEASE_STATUS)[keyof typeof RELEASE_STATUS];
export type Project = { id: number; name: string; slug: string };
export type ProjectOption = { id: number; name: string };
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
  entryLocked: boolean;
};
export type HostPortInventory = {
  checkedAt: string;
  available: number[];
  reserved: {
    id: string;
    projectName: string;
    applicationName: string;
    kind: EnvironmentKind;
    port: number;
    address: string;
  }[];
  ports: {
    port: number;
    endPort: number;
    address: string;
    protocol: string;
    service: string | null;
    source: "socket" | "docker";
  }[];
};
type WithTargets = { targets: Target[]; environments: Environment[] };
export type ProjectPipeline = {
  id: string;
  name: string;
  branch: string;
  enabled: boolean;
  applicationId: number;
  targetId: string;
  repositoryId: number;
  repository: string;
};
export type ProjectDetail = Project &
  WithTargets & {
    applications: Application[];
    members: (AvatarIdentity & { active: boolean })[];
    pipelines: ProjectPipeline[];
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
export type HostOption = { id: number; name: string; address: string };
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
  actorId: number;
  actorAvatarVersion: string | null;
  kind: EnvironmentKind;
  projectId: number;
  applicationId: number;
  projectName: string;
  applicationName: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  rollbackOf: string | null;
  buildId: string | null;
  repository: string | null;
  branch: string | null;
  commitSha: string | null;
  pipelineName: string | null;
  current: boolean | null;
};
export type ReleaseDetail = Release & {
  repositoryId: number | null;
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

export function withQuery(path: string, query: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  return search.size ? `${path}?${search}` : path;
}

type PagedOptions<T> = {
  route: typeof ROUTE.ACCOUNTS | typeof ROUTE.HOSTS | typeof ROUTE.PROJECTS | typeof ROUTE.RELEASES;
  scope?: readonly unknown[];
  query?: Record<string, string | number | undefined>;
  polling?: { every: number; when: (data: PageResult<T>) => boolean };
};

/** Reads one page of a list. A page emptied by removals falls back to the last page that still has rows. */
export function usePagedQuery<T>(
  path: string,
  { route, scope = DELIVERY_QUERY, query, polling }: PagedOptions<T>,
) {
  const page = useSearch({ strict: false, select: (search) => search.page ?? 1 });
  const navigate = useNavigate();
  const setPage = useCallback(
    (nextPage: number) => {
      void navigate({
        to: route,
        search: (search) => ({ ...search, page: nextPage > 1 ? nextPage : undefined }),
        replace: true,
      });
    },
    [navigate, route],
  );
  const key = withQuery(path, { ...query, page, pageSize: PAGE_SIZE });
  const result = useQuery({
    ...queryOptions({
      queryKey: [...scope, key],
      queryFn: ({ signal }) => readApi<PageResult<T>>(key, signal),
      retry: false,
    }),
    refetchInterval: polling
      ? (state) => (state.state.data && polling.when(state.state.data) ? polling.every : false)
      : undefined,
  });
  useEffect(() => {
    const data = result.data;
    if (!data || data.items.length > 0) return;
    const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
    if (page > lastPage) setPage(lastPage);
  }, [page, result.data, setPage]);
  return { ...result, page, setPage };
}
