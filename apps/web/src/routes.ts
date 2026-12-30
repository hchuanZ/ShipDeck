export const ROUTE = {
  HOME: "/",
  LOGIN: "/login",
  STATUS: "/status",
  ACCOUNTS: "/users",
  GIT_CREDENTIALS: "/git-credentials",
  MANUAL: "/manual",
  PROJECTS: "/projects",
  PROJECT: "/projects/$projectId",
  REPOSITORY: "/projects/$projectId/repositories/$repositoryId",
  APPLICATION: "/projects/$projectId/applications/$applicationId",
  HOSTS: "/hosts",
  HOST: "/hosts/$hostId",
  RELEASES: "/releases",
  RELEASE: "/releases/$releaseId",
} as const;

export const MANUAL_CHAPTER = {
  START: "start",
  PROJECTS: "projects",
  GIT: "git",
  PIPELINES: "pipelines",
  HOSTS: "hosts",
  RELEASES: "releases",
  TROUBLESHOOTING: "troubleshooting",
} as const;

export type ManualChapter = (typeof MANUAL_CHAPTER)[keyof typeof MANUAL_CHAPTER];

export function manualSearch(search: Record<string, unknown>): { chapter?: ManualChapter } {
  return { chapter: Object.values(MANUAL_CHAPTER).find((chapter) => chapter === search.chapter) };
}

export const PROJECT_TAB = {
  APPLICATIONS: "applications",
  REPOSITORIES: "repositories",
  MEMBERS: "members",
} as const;

export const REPOSITORY_TAB = {
  CODE: "code",
  COMMITS: "commits",
  MERGE_REQUESTS: "merge-requests",
  PIPELINES: "pipelines",
} as const;

export const NEW_MERGE_REQUEST = "new";
type RepositoryTab = (typeof REPOSITORY_TAB)[keyof typeof REPOSITORY_TAB];
export type RepositorySearch = {
  tab?: RepositoryTab;
  branch?: string;
  path?: string;
  page?: number;
  commit?: string;
  mr?: number | typeof NEW_MERGE_REQUEST;
  mrPage?: number;
  pipeline?: string;
};

export const applicationRouteId = `/workspace${ROUTE.APPLICATION}` as const;
export const repositoryRouteId = `/workspace${ROUTE.REPOSITORY}` as const;
const PIPELINE_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function repositorySearch(search: Record<string, unknown>): RepositorySearch {
  const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  return {
    tab: Object.values(REPOSITORY_TAB).find((tab) => tab === search.tab),
    branch: text(search.branch),
    path: text(search.path),
    page: listSearch(search).page,
    commit: text(search.commit),
    mr:
      search.mr === NEW_MERGE_REQUEST
        ? NEW_MERGE_REQUEST
        : typeof search.mr === "number" && Number.isSafeInteger(search.mr) && search.mr > 0
          ? search.mr
          : undefined,
    mrPage: listSearch({ page: search.mrPage }).page,
    pipeline:
      typeof search.pipeline === "string" && PIPELINE_ID.test(search.pipeline)
        ? search.pipeline
        : undefined,
  };
}

export function listSearch(search: Record<string, unknown>): { page?: number } {
  const { page } = search;
  return {
    page: typeof page === "number" && Number.isSafeInteger(page) && page > 1 ? page : undefined,
  };
}
