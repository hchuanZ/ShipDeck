import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { REPOSITORY_TAB, ROUTE } from "@/routes";

export function RepositoryCommitLink({
  projectId,
  repositoryId,
  branch,
  sha,
  label,
  origin,
  className,
}: {
  projectId: number | string;
  repositoryId: number | null;
  branch: string | null;
  sha: string;
  label: string;
  origin: string;
  className?: string;
}) {
  if (repositoryId === null) return <code title={sha}>{label}</code>;
  return (
    <Link
      to={ROUTE.REPOSITORY}
      params={{ projectId: String(projectId), repositoryId: String(repositoryId) }}
      search={{ tab: REPOSITORY_TAB.COMMITS, branch: branch ?? undefined, commit: sha }}
      state={{ shipdeckBackLabel: origin }}
      title={`查看提交差异 ${sha}`}
      className={cn(
        "rounded-sm font-mono underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
    >
      {label}
    </Link>
  );
}
