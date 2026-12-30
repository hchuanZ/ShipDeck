import {
  BadRequestException, Body, ConflictException, Controller, Get, Header, Logger, Param,
  ParseIntPipe, Post, Query, Req,
} from "@nestjs/common";
import { RequireRole, type AuthenticatedRequest } from "../auth/auth-access.js";
import { USER_ROLE } from "../auth/user.entity.js";
import { DELIVERY_PATH } from "../delivery/delivery-model.js";
import { field, positiveInt, textField } from "../validation.js";
import { BuildsService } from "./builds.service.js";
import { CI_PATH, giteaBrowseRequest, giteaProvisioningEnabled, giteaPullMutation } from "./gitea.js";
import { NO_STORE, REFERENCE, collection, diffPreview, giteaJson, pagination, resolveBranch } from "./repository-browser.js";

const PULLS = "/pulls";
const REPO_MISSING = "Gitea 仓库不可访问，或未启用合并请求。";
const MR_MISSING = "此仓库中找不到该合并请求。";
const BRANCH_CHANGED = "分支已更新，请刷新差异并重新确认。";
const BRANCH_MAX_LENGTH = 1_024;
const TITLE_MAX_LENGTH = 200;
const BODY_MAX_LENGTH = 20_000;
const BRANCH_NAME = /^[^:\s]+$/u;
const STATE = { OPEN: "open", CLOSED: "closed", MERGED: "merged" } as const;

type PullRef = { ref: string; sha: string };
type PullRequest = {
  number: number;
  title: string;
  body: string;
  state: string;
  merged: boolean;
  mergeable: boolean;
  draft: boolean;
  base: PullRef;
  head: PullRef;
  user?: { login: string; full_name?: string };
  updated_at: string;
  merge_commit_sha?: string | null;
};

function pullView(row: PullRequest) {
  return {
    number: row.number, title: row.title, description: row.body,
    state: row.merged ? STATE.MERGED : row.state === STATE.OPEN ? STATE.OPEN : STATE.CLOSED,
    mergeable: row.mergeable && !row.draft,
    draft: row.draft,
    target: row.base.ref, targetSha: row.base.sha,
    source: row.head.ref, sourceSha: row.head.sha,
    author: row.user?.full_name || row.user?.login || null,
    updatedAt: row.updated_at, mergeSha: row.merge_commit_sha ?? null,
  };
}

function pullPath(number: number) {
  return `${PULLS}/${positiveInt(number, "合并请求编号", Number.MAX_SAFE_INTEGER)}`;
}

async function selectedBranches(repo: string, input: unknown) {
  const source = textField(input, "source", "源分支", BRANCH_MAX_LENGTH, BRANCH_NAME);
  const target = textField(input, "target", "目标分支", BRANCH_MAX_LENGTH, BRANCH_NAME);
  if (source === target) throw new BadRequestException("源分支与目标分支必须不同。");
  const [head, base] = await Promise.all([resolveBranch(repo, source), resolveBranch(repo, target)]);
  if (!head || !base) throw new BadRequestException("请选择有效的源分支和目标分支。");
  return { head, base };
}

function checkReviewedRefs(input: unknown, sourceSha: string, targetSha: string) {
  const expectedSource = textField(input, "sourceSha", "源提交 SHA", 64, REFERENCE);
  const expectedTarget = textField(input, "targetSha", "目标提交 SHA", 64, REFERENCE);
  if (expectedSource !== sourceSha || expectedTarget !== targetSha) throw new ConflictException(BRANCH_CHANGED);
}

@Controller(`${DELIVERY_PATH.PROJECTS}/:projectId/${CI_PATH.repositories}/:repositoryId/merge-requests`)
export class MergeRequestsController {
  private readonly logger = new Logger(MergeRequestsController.name);

  constructor(private readonly builds: BuildsService) {}

