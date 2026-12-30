import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowLeft, Check, ChevronDown, ChevronRight, File, Folder, GitBranch } from "lucide-react";
import { type ReactNode, useDeferredValue, useState } from "react";
import { ManagementDialog, managementDate } from "@/components/management-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { REPOSITORY_TAB, repositoryRouteId, ROUTE } from "@/routes";
import { deliveryQuery, withQuery } from "./delivery-api";
import { LoadError, Loading } from "./delivery-ui";
import { EmptyRepositorySetup } from "./repository-git-setup";

const BROWSE = { BRANCHES: "branches", FILES: "files", COMMITS: "commits", DIFF: "diff" } as const;
const PREVIEW = { TEXT: "text", LARGE: "large" } as const;
const DIRECTORY = "dir";
const SHA_LABEL_LENGTH = 8;
const box = "min-w-0 rounded-panel border border-border bg-card";
const textLink =
  "rounded-sm font-medium hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring";
const shortSha = (sha: string) => sha.slice(0, SHA_LABEL_LENGTH);
const browsePath = (path: string, resource: (typeof BROWSE)[keyof typeof BROWSE]) =>
  `${path}/browse/${resource}`;

type Page<T> = { page: number; total: number | null; hasNext: boolean; items: T[] };
type Branches = Page<string> & { defaultBranch: string; empty: boolean };
type Entry = { name: string; path: string; type: string; size: number };
type Files =
  | { kind: "empty" }
  | { kind: "directory"; entries: Entry[] }
  | { kind: "file"; entry: Entry; preview: string; text?: string };
type Commit = { sha: string; message: string; author: string; date: string; parents: string[] };
type Diff = { commit: Commit; text: string; truncated: boolean };

function Empty({ children }: { children: ReactNode }) {
  return <p className={`${box} px-5 py-10 text-center text-muted-foreground`}>{children}</p>;
}

export function ReadPagination({
  page,
  total,
  hasNext,
  onPage,
}: Omit<Page<unknown>, "items"> & { onPage: (page: number) => void }) {
  if (page === 1 && !hasNext) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2">
      <p className="text-xs whitespace-nowrap text-muted-foreground">
        第 {page} 页{total === null ? "" : ` · 共 ${total} 条`}
      </p>
      <Pagination className="w-auto">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious disabled={page === 1} onClick={() => onPage(page - 1)} />
          </PaginationItem>
          <PaginationItem>
            <PaginationNext disabled={!hasNext} onClick={() => onPage(page + 1)} />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
}

