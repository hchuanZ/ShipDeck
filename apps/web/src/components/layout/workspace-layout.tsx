import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import {
  Activity,
  BookOpen,
  FolderKanban,
  History,
  KeyRound,
  LogOut,
  Server,
  Users,
} from "lucide-react";
import { useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { type CurrentUser, ROLE, sessionQuery, signOut } from "@/features/auth/auth-api";
import { AvatarDialog } from "@/features/auth/avatar-dialog";
import { ROUTE } from "@/routes";

const navLinkClass =
  "flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none md:min-h-10 md:gap-3 data-[status=active]:bg-accent data-[status=active]:text-accent-foreground";

export function WorkspaceLayout({ user: initialUser }: { user: CurrentUser }) {
  const user = useQuery(sessionQuery).data ?? initialUser;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  async function handleSignOut() {
    setLogoutError(false);
    setPending(true);
    try {
      await signOut();
      queryClient.clear();
      queryClient.setQueryData(sessionQuery.queryKey, null);
      await navigate({ to: ROUTE.LOGIN, replace: true });
    } catch {
      setLogoutError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[var(--workspace-sidebar-width)_minmax(0,1fr)]">
      <aside className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-3 md:sticky md:top-0 md:h-dvh md:self-start md:overflow-y-auto md:flex-col md:items-stretch md:justify-start md:gap-0 md:border-r md:border-b-0 md:px-0 md:py-0">
        <div className="basis-full md:basis-auto md:px-6 md:py-7">
          <BrandMark subtitle />
        </div>
        <nav aria-label="主导航" className="flex flex-wrap gap-1 md:flex-col md:px-4">
          <Link to={ROUTE.STATUS} activeOptions={{ exact: true }} className={navLinkClass}>
            <Activity className="size-4" aria-hidden="true" />
            服务状态
          </Link>
          <Link to={ROUTE.PROJECTS} className={navLinkClass}>
            <FolderKanban className="size-4" aria-hidden="true" />
            项目
          </Link>
          {user.role === ROLE.ADMIN && (
            <Link to={ROUTE.HOSTS} className={navLinkClass}>
              <Server className="size-4" aria-hidden="true" />
              资源
            </Link>
          )}
          <Link to={ROUTE.RELEASES} className={navLinkClass}>
            <History className="size-4" aria-hidden="true" />
            发布记录
          </Link>
          <Link to={ROUTE.GIT_CREDENTIALS} className={navLinkClass}>
            <KeyRound className="size-4" aria-hidden="true" />
            Git 凭据
          </Link>
          {user.role === ROLE.ADMIN && (
            <Link to={ROUTE.ACCOUNTS} activeOptions={{ exact: true }} className={navLinkClass}>
              <Users className="size-4" aria-hidden="true" />
              账号管理
            </Link>
          )}
          <Link to={ROUTE.MANUAL} className={navLinkClass}>
            <BookOpen className="size-4" aria-hidden="true" />
            操作手册
          </Link>
        </nav>
        <div className="flex min-w-0 items-center justify-between gap-2 md:mt-auto md:border-t md:border-border md:p-4">
          <AvatarDialog user={user} />
          <Button
            variant="ghost"
            size="icon"
            aria-label="退出登录"
            title="退出登录"
            disabled={pending}
            className="size-11 shrink-0 text-muted-foreground md:size-9"
            onClick={() => void handleSignOut()}
          >
            <LogOut aria-hidden="true" />
          </Button>
        </div>
        {logoutError && (
          <p className="px-4 text-xs text-status-error md:pb-4" role="alert">
            退出失败，请重试。
          </p>
        )}
      </aside>

      <main className="min-w-0">
        <div className="mx-auto w-full max-w-(--workspace-content-width) px-4 py-8 sm:px-8 md:py-16">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
