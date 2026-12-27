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
import { StatusPage } from "@/features/system-status/status-page";
import { queryClient } from "@/lib/query-client";
import { ROUTE } from "@/routes";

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
  beforeLoad: ({ context }) => {
    if (context.user.role !== ROLE.ADMIN) throw redirect({ to: ROUTE.STATUS, replace: true });
  },
  component: lazyRouteComponent(() => import("@/features/auth/accounts-page"), "AccountsPage"),
});

const projectsRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.PROJECTS,
  component: lazyRouteComponent(() => import("@/features/delivery/projects-page"), "ProjectsPage"),
});
const projectRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.PROJECT,
  component: lazyRouteComponent(() => import("@/features/delivery/projects-page"), "ProjectPage"),
});
const applicationRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.APPLICATION,
  component: lazyRouteComponent(
    () => import("@/features/delivery/projects-page"),
    "ApplicationPage",
  ),
});
const hostsRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.HOSTS,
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
  component: lazyRouteComponent(() => import("@/features/delivery/releases-page"), "ReleasesPage"),
});
const releaseRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: ROUTE.RELEASE,
  component: lazyRouteComponent(() => import("@/features/delivery/releases-page"), "ReleasePage"),
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    indexRoute,
    loginRoute,
    workspaceRoute.addChildren([
      statusRoute,
      accountsRoute,
      projectsRoute,
      projectRoute,
      applicationRoute,
      hostsRoute,
      hostRoute,
      releasesRoute,
      releaseRoute,
    ]),
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
