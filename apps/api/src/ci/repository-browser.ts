import { BadRequestException, Controller, Get, Header, Param, ParseIntPipe, Query, Req, ServiceUnavailableException } from "@nestjs/common";
import type { AuthenticatedRequest } from "../auth/auth-access.js";
import { DELIVERY_PATH } from "../delivery/delivery-model.js";
import { positiveInt } from "../validation.js";
import { BuildsService } from "./builds.service.js";
import { CI_PATH, giteaBrowseRequest } from "./gitea.js";

const PAGE_SIZE = 20;
const FILE_BYTES = 128 * 1024;
const DIFF_BYTES = 256 * 1024;
const DIFF_LINES = 3_000;
export const REFERENCE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const REPO_MISSING = "Gitea 仓库不存在或无法读取。";
const BRANCH_MISSING = "分支已不存在，请切换分支。";
const FILE_MISSING = "该文件或目录在当前分支中不存在。";
const COMMIT_MISSING = "在此仓库中找不到该提交。";
export const NO_STORE = "Cache-Control";
const PREVIEW = { TEXT: "text", LARGE: "large", UNSUPPORTED: "unsupported" } as const;
const ENTRY = { DIRECTORY: "dir", FILE: "file" } as const;

type RepoInfo = { default_branch: string; empty: boolean };
type Branch = { name: string; commit: { id: string } };
type Entry = { name: string; path: string; type: string; size: number };
type Contents = { dir_contents?: Entry[]; file_contents?: Entry };
type Commit = {
  sha: string;
  created: string;
  commit: { message: string; author: { name: string; date: string } };
  parents?: { sha: string }[];
};

function queryString(value: unknown, label: string, maxLength: number) {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.length > maxLength || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new BadRequestException(`${label}格式不正确。`);
  }
  return value;
}

function encodePath(path: string, label: string) {
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || part.includes("\\"))) {
    throw new BadRequestException(`${label}格式不正确。`);
  }
  return parts.map(encodeURIComponent).join("/");
}

export function pagination(input: unknown) {
  const page = input === undefined ? 1 : positiveInt(input, "页码", 100_000);
  return { page, limit: PAGE_SIZE };
}

export function collection<T>(response: Response, items: T[], page: number) {
  const totalCount = response.headers.get("x-total-count");
  return {
    items,
    page,
    total: totalCount !== null ? Number(totalCount) : null,
    hasNext: /; rel="next"/.test(response.headers.get("link") ?? ""),
  };
}

export async function giteaJson<T>(repo: string, path: string, missing: string): Promise<T> {
  return await (await giteaBrowseRequest(repo, path, missing)).json() as T;
}

export async function resolveBranch(repo: string, branch: string) {
  if (!branch) {
    const info = await giteaJson<RepoInfo>(repo, "", REPO_MISSING);
    if (info.empty) return null;
    branch = info.default_branch;
  }
  const result = await giteaJson<Branch>(repo, `/branches/${encodePath(branch, "分支")}`, BRANCH_MISSING);
  return { name: result.name, sha: result.commit.id };
}

function commitView(row: Commit) {
  return { sha: row.sha, message: row.commit.message, author: row.commit.author.name,
    date: row.commit.author.date || row.created, parents: row.parents?.map((parent) => parent.sha) ?? [] };
}

function entryView(row: Entry) {
  return { name: row.name, path: row.path, type: row.type, size: row.size };
}

async function boundedRead(response: Response, limit: number) {
  if (!response.body) return { buffer: Buffer.alloc(0), truncated: false };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return { buffer: Buffer.concat(chunks, bytes), truncated: false };
      const remaining = limit - bytes;
      if (value.length > remaining) {
        chunks.push(value.subarray(0, remaining));
        void reader.cancel().catch(() => {});
        return { buffer: Buffer.concat(chunks, limit), truncated: true };
      }
      chunks.push(value);
      bytes += value.length;
    }
  } catch {
    throw new ServiceUnavailableException("读取 Gitea 内容超时或中断，请重试。");
  } finally {
    reader.releaseLock();
  }
}

export async function diffPreview(response: Response) {
  const { buffer, truncated } = await boundedRead(response, DIFF_BYTES);
  const lines = buffer.toString("utf-8").split("\n");
  if (truncated || lines.at(-1) === "") lines.pop();
  return { text: lines.slice(0, DIFF_LINES).join("\n"), truncated: truncated || lines.length > DIFF_LINES };
}