  @Get()
  @Header(NO_STORE, "no-store")
  async list(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest, @Query("page") input: unknown) {
    const repo = await this.builds.repositoryName(project, id, req.currentUser);
    const { page, limit } = pagination(input);
    const query = new URLSearchParams({ state: "all", sort: "recentupdate", page: String(page), limit: String(limit) });
    const response = await giteaBrowseRequest(repo, `${PULLS}?${query}`, REPO_MISSING);
    const rows = await response.json() as PullRequest[];
    return { ...collection(response, rows.map(pullView), page), canWrite: giteaProvisioningEnabled() };
  }

  @Get("compare")
  @Header(NO_STORE, "no-store")
  async compare(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest, @Query("source") source: unknown, @Query("target") target: unknown) {
    const repo = await this.builds.repositoryName(project, id, req.currentUser);
    const { head, base } = await selectedBranches(repo, { source, target });
    const diff = head.sha === base.sha
      ? { text: "", truncated: false }
      : await diffPreview(await giteaBrowseRequest(repo, `/compare/${base.sha}...${head.sha}?output=diff`, "找不到可比较的提交。"));
    return { ...diff, sourceSha: head.sha, targetSha: base.sha };
  }

  @Get(":number")
  @Header(NO_STORE, "no-store")
  async detail(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) id: number,
    @Param("number", ParseIntPipe) number: number, @Req() req: AuthenticatedRequest) {
    const repo = await this.builds.repositoryName(project, id, req.currentUser);
    const path = pullPath(number);
    const row = await giteaJson<PullRequest>(repo, path, MR_MISSING);
    const diff = await diffPreview(await giteaBrowseRequest(repo, `${path}.diff`, MR_MISSING));
    if (row.state === STATE.OPEN) {
      const latest = await giteaJson<PullRequest>(repo, path, MR_MISSING);
      if (latest.head.sha !== row.head.sha || latest.base.sha !== row.base.sha || latest.state !== row.state) {
        throw new ConflictException(BRANCH_CHANGED);
      }
    }
    return { ...pullView(row), ...diff,
      canMerge: req.currentUser.role === USER_ROLE.ADMIN && giteaProvisioningEnabled() };
  }

  @Post()
  async create(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest, @Body() input: unknown) {
    const repo = await this.builds.repositoryName(project, id, req.currentUser);
    const title = textField(input, "title", "标题", TITLE_MAX_LENGTH, /^[^\r\n]+$/u);
    const description = field(input, "description") ?? "";
    if (typeof description !== "string" || description.length > BODY_MAX_LENGTH) {
      throw new BadRequestException("描述最多 20,000 个字符。");
    }
    const { head, base } = await selectedBranches(repo, input);
    checkReviewedRefs(input, head.sha, base.sha);
    if (head.sha === base.sha) throw new ConflictException("两个分支指向同一个提交。");
    const response = await giteaPullMutation(repo, PULLS, { head: head.name, base: base.name, title, body: description },
      REPO_MISSING, "无法创建合并请求。请检查是否已有相同请求、源分支是否有新提交，以及仓库权限。");
    const row = await response.json() as PullRequest;
    this.logger.log(`Created MR #${row.number} in repository ${id} by ShipDeck user ${req.currentUser.id}`);
    return { number: row.number };
  }

  @Post(":number/merge")
  @RequireRole(USER_ROLE.ADMIN)
  async merge(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) id: number,
    @Param("number", ParseIntPipe) number: number, @Req() req: AuthenticatedRequest, @Body() input: unknown) {
    const repo = await this.builds.repositoryName(project, id, req.currentUser);
    const path = pullPath(number);
    const row = await giteaJson<PullRequest>(repo, path, MR_MISSING);
    if (row.merged || row.state !== STATE.OPEN || row.draft || !row.mergeable) {
      throw new ConflictException("当前请求不可合并，请刷新状态。");
    }
    checkReviewedRefs(input, row.head.sha, row.base.sha);
    await giteaPullMutation(repo, `${path}/merge`, {
      head_commit_id: row.head.sha, force_merge: false, delete_branch_after_merge: false,
    }, MR_MISSING, "Gitea 拒绝合并，请检查最新提交、分支保护、审批和状态检查。");
    this.logger.log(`Merged MR #${number} in repository ${id} by ShipDeck user ${req.currentUser.id}`);
    return { ok: true };
  }
}
