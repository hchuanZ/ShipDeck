import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ExternalLink, GitMerge, Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { CancelDialog, ManagementDialog, managementDate } from "@/components/management-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { writeApi } from "@/features/auth/auth-api";
import {
  NEW_MERGE_REQUEST,
  REPOSITORY_TAB,
  ROUTE,
  type RepositorySearch,
  repositoryRouteId,
} from "@/routes";
import { deliveryQuery, withQuery } from "./delivery-api";
import { DeliveryForm, Field, LoadError, Loading } from "./delivery-ui";
import {
  BranchPicker,
  DiffPreview,
  ReadPagination,
  repositoryBranches,
} from "./repository-browser";

const MR = { OPEN: "open", MERGED: "merged", CLOSED: "closed" } as const;
const MR_ENDPOINT = "merge-requests";
const FORM = { TITLE: "title", DESCRIPTION: "description" } as const;
const TITLE_MAX_LENGTH = 200;
const DESCRIPTION_MAX_LENGTH = 20_000;
const stateLabel = { [MR.OPEN]: "待合并", [MR.MERGED]: "已合并", [MR.CLOSED]: "已关闭" };
const surface = "min-w-0 rounded-panel border border-border bg-card";
const textLink =
  "rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring";

type Changes = { text: string; truncated: boolean };
type ReviewedRefs = { sourceSha: string; targetSha: string };
type MergeRequest = ReviewedRefs & {
  number: number;
  title: string;
  description: string;
  state: (typeof MR)[keyof typeof MR];
  draft: boolean;
  mergeable: boolean;
  source: string;
  target: string;
  author: string | null;
  updatedAt: string;
  mergeSha: string | null;
};
type MergeRequestPage = {
  items: MergeRequest[];
  page: number;
  total: number | null;
  hasNext: boolean;
  canWrite: boolean;
};
type MergeRequestDetail = MergeRequest & Changes & { canMerge: boolean };

function BranchDirection({ source, target }: Pick<MergeRequest, "source" | "target">) {
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs">
      <code className="break-all">{source}</code>
      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="合入" />
      <code className="break-all">{target}</code>
    </span>
  );
}

function MergeRequestState({ row }: { row: MergeRequest }) {
  return (
    <Badge variant="secondary">
      {row.draft && row.state === MR.OPEN ? "草稿" : stateLabel[row.state]}
    </Badge>
  );
}

const listSearch = (prev: RepositorySearch): RepositorySearch => ({
  ...prev,
  mr: undefined,
  tab: REPOSITORY_TAB.MERGE_REQUESTS,
});

function BackToRequests() {
  return (
    <Link
      from={ROUTE.REPOSITORY}
      to="."
      search={listSearch}
      className={buttonVariants({ variant: "ghost" })}
    >
      <ArrowLeft aria-hidden="true" /> 返回合并请求
    </Link>
  );
}

export function MergeRequests({ path, repoUrl }: { path: string; repoUrl: string | null }) {
  const { mr } = useSearch({ from: repositoryRouteId });
  const endpoint = `${path}/${MR_ENDPOINT}`;
  if (mr === NEW_MERGE_REQUEST) return <NewMergeRequest path={path} endpoint={endpoint} />;
  if (mr !== undefined)
    return <MergeRequestView endpoint={`${endpoint}/${mr}`} repoUrl={repoUrl} />;
  return <MergeRequestList endpoint={endpoint} />;
}

