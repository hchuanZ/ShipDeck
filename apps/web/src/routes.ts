export const ROUTE = {
  HOME: "/",
  LOGIN: "/login",
  STATUS: "/status",
  ACCOUNTS: "/users",
  PROJECTS: "/projects",
  PROJECT: "/projects/$projectId",
  APPLICATION: "/projects/$projectId/applications/$applicationId",
  HOSTS: "/hosts",
  HOST: "/hosts/$hostId",
  RELEASES: "/releases",
  RELEASE: "/releases/$releaseId",
} as const;
