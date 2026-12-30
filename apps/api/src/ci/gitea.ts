import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { textField } from "../validation.js";

export const CI_PATH = { pipeline: "pipeline", pipelines: "pipelines", repositories: "repositories", builds: "builds", run: "run", webhook: "ci/gitea", hook: "hook" } as const;
export const GITEA_SIGNATURE = "x-gitea-signature";
export const GITEA_EVENT = "x-gitea-event";
export const GIT_SHA = /^[0-9a-f]{40}$/;
export const BUILD_TRIGGER = { PUSH: "push", MANUAL: "manual" } as const;

export function gitRepository(input: unknown) {
  return textField(input, "repository", "Gitea 仓库", 200, /^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.-]*$/i);
}

export function gitBranch(input: unknown) {
  const branch = textField(input, "branch", "测试分支", 100, /^[a-zA-Z0-9][a-zA-Z0-9_./-]*$/);
  if (branch.includes("..") || branch.includes("//") || branch.endsWith("/")) {
    throw new BadRequestException("测试分支名称无效。");
  }
  return branch;
}

export function giteaLinks(repository: string, sha?: string) {
  const base = process.env.SHIPDECK_GITEA_PUBLIC_URL?.replace(/\/$/, "");
  const repoUrl = base ? `${base}/${repository}` : null;
  return { repoUrl, commitUrl: repoUrl && sha ? `${repoUrl}/commit/${sha}` : null };
}

export function webhookUrl(repositoryId: number) {
  const origin = process.env.SHIPDECK_GITEA_WEBHOOK_ORIGIN?.replace(/\/$/, "");
  return origin ? `${origin}/api/${CI_PATH.webhook}/${CI_PATH.repositories}/${repositoryId}` : null;
}

export const giteaProvisioningEnabled = () => Boolean(process.env.SHIPDECK_GITEA_PROVISION_TOKEN);

async function request(path: string, { timeout = 15000, method = "GET", body, provision = false, missing, rejected }:
  { timeout?: number; method?: string; body?: unknown; provision?: boolean; missing?: string; rejected?: string } = {}) {
  const origin = process.env.SHIPDECK_GITEA_URL?.replace(/\/$/, "");
  if (!origin) throw new ServiceUnavailableException("此 ShipDeck 实例尚未启用 Gitea。");
  const token = provision ? process.env.SHIPDECK_GITEA_PROVISION_TOKEN : process.env.SHIPDECK_GITEA_READ_TOKEN;
  if (provision && !token) throw new ServiceUnavailableException("尚未配置 Gitea 仓库管理凭据。");
  const response = await fetch(`${origin}/api/v1${path}`, {
    method,
    headers: { ...(token ? { Authorization: `token ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
  }).catch(() => { throw new ServiceUnavailableException("暂时无法连接 Gitea。"); });
  if (response.status === 404 && missing) throw new NotFoundException(missing);
  if (rejected && [400, 403, 405, 409, 422].includes(response.status)) throw new ConflictException(rejected);
  if (response.status === 404 || response.status === 403 || response.status === 401) {
    throw new BadRequestException("无法访问 Gitea 仓库或分支，请检查名称和凭据权限。");
  }
  if (response.status === 409 || response.status === 422) throw new BadRequestException("Gitea 仓库配置冲突，请检查仓库名及设置。");
  if (!response.ok) throw new ServiceUnavailableException(`Gitea 返回 HTTP ${response.status}。`);
  return response;
}

export function giteaRequest(repo: string, route = "", timeout = 15000) {
  return request(`/repos/${repo}${route}`, { timeout });
}

export function giteaBrowseRequest(repo: string, route: string, missing: string) {
  return request(`/repos/${repo}${route}`, { missing });
}

export function giteaPullMutation(repo: string, route: string, body: unknown, missing: string, rejected: string) {
  return request(`/repos/${repo}${route}`, { method: "POST", provision: true, body, missing, rejected });
}

export async function createGiteaRepository(name: string) {
  const response = await request("/user/repos", { provision: true, method: "POST",
    body: { name, private: true, auto_init: false, default_branch: "main" } });
  return await response.json() as { full_name?: string };
}

export async function configureGiteaHook(repository: string, url: string, secret: string) {
  const path = `/repos/${repository}/hooks`;
  const response = await request(path, { provision: true });
  const hooks = await response.json() as { id: number; config: { url?: string } }[];
  const existing = hooks.find((hook) => hook.config.url === url);
  await request(existing ? `${path}/${existing.id}` : path, { provision: true, method: existing ? "PATCH" : "POST",
    body: { type: "gitea", active: true, events: ["push"], config: { url, content_type: "json", secret } } });
}