function MergeRequestList({ endpoint }: { endpoint: string }) {
  const { mrPage } = useSearch({ from: repositoryRouteId });
  const navigate = useNavigate({ from: ROUTE.REPOSITORY });
  const list = useQuery(deliveryQuery<MergeRequestPage>(withQuery(endpoint, { page: mrPage })));
  if (list.isPending) return <Loading />;
  if (list.isError) return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">合并请求</h2>
        {list.data.canWrite ? (
          <Link
            from={ROUTE.REPOSITORY}
            to="."
            search={(prev) => ({ ...prev, mr: NEW_MERGE_REQUEST })}
            className={buttonVariants()}
          >
            <Plus aria-hidden="true" /> 新建合并请求
          </Link>
        ) : (
          <p className="text-muted-foreground">请先配置 Gitea 写入凭据。</p>
        )}
      </div>
      <Table aria-label="合并请求列表">
        <TableHeader>
          <TableRow>
            <TableHead>标题</TableHead>
            <TableHead>源分支 → 目标分支</TableHead>
            <TableHead>状态</TableHead>
            <TableHead className="w-44">更新时间</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {!list.data.items.length && (
            <TableRow>
              <TableCell colSpan={4} className="py-7 text-center text-muted-foreground">
                本页暂无合并请求。
              </TableCell>
            </TableRow>
          )}
          {list.data.items.map((row) => (
            <TableRow key={row.number}>
              <TableCell className="whitespace-normal break-words">
                <Link
                  from={ROUTE.REPOSITORY}
                  to="."
                  search={(prev) => ({ ...prev, mr: row.number })}
                  className={textLink}
                >
                  <span className="mr-2 font-mono text-xs text-muted-foreground">
                    #{row.number}
                  </span>
                  {row.title}
                </Link>
              </TableCell>
              <TableCell className="whitespace-normal">
                <BranchDirection {...row} />
              </TableCell>
              <TableCell>
                <MergeRequestState row={row} />
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">
                {managementDate.format(new Date(row.updatedAt))}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ReadPagination
        {...list.data}
        onPage={(page) =>
          void navigate({
            search: (prev) => ({ ...prev, mrPage: page > 1 ? page : undefined }),
          })
        }
      />
    </>
  );
}

function NewMergeRequest({ path, endpoint }: { path: string; endpoint: string }) {
  const branches = useQuery(repositoryBranches(path));
  const navigate = useNavigate({ from: ROUTE.REPOSITORY });
  const [source, setSource] = useState("");
  const [selectedTarget, setTarget] = useState("");
  const target =
    selectedTarget || (branches.data?.empty ? "" : (branches.data?.defaultBranch ?? ""));
  const sameBranch = source !== "" && source === target;
  const comparing = Boolean(source && target && !sameBranch);
  const diff = useQuery({
    ...deliveryQuery<Changes & ReviewedRefs>(withQuery(`${endpoint}/compare`, { source, target })),
    enabled: comparing,
  });
  const preview = comparing && !diff.isError ? diff.data : undefined;
  const hasChanges = Boolean(preview && (preview.text || preview.truncated));
  return (
    <>
      <BackToRequests />
      <section className={`${surface} space-y-4 p-5`} aria-labelledby="new-merge-request">
        <h2 id="new-merge-request" className="text-lg font-semibold">
          新建合并请求
        </h2>
        <LoadError error={branches.error} onRetry={() => void branches.refetch()} />
        <DeliveryForm
          submit="创建合并请求"
          disabled={!hasChanges || diff.isFetching}
          action={async (fields) => {
            if (!preview || !hasChanges) throw new Error("请先比较两个分支的差异。");
            const { number } = await writeApi<{ number: number }>(endpoint, {
              ...fields,
              source,
              target,
              sourceSha: preview.sourceSha,
              targetSha: preview.targetSha,
            });
            await navigate({ search: (prev) => ({ ...prev, mr: number }), replace: true });
          }}
        >
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <p className="font-medium">源分支</p>
              <BranchPicker
                path={path}
                selected={source}
                label={source || "请选择分支"}
                title="选择源分支"
                onSelect={setSource}
              />
            </div>
            <ArrowRight className="mb-2 size-4 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-1.5">
              <p className="font-medium">目标分支</p>
              <BranchPicker
                path={path}
                selected={target}
                label={target || "请选择分支"}
                title="选择目标分支"
                onSelect={setTarget}
              />
            </div>
          </div>
          {sameBranch && (
            <p role="alert" className="text-destructive">
              源分支与目标分支必须不同。
            </p>
          )}
          <Field
            id="mr-title"
            name={FORM.TITLE}
            label="标题"
            maxLength={TITLE_MAX_LENGTH}
            required
          />
          <div className="space-y-1.5">
            <label htmlFor="mr-description" className="block font-medium">
              描述 <span className="font-normal text-muted-foreground">（可选）</span>
            </label>
            <Textarea
              id="mr-description"
              name={FORM.DESCRIPTION}
              rows={3}
              maxLength={DESCRIPTION_MAX_LENGTH}
            />
          </div>
          {comparing && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-medium">分支差异</h3>
                <Button
                  type="button"
                  variant="outline"
                  disabled={diff.isFetching}
                  onClick={() => void diff.refetch()}
                >
                  <RefreshCw aria-hidden="true" /> 刷新差异
                </Button>
              </div>
              {diff.isPending && <Loading />}
              <LoadError error={diff.error} onRetry={() => void diff.refetch()} />
              {preview &&
                (hasChanges ? (
                  <div
                    role="region"
                    aria-label="分支差异预览"
                    tabIndex={0}
                    className="max-h-96 min-w-0 overflow-y-auto rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <DiffPreview {...preview} />
                  </div>
                ) : (
                  <p className="rounded-lg bg-muted px-4 py-3 text-muted-foreground">
                    这两个分支之间没有可合入的变更。
                  </p>
                ))}
            </div>
          )}
        </DeliveryForm>
      </section>
    </>
  );
}

function GiteaReview({ repoUrl, number }: { repoUrl: string; number: number }) {
  const login = new URL("../../user/login", `${repoUrl}/`).toString();
  return (
    <ManagementDialog
      title="在 Gitea 评审"
      description="需要行内评论或审批时，请使用有仓库权限的 Gitea 账号登录。"
      trigger={
        <Button type="button" variant="ghost">
          在 Gitea 评审 <ExternalLink aria-hidden="true" />
        </Button>
      }
    >
      {() => (
        <div className="flex flex-wrap justify-end gap-2">
          <a
            className={buttonVariants({ variant: "outline" })}
            href={login}
            target="_blank"
            rel="noreferrer"
          >
            登录 Gitea <ExternalLink aria-hidden="true" />
          </a>
          <a
            className={buttonVariants()}
            href={`${repoUrl}/pulls/${number}`}
            target="_blank"
            rel="noreferrer"
          >
            打开评审 <ExternalLink aria-hidden="true" />
          </a>
        </div>
      )}
    </ManagementDialog>
  );
}

function MergeRequestView({ endpoint, repoUrl }: { endpoint: string; repoUrl: string | null }) {
  const detail = useQuery(deliveryQuery<MergeRequestDetail>(endpoint));
  const row = detail.data;
  return (
    <>
      <div className="flex items-center justify-between">
        <BackToRequests />
        <div className="flex items-center gap-2">
          {repoUrl && row && !detail.isError && (
            <GiteaReview repoUrl={repoUrl} number={row.number} />
          )}
          <Button
            type="button"
            variant="outline"
            disabled={detail.isFetching}
            onClick={() => void detail.refetch()}
          >
            <RefreshCw aria-hidden="true" /> 刷新状态
          </Button>
        </div>
      </div>
      {detail.isPending && <Loading />}
      <LoadError error={detail.error} onRetry={() => void detail.refetch()} />
      {row && !detail.isError && (
        <>
          <section className={`${surface} space-y-3 p-5`} aria-label="合并请求详情">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-2">
                <h2 className="text-lg font-semibold break-words">
                  <span className="mr-2 font-mono text-sm font-medium text-muted-foreground">
                    #{row.number}
                  </span>
                  {row.title}
                </h2>
                <BranchDirection {...row} />
              </div>
              <MergeRequestState row={row} />
            </div>
            {row.description && (
              <p className="whitespace-pre-wrap break-words">{row.description}</p>
            )}
            <p className="text-xs text-muted-foreground">
              {row.author && <>Gitea 创建者 {row.author} · </>}
              {managementDate.format(new Date(row.updatedAt))}
            </p>
            {row.state === MR.MERGED && row.mergeSha && (
              <p className="font-mono text-xs break-all">合并提交 {row.mergeSha}</p>
            )}
            {row.state === MR.OPEN && !row.canMerge && (
              <p className="text-muted-foreground">管理员可合并此请求。</p>
            )}
            {row.state === MR.OPEN && row.canMerge && (
              <div className="flex flex-wrap items-center gap-3">
                <MergeButton
                  key={`${row.sourceSha}:${row.targetSha}`}
                  endpoint={endpoint}
                  row={row}
                  disabled={!row.mergeable || detail.isFetching}
                />
                {!row.mergeable && (
                  <p className="text-muted-foreground">
                    当前无法合并。请刷新状态并检查草稿、冲突或仓库规则。
                  </p>
                )}
              </div>
            )}
          </section>
          <section className="space-y-3" aria-label="合并请求差异">
            <h3 className="font-medium">文件变更</h3>
            <DiffPreview {...row} />
          </section>
        </>
      )}
    </>
  );
}

function MergeButton({
  endpoint,
  row,
  disabled,
}: {
  endpoint: string;
  row: MergeRequest;
  disabled: boolean;
}) {
  return (
    <ManagementDialog
      trigger={
        <Button type="button" disabled={disabled}>
          <GitMerge aria-hidden="true" /> 合并请求
        </Button>
      }
      title={`合并 #${row.number}`}
      description={`将 ${row.source} 合入 ${row.target}。若目标分支匹配流水线触发规则，合并后可能触发构建和发布。`}
    >
      {(close) => (
        <DeliveryForm
          submit="确认合并"
          cancel={<CancelDialog />}
          action={async () => {
            await writeApi(`${endpoint}/merge`, {
              sourceSha: row.sourceSha,
              targetSha: row.targetSha,
            });
            close();
          }}
        >
          {null}
        </DeliveryForm>
      )}
    </ManagementDialog>
  );
}
