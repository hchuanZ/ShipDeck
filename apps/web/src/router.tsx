import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Link,
  redirect,
} from "@tanstack/react-router";
import { WorkspaceLayout } from "@/components/layout/workspace-layout";
import { ROLE, sessionQuery } from "@/features/auth/auth-api";
import { LoginPage } from "@/features/auth/login-page";
import { applicationSearch, releaseSearch } from "@/features/delivery/delivery-api";
import { StatusPage } from "@/features/system-status/status-page";
import { queryClient } from "@/lib/query-client";
import { listSearch, manualSearch, PROJECT_TAB, repositorySearch, ROUTE } from "@/routes";

const rootRoute = createRootRoute({
  notFoundComponent: () => (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">页面不存在</h1>
      <Link
        to={ROUTE.STATUS}
        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        返回服务状态
      </Link>
    </section>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: ROUTE.HOME,
  beforeLoad: () => {
    throw redirect({ to: ROUTE.STATUS, replace: true });
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: ROUTE.LOGIN,
  beforeLoad: async () => {
    if (await queryClient.fetchQuery(sessionQuery)) {
      throw redirect({ to: ROUTE.STATUS, replace: true });
    }
  },
  component: LoginPage,
});

const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "workspace",
  beforeLoad: async () => {
    const user = await queryClient.fetchQuery(sessionQuery);
    if (!user) throw redirect({ to: ROUTE.LOGIN, replace: true });
    return { user };
  },
  component: WorkspaceRouteView,
});

function WorkspaceRouteView() {
  const { user } = workspaceRoute.useRouteContext();
  return <WorkspaceLayout user={user} />;
}

const statusRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.STATUS,
  component: StatusPage,
});

const accountsRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.ACCOUNTS,
  validateSearch: listSearch,
  beforeLoad: ({ context }) => {
    if (context.user.role !== ROLE.ADMIN) throw redirect({ to: ROUTE.STATUS, replace: true });
  },
  component: lazyRouteComponent(() => import("@/features/auth/accounts-page"), "AccountsPage"),
});

const gitCredentialsRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.GIT_CREDENTIALS,
  component: lazyRouteComponent(
    () => import("@/features/auth/git-credentials-page"),
    "GitCredentialsPage",
  ),
});

const manualRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.MANUAL,
  validateSearch: manualSearch,
  component: lazyRouteComponent(() => import("@/features/manual/manual-page"), "ManualPage"),
});

const projectsRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.PROJECTS,
  validateSearch: listSearch,
  component: lazyRouteComponent(() => import("@/features/delivery/projects-page"), "ProjectsPage"),
});
const projectRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.PROJECT,
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: typeof PROJECT_TAB.MEMBERS | typeof PROJECT_TAB.REPOSITORIES } => ({
    tab:
      search.tab === PROJECT_TAB.MEMBERS || search.tab === PROJECT_TAB.REPOSITORIES
        ? search.tab
        : undefined,
  }),
  component: lazyRouteComponent(() => import("@/features/delivery/projects-page"), "ProjectPage"),
});
const repositoryRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.REPOSITORY,
  validateSearch: repositorySearch,
  component: lazyRouteComponent(
    () => import("@/features/delivery/repositories-page"),
    "RepositoryPage",
  ),
});
const applicationRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.APPLICATION,
  validateSearch: applicationSearch,
  component: lazyRouteComponent(
    () => import("@/features/delivery/projects-page"),
    "ApplicationPage",
  ),
});
const hostsRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.HOSTS,
  validateSearch: listSearch,
  beforeLoad: ({ context }) => {
    if (context.user.role !== ROLE.ADMIN) throw redirect({ to: ROUTE.STATUS, replace: true });
  },
  component: lazyRouteComponent(() => import("@/features/delivery/hosts-page"), "HostsPage"),
});
const hostRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.HOST,
  beforeLoad: ({ context }) => {
    if (context.user.role !== ROLE.ADMIN) throw redirect({ to: ROUTE.STATUS, replace: true });
  },
  component: lazyRouteComponent(() => import("@/features/delivery/hosts-page"), "HostPage"),
});
const releasesRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.RELEASES,
  validateSearch: releaseSearch,
  component: lazyRouteComponent(() => import("@/features/delivery/releases-page"), "ReleasesPage"),
});
const releaseRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.RELEASE,
  component: lazyRouteComponent(() => import("@/features/delivery/releases-page"), "ReleasePage"),
});

export const router = createRouter({
  scrollRestoration: true,
  routeTree: rootRoute.addChildren([
    indexRoute,
    loginRoute,
    workspaceRoute.addChildren([
      statusRoute,
      accountsRoute,
      gitCredentialsRoute,
      manualRoute,
      projectsRoute,
      projectRoute,
      repositoryRoute,
      applicationRoute,
      hostsRoute,
      hostRoute,
      releasesRoute,
      releaseRoute,
    ]),
  ]),
});

declare module "@tanstack/react-router" {
  interface HistoryState {
    shipdeckBackLabel?: string;
  }

  interface Register {
    router: typeof router;
  }
}