function BranchList({
  path,
  selected,
  onSelect,
}: {
  path: string;
  selected?: string;
  onSelect: (branch: string) => void;
}) {
  const [query, setQuery] = useState({ q: "", page: 1 });
  const deferred = useDeferredValue(query);
  const list = useQuery(
    deliveryQuery<Branches>(
      withQuery(path, {
        q: deferred.q.trim(),
        page: deferred.page > 1 ? deferred.page : undefined,
      }),
    ),
  );
  return (
    <div className="space-y-3">
      <Input
        aria-label="搜索分支"
        placeholder="搜索分支名称"
        value={query.q}
        onChange={(event) => setQuery({ q: event.target.value, page: 1 })}
      />
      {list.isPending && <Loading />}
      <LoadError error={list.error} onRetry={() => void list.refetch()} />
      {list.data && (
        <div className="overflow-hidden rounded-lg border border-border">
          {list.data.items.length ? (
            <ul className="max-h-72 overflow-y-auto p-1" aria-label="可用分支">
              {list.data.items.map((name) => (
                <li key={name}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-8 w-full justify-start text-left"
                    onClick={() => onSelect(name)}
                  >
                    <GitBranch aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-mono" title={name}>
                      {name}
                    </span>
                    {name === list.data.defaultBranch && (
                      <span className="text-xs text-muted-foreground">默认</span>
                    )}
                    {name === (selected ?? list.data.defaultBranch) && (
                      <Check aria-label="当前分支" />
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-muted-foreground">
              {list.data.empty ? "仓库还没有分支。" : "没有匹配的分支。"}
            </p>
          )}
          <ReadPagination {...list.data} onPage={(page) => setQuery({ q: query.q, page })} />
        </div>
      )}
    </div>
  );
}

export const repositoryBranches = (path: string) =>
  deliveryQuery<Branches>(browsePath(path, BROWSE.BRANCHES));

export function BranchPicker({
  path,
  selected,
  label,
  title,
  onSelect,
}: {
  path: string;
  selected?: string;
  label: string;
  title: string;
  onSelect: (branch: string) => void;
}) {
  return (
    <ManagementDialog
      title={title}
      description="可按名称搜索仓库分支。"
      trigger={
        <Button
          type="button"
          variant="outline"
          aria-label={`${title}，当前 ${label}`}
          className="max-w-72"
        >
          <GitBranch aria-hidden="true" />
          <span className="truncate font-mono" title={label}>
            {label}
          </span>
          <ChevronDown aria-hidden="true" />
        </Button>
      }
    >
      {(close) => (
        <BranchList
          path={browsePath(path, BROWSE.BRANCHES)}
          selected={selected}
          onSelect={(name) => {
            close();
            onSelect(name);
          }}
        />
      )}
    </ManagementDialog>
  );
}

export function RepositoryBranch({ path }: { path: string }) {
  const { branch } = useSearch({ from: repositoryRouteId });
  const navigate = useNavigate({ from: ROUTE.REPOSITORY });
  const info = useQuery(repositoryBranches(path));
  const selected = branch ?? info.data?.defaultBranch;
  return (
    <BranchPicker
      path={path}
      selected={selected}
      label={info.data?.empty ? "暂无分支" : (selected ?? "默认分支")}
      title="切换分支"
      onSelect={(name) => {
        if (name === selected) return;
        void navigate({
          search: (prev) => ({
            ...prev,
            branch: name,
            path: undefined,
            page: undefined,
            commit: undefined,
          }),
        });
      }}
    />
  );
}

function FileLink({ path, children }: { path?: string; children: ReactNode }) {
  return (
    <Link
      from={ROUTE.REPOSITORY}
      to="."
      search={(prev) => ({ ...prev, path })}
      className={textLink}
    >
      {children}
    </Link>
  );
}

function Breadcrumbs({ path }: { path?: string }) {
  const parts = path?.split("/") ?? [];
  return (
    <nav aria-label="仓库路径" className="min-w-0">
      <ol className="flex flex-wrap items-center gap-2 font-mono text-sm text-muted-foreground">
        <li>{path ? <FileLink>根目录</FileLink> : <span aria-current="page">根目录</span>}</li>
        {parts.map((part, index) => {
          const target = parts.slice(0, index + 1).join("/");
          return (
            <li key={target} className="flex min-w-0 items-center gap-2 break-all">
              <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
              {index === parts.length - 1 ? (
                <span aria-current="page" className="font-medium text-foreground">
                  {part}
                </span>
              ) : (
                <FileLink path={target}>{part}</FileLink>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function FilePreview({ file }: { file: Extract<Files, { kind: "file" }> }) {
  const source = file.text ?? "";
  const lineNumbers = source
    .split("\n")
    .slice(0, source.endsWith("\n") ? -1 : undefined)
    .map((_, index) => index + 1)
    .join("\n");
  return (
    <section aria-label={`文件 ${file.entry.name}`} className={box}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 className="min-w-0 font-mono font-medium break-all">{file.entry.name}</h2>
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {file.entry.size} B
        </span>
      </div>
      {file.preview === PREVIEW.TEXT && source ? (
        <div
          className="flex overflow-x-auto font-mono text-xs leading-6"
          tabIndex={0}
          role="region"
          aria-label="文件内容"
        >
          <pre
            aria-hidden="true"
            className="shrink-0 border-r border-border bg-muted/50 px-3 py-3 text-right text-muted-foreground select-none"
          >
            {lineNumbers}
          </pre>
          <pre className="px-4 py-3">
            <code>{source}</code>
          </pre>
        </div>
      ) : (
        <p className="px-4 py-8 text-center text-muted-foreground">
          {file.preview === PREVIEW.TEXT
            ? "此文件为空。"
            : file.preview === PREVIEW.LARGE
              ? "文件超过 128 KiB，请克隆仓库后查看。"
              : "此文件不支持文本预览，请克隆仓库后查看。"}
        </p>
      )}
    </section>
  );
}

function EmptyRepository({ path, cloneUrl }: { path: string; cloneUrl: string }) {
  const branches = useQuery(repositoryBranches(path));
  return (
    <>
      <EmptyRepositorySetup url={cloneUrl} branch={branches.data?.defaultBranch} />
      {branches.isPending && <Loading />}
      <LoadError error={branches.error} onRetry={() => void branches.refetch()} />
    </>
  );
}

export function RepositoryCode({ path, cloneUrl }: { path: string; cloneUrl?: string }) {
  const { branch, path: filePath } = useSearch({ from: repositoryRouteId });
  const result = useQuery(
    deliveryQuery<Files>(
      withQuery(browsePath(path, BROWSE.FILES), {
        branch,
        path: filePath,
      }),
    ),
  );
  if (result.data?.kind === "empty" && !result.isError) {
    return cloneUrl ? (
      <EmptyRepository path={path} cloneUrl={cloneUrl} />
    ) : (
      <Empty>仓库还没有提交。请联系管理员启用 ShipDeck 的 Git 克隆与推送。</Empty>
    );
  }
  return (
    <>
      <div className="flex min-h-8 items-center gap-4">
        <RepositoryBranch path={path} />
        <Breadcrumbs path={filePath} />
      </div>
      {result.isPending && <Loading />}
      <LoadError error={result.error} onRetry={() => void result.refetch()} />
      {result.data?.kind === "file" && <FilePreview file={result.data} />}
      {result.data?.kind === "directory" && (
        <div className="min-w-0">
          <Table aria-label="仓库文件">
            <TableHeader>
              <TableRow>
                <TableHead>名称</TableHead>
                <TableHead className="w-32 text-right">大小</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filePath && (
                <TableRow>
                  <TableCell colSpan={2}>
                    <FileLink path={filePath.split("/").slice(0, -1).join("/") || undefined}>
                      <span className="inline-flex items-center gap-2">
                        <ArrowLeft className="size-4" aria-hidden="true" /> 上一级目录
                      </span>
                    </FileLink>
                  </TableCell>
                </TableRow>
              )}
              {result.data.entries.map((entry) => {
                const Icon = entry.type === DIRECTORY ? Folder : File;
                return (
                  <TableRow key={entry.path}>
                    <TableCell className="whitespace-normal break-all">
                      <FileLink path={entry.path}>
                        <span className="inline-flex items-center gap-2 font-mono">
                          <Icon
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          {entry.name}
                        </span>
                      </FileLink>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-muted-foreground">
                      {entry.type === DIRECTORY ? "—" : `${entry.size} B`}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

const subject = (message: string) => message.split(/\r?\n/, 1)[0] || "无提交说明";

function CommitLink({
  sha,
  children,
  className = textLink,
}: {
  sha: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      from={ROUTE.REPOSITORY}
      to="."
      search={(prev) => ({ ...prev, commit: sha })}
      className={className}
      title={sha}
    >
      {children}
    </Link>
  );
}

export function RepositoryHistory({ path }: { path: string }) {
  const { branch, page, commit } = useSearch({ from: repositoryRouteId });
  return commit ? (
    <CommitDiff path={path} sha={commit} />
  ) : (
    <>
      <RepositoryBranch path={path} />
      <CommitList path={path} branch={branch} page={page} />
    </>
  );
}

function CommitList({ path, branch, page }: { path: string; branch?: string; page?: number }) {
  const navigate = useNavigate({ from: ROUTE.REPOSITORY });
  const list = useQuery(
    deliveryQuery<Page<Commit>>(
      withQuery(browsePath(path, BROWSE.COMMITS), {
        branch,
        page,
      }),
    ),
  );
  if (list.isPending) return <Loading />;
  if (list.isError) return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <div className="min-w-0">
      <Table aria-label="提交记录">
        <TableHeader>
          <TableRow>
            <TableHead>提交说明</TableHead>
            <TableHead className="w-36">作者</TableHead>
            <TableHead className="w-44">提交时间</TableHead>
            <TableHead className="w-28 text-right">提交 SHA</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {!list.data.items.length && (
            <TableRow>
              <TableCell colSpan={4} className="py-7 text-center text-muted-foreground">
                本页暂无提交。
              </TableCell>
            </TableRow>
          )}
          {list.data.items.map((row) => (
            <TableRow key={row.sha}>
              <TableCell className="whitespace-normal break-all">
                <CommitLink sha={row.sha}>{subject(row.message)}</CommitLink>
              </TableCell>
              <TableCell className="whitespace-normal break-all text-muted-foreground">
                {row.author}
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">
                {managementDate.format(new Date(row.date))}
              </TableCell>
              <TableCell className="text-right">
                <CommitLink
                  sha={row.sha}
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className: "font-mono",
                  })}
                >
                  {shortSha(row.sha)}
                </CommitLink>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ReadPagination
        {...list.data}
        onPage={(next) =>
          void navigate({
            search: (prev) => ({ ...prev, page: next > 1 ? next : undefined }),
          })
        }
      />
    </div>
  );
}

function diffFiles(text: string) {
  const files: { title: string; lines: { text: string; style?: string }[] }[] = [];
  let file: (typeof files)[number] | undefined;
  let inHunk = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git ")) {
      file = { title: line.split(" b/").at(-1) ?? line, lines: [] };
      files.push(file);
      inHunk = false;
      continue;
    }
    if (!file) {
      file = { title: "补丁", lines: [] };
      files.push(file);
    }
    if (line.startsWith("@@")) inHunk = true;
    if (!inHunk) {
      const name = /^(?:\+\+\+ b\/|rename to |copy to )(.+)$/.exec(line)?.[1];
      if (name) file.title = name;
    }
    file.lines.push({ text: line, style: inHunk ? diffStyle(line) : undefined });
  }
  return files;
}

function diffStyle(line: string) {
  if (line.startsWith("@@")) return "bg-muted text-muted-foreground";
  if (line.startsWith("+"))
    return "bg-emerald-50 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100";
  if (line.startsWith("-")) return "bg-red-50 text-red-950 dark:bg-red-950 dark:text-red-100";
  return undefined;
}

export function DiffPreview({ text, truncated }: Pick<Diff, "text" | "truncated">) {
  if (!text && !truncated) return <Empty>这次提交没有可显示的文件变更。</Empty>;
  const files = text ? diffFiles(text) : [];
  return (
    <div className="space-y-3">
      {truncated && (
        <p role="status" className="rounded-lg bg-muted px-4 py-3 text-muted-foreground">
          Diff 仅展示前 256 KiB 或 3,000 行，完整变更可在克隆后用 Git 查看。
        </p>
      )}
      {files.length > 1 && (
        <Select
          onValueChange={(value) => {
            if (typeof value === "string") document.getElementById(value)?.focus();
          }}
        >
          <SelectTrigger aria-label="跳到文件" className="w-80 font-mono">
            <SelectValue placeholder="跳到文件" />
          </SelectTrigger>
          <SelectContent>
            {files.map((file, index) => (
              <SelectItem key={index} value={`diff-file-${index}`}>
                {file.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {files.map((file, index) => (
        <section
          key={index}
          id={`diff-file-${index}`}
          tabIndex={-1}
          className={cn(box, "scroll-mt-4 focus:outline-2 focus:outline-ring")}
          aria-labelledby={`diff-title-${index}`}
        >
          <h3
            id={`diff-title-${index}`}
            className="border-b border-border px-4 py-2.5 font-mono text-xs font-medium break-all"
          >
            {file.title}
          </h3>
          <div
            className="overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label={`${file.title} 的变更`}
          >
            <pre className="w-max min-w-full font-mono text-xs leading-6">
              <code>
                {file.lines.map((line, lineIndex) => (
                  <span key={lineIndex} className={cn("block min-h-6 px-4", line.style)}>
                    {line.text}
                    {"\n"}
                  </span>
                ))}
              </code>
            </pre>
          </div>
        </section>
      ))}
    </div>
  );
}

function CommitDiff({ path, sha }: { path: string; sha: string }) {
  const diff = useQuery(deliveryQuery<Diff>(withQuery(browsePath(path, BROWSE.DIFF), { sha })));
  const row = diff.data?.commit;
  return (
    <>
      <Link
        from={ROUTE.REPOSITORY}
        to="."
        search={(prev) => ({ ...prev, tab: REPOSITORY_TAB.COMMITS, commit: undefined })}
        className={buttonVariants({ variant: "ghost" })}
      >
        <ArrowLeft aria-hidden="true" /> 返回提交记录
      </Link>
      {diff.isPending && <Loading />}
      <LoadError error={diff.error} onRetry={() => void diff.refetch()} />
      {row && diff.data && (
        <>
          <section className={`${box} space-y-2 p-4`}>
            <h2 className="text-lg font-semibold break-words">{subject(row.message)}</h2>
            {row.message.trimEnd() !== subject(row.message) && (
              <p className="text-muted-foreground whitespace-pre-wrap break-words">
                {row.message.trimEnd().split("\n").slice(1).join("\n").trim()}
              </p>
            )}
            <p className="text-muted-foreground">
              {row.author} · {managementDate.format(new Date(row.date))}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
              <code className="break-all">提交 {row.sha}</code>
              {row.parents.length ? (
                <span className="flex flex-wrap gap-2 text-muted-foreground">
                  父提交{" "}
                  {row.parents.map((parent) => (
                    <CommitLink key={parent} sha={parent}>
                      <code>{shortSha(parent)}</code>
                    </CommitLink>
                  ))}
                </span>
              ) : (
                <span className="text-muted-foreground">初始提交</span>
              )}
            </div>
          </section>
          <DiffPreview {...diff.data} />
        </>
      )}
    </>
  );
}