async function filePreview(repo: string, path: string, ref: URLSearchParams, entry: Entry) {
  if (entry.type !== ENTRY.FILE) return { preview: PREVIEW.UNSUPPORTED };
  if (entry.size > FILE_BYTES) return { preview: PREVIEW.LARGE };
  const response = await giteaBrowseRequest(repo, `/raw/${path}?${ref}`, FILE_MISSING);
  const { buffer, truncated } = await boundedRead(response, FILE_BYTES);
  if (truncated) return { preview: PREVIEW.LARGE };
  if (buffer.includes(0)) return { preview: PREVIEW.UNSUPPORTED };
  try {
    return { preview: PREVIEW.TEXT, text: new TextDecoder("utf-8", { fatal: true }).decode(buffer) };
  } catch {
    return { preview: PREVIEW.UNSUPPORTED };
  }
}

@Controller(`${DELIVERY_PATH.PROJECTS}/:projectId/${CI_PATH.repositories}/:repositoryId/browse`)
export class RepositoryBrowserController {
  constructor(private readonly builds: BuildsService) {}

  @Get("branches")
  @Header(NO_STORE, "no-store")
  async branches(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest, @Query("q") search: unknown, @Query("page") input: unknown) {
    const repo = await this.builds.repositoryName(project, id, req.currentUser);
    const q = queryString(search, "分支搜索", 1_024);
    const { page, limit } = pagination(input);
    const info = await giteaJson<RepoInfo>(repo, "", REPO_MISSING);
    const context = { defaultBranch: info.default_branch, empty: info.empty };
    if (info.empty) return { ...context, items: [], total: 0, page, hasNext: false };
    const query = new URLSearchParams({ q, page: String(page), limit: String(limit) });
    const response = await giteaBrowseRequest(repo, `/branches?${query}`, REPO_MISSING);
    const rows = await response.json() as Branch[];
    return { ...context, ...collection(response, rows.map((row) => row.name), page) };
  }

  @Get("files")
  @Header(NO_STORE, "no-store")
  async files(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest, @Query("branch") selection: unknown, @Query("path") input: unknown) {
    const repo = await this.builds.repositoryName(project, id, req.currentUser);
    const path = queryString(input, "文件路径", 4_096);
    const encoded = path ? encodePath(path, "文件路径") : "";
    const branch = await resolveBranch(repo, queryString(selection, "分支", 1_024));
    if (!branch) return { kind: "empty" };
    const ref = new URLSearchParams({ ref: branch.sha });
    const contents = await giteaJson<Contents>(repo, `/contents-ext/${encoded}?${ref}`, FILE_MISSING);
    if (contents.file_contents) {
      const entry = entryView(contents.file_contents);
      return { kind: "file", entry, ...await filePreview(repo, encoded, ref, entry) };
    }
    const entries = (contents.dir_contents ?? []).map(entryView).sort((a, b) =>
      Number(b.type === ENTRY.DIRECTORY) - Number(a.type === ENTRY.DIRECTORY) || a.name.localeCompare(b.name));
    return { kind: "directory", entries };
  }

  @Get("commits")
  @Header(NO_STORE, "no-store")
  async commits(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest, @Query("branch") selection: unknown, @Query("page") input: unknown) {
    const repo = await this.builds.repositoryName(project, id, req.currentUser);
    const { page, limit } = pagination(input);
    const branch = await resolveBranch(repo, queryString(selection, "分支", 1_024));
    if (!branch) return { items: [], total: 0, page, hasNext: false };
    const query = new URLSearchParams({ sha: branch.sha, page: String(page), limit: String(limit),
      stat: "false", verification: "false", files: "false" });
    const response = await giteaBrowseRequest(repo, `/commits?${query}`, BRANCH_MISSING);
    const rows = await response.json() as Commit[];
    return collection(response, rows.map(commitView), page);
  }

  @Get("diff")
  @Header(NO_STORE, "no-store")
  async diff(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest, @Query("sha") sha: unknown) {
    const repo = await this.builds.repositoryName(project, id, req.currentUser);
    if (typeof sha !== "string" || !REFERENCE.test(sha)) throw new BadRequestException("提交 SHA 格式不正确。");
    const path = `/git/commits/${sha}`;
    const [commit, response] = await Promise.all([
      giteaJson<Commit>(repo, `${path}?stat=false&verification=false&files=false`, COMMIT_MISSING),
      giteaBrowseRequest(repo, `${path}.diff`, COMMIT_MISSING),
    ]);
    return { commit: commitView(commit), ...await diffPreview(response) };
  }
}
