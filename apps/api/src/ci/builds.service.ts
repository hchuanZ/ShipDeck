import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { DataSource, type EntityManager } from "typeorm";
import type { Principal } from "../auth/auth-access.js";
import { USER_ROLE } from "../auth/user.entity.js";
import { ENVIRONMENT, RELEASE_STATUS } from "../delivery/delivery-model.js";
import { gitClonePath } from "../git/git-credentials.service.js";
import { field, textField } from "../validation.js";
import { BUILD_TRIGGER, GIT_SHA, configureGiteaHook, createGiteaRepository, gitBranch, gitRepository, giteaLinks, giteaProvisioningEnabled, giteaRequest, webhookUrl } from "./gitea.js";

type Repository = { id: number; fullName: string; secret: string };
type Pipeline = { id: string; repositoryId: number; repository: string; applicationId: number; targetId: string; actorId: number;
  name: string; branch: string; contextPath: string; dockerfilePath: string; enabled: boolean; applicationName: string; targetAvailable: boolean };
type Build = { id: string; repository: string; repositoryId: number | null; branch: string; commitSha: string };
type Trigger = (typeof BUILD_TRIGGER)[keyof typeof BUILD_TRIGGER];
const PIPELINE_STATE = { ENABLED: "enabled", PAUSED: "paused" } as const;
const REPO_COLUMNS = `r.id, r.full_name AS "fullName", r.hook_secret AS secret`;
const PIPELINE_COLUMNS = `p.id, p.repository_id AS "repositoryId", r.full_name AS repository, p.application_id AS "applicationId",
  p.target_id AS "targetId", p.actor_id AS "actorId", p.name, p.branch, p.context_path AS "contextPath",
  p.dockerfile_path AS "dockerfilePath", p.enabled, a.name AS "applicationName",
  (a.deleted_at IS NULL AND t.deleted_at IS NULL AND h.deleted_at IS NULL) AS "targetAvailable"`;
const PIPELINE_FROM = `FROM gitea_pipelines p JOIN git_repositories r ON r.id=p.repository_id
  JOIN applications a ON a.id=p.application_id JOIN deployment_targets t ON t.id=p.target_id JOIN delivery_hosts h ON h.id=t.host_id`;
const BUILD_COLUMNS = `b.id, b.pipeline_id AS "pipelineId", b.pipeline_name AS "pipelineName", b.repository, b.branch,
  repository.id AS "repositoryId",
  b.commit_sha AS "commitSha", b.trigger, b.status, b.created_at AS "createdAt", b.finished_at AS "finishedAt",
  r.id AS "releaseId", r.status AS "releaseStatus"`;
const BUILD_FROM = `FROM builds b JOIN applications application ON application.id=b.application_id
  LEFT JOIN git_repositories repository ON repository.project_id=application.project_id AND repository.full_name=b.repository
  LEFT JOIN releases r ON r.build_id=b.id AND r.rollback_of IS NULL`;
const BUILD_HISTORY_LIMIT = 20;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function validSignature(secret: string, body: Buffer | undefined, signature: string | undefined) {
  if (!body || !signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

function repoPath(input: unknown, key: string, label: string, fallback: string) {
  if (field(input, key) === undefined) return fallback;
  const path = textField(input, key, label, 240, /^[A-Za-z0-9_./@+-]+$/);
  if (path === "." && fallback === ".") return path;
  if (path.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new BadRequestException(`${label}须为仓库内的相对路径。`);
  }
  return path;
}

const pipelineView = (p: Pipeline) => ({
  id: p.id, repoId: p.repositoryId, repository: p.repository, applicationId: p.applicationId,
  applicationName: p.applicationName, targetId: p.targetId, name: p.name, branch: p.branch,
  contextPath: p.contextPath, dockerfilePath: p.dockerfilePath, enabled: p.enabled, targetAvailable: p.targetAvailable,
  ...giteaLinks(p.repository),
});
const buildView = (row: Build) => ({ ...row, ...giteaLinks(row.repository, row.commitSha) });

@Injectable()
export class BuildsService {
  constructor(private readonly db: DataSource) {}

  private async projectScope(project: number, user: Principal) {
    const [found] = await this.db.query(`SELECT 1 FROM projects p WHERE p.id=$1 AND p.deleted_at IS NULL
      AND ($2 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=$3))`,
    [project, user.role === USER_ROLE.ADMIN, user.id]);
    if (!found) throw new NotFoundException("项目不存在或无权访问。");
  }

  private async appScope(project: number, application: number, user: Principal) {
    await this.projectScope(project, user);
    const [found] = await this.db.query(`SELECT 1 FROM applications WHERE id=$1 AND project_id=$2 AND deleted_at IS NULL`, [application, project]);
    if (!found) throw new NotFoundException("应用不存在或无权访问。");
  }

  private async repository(project: number, repository: number, user: Principal) {
    await this.projectScope(project, user);
    const [found] = await this.db.query<(Repository & { projectSlug: string })[]>(`SELECT ${REPO_COLUMNS}, p.slug AS "projectSlug"
      FROM git_repositories r JOIN projects p ON p.id=r.project_id WHERE r.id=$1 AND r.project_id=$2 AND p.deleted_at IS NULL`, [repository, project]);
    if (!found) throw new NotFoundException("仓库不存在或无权访问。");
    return found;
  }

  async repositoryName(project: number, repository: number, user: Principal) {
    return (await this.repository(project, repository, user)).fullName;
  }

  async repositories(project: number, user: Principal) {
    await this.projectScope(project, user);
    const items = await this.db.query<{ id: number; fullName: string; pipelineCount: number }[]>(`SELECT r.id, r.full_name AS "fullName",
      (SELECT count(*)::int FROM gitea_pipelines p WHERE p.repository_id=r.id) AS "pipelineCount"
      FROM git_repositories r WHERE r.project_id=$1 ORDER BY r.full_name, r.id`, [project]);
    return { enabled: Boolean(process.env.SHIPDECK_GITEA_URL),
      canCreate: user.role === USER_ROLE.ADMIN && giteaProvisioningEnabled(), items };
  }

  async registerRepository(project: number, user: Principal, input: unknown) {
    await this.projectScope(project, user);
    const create = field(input, "name") !== undefined;
    const fullName = create
      ? (await createGiteaRepository(textField(input, "name", "仓库名", 80, /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/))).full_name
      : gitRepository(input);
    const canonical = gitRepository({ repository: fullName });
    if (!create) {
      const repo = await (await giteaRequest(canonical)).json() as { full_name?: string };
      if (repo.full_name !== canonical) throw new BadRequestException("请填写 Gitea 显示的完整仓库名。");
    }
    const [row] = await this.db.query(`INSERT INTO git_repositories (project_id, full_name, hook_secret)
      SELECT id,$2,$3 FROM projects WHERE id=$1 AND deleted_at IS NULL ON CONFLICT DO NOTHING RETURNING id`,
    [project, canonical, randomBytes(32).toString("hex")]);
    if (!row) throw new ConflictException("仓库已关联到此项目，或项目已删除。");
    return row;
  }

  async hook(project: number, repository: number, user: Principal) {
    const row = await this.repository(project, repository, user);
    const url = webhookUrl(row.id);
    if (!url) throw new ConflictException("尚未配置 Gitea Webhook 的接收地址。");
    await configureGiteaHook(row.fullName, url, row.secret);
    return { ok: true };
  }

  async detail(project: number, repository: number, user: Principal) {
    const row = await this.repository(project, repository, user);
    const admin = user.role === USER_ROLE.ADMIN;
    const [pipelines, builds, targets] = await Promise.all([
      this.db.query<Pipeline[]>(`SELECT ${PIPELINE_COLUMNS} ${PIPELINE_FROM} WHERE p.repository_id=$1 ORDER BY p.name, p.id`, [row.id]),
      this.db.query<Build[]>(`SELECT ${BUILD_COLUMNS} ${BUILD_FROM} JOIN gitea_pipelines p ON p.id=b.pipeline_id
        WHERE p.repository_id=$1 ORDER BY b.created_at DESC, b.id DESC LIMIT $2`, [row.id, BUILD_HISTORY_LIMIT]),
      admin ? this.db.query(`SELECT t.id, a.name AS "applicationName", h.name AS "hostName"
        FROM deployment_targets t JOIN applications a ON a.id=t.application_id JOIN delivery_hosts h ON h.id=t.host_id
        JOIN project_environments e ON e.id=t.environment_id WHERE t.project_id=$1 AND e.kind=$2
        AND t.deleted_at IS NULL AND a.deleted_at IS NULL AND h.deleted_at IS NULL ORDER BY a.name, t.id`,
      [project, ENVIRONMENT.TEST]) : [],
    ]);
    return { id: row.id, fullName: row.fullName, ...giteaLinks(row.fullName), gitPath: gitClonePath(row.projectSlug, row.fullName),
      pipelines: pipelines.map(pipelineView), builds: builds.map(buildView), targets,
      ...(admin ? { webhookUrl: webhookUrl(row.id), webhookSecret: row.secret, canConfigureHook: giteaProvisioningEnabled() } : {}) };
  }

  async savePipeline(project: number, repository: number, user: Principal, input: unknown, id?: string) {
    await this.repository(project, repository, user);
    const name = textField(input, "name", "流水线名称", 120);
    const branch = gitBranch(input);
    const context = repoPath(input, "contextPath", "构建目录", ".");
    const dockerfile = repoPath(input, "dockerfilePath", "Dockerfile 路径", "Dockerfile");
    const targetId = textField(input, "targetId", "测试目标", 36, UUID);
    const state = field(input, "state") ?? PIPELINE_STATE.ENABLED;
    if (state !== PIPELINE_STATE.ENABLED && state !== PIPELINE_STATE.PAUSED) throw new BadRequestException("流水线状态无效。");
    return this.db.transaction(async (tx) => {
      const [target] = await tx.query(`SELECT t.application_id AS "applicationId" FROM deployment_targets t
        JOIN project_environments e ON e.id=t.environment_id JOIN applications a ON a.id=t.application_id
        JOIN delivery_hosts h ON h.id=t.host_id WHERE t.id=$1 AND t.project_id=$2 AND e.kind=$3
        AND t.deleted_at IS NULL AND a.deleted_at IS NULL AND h.deleted_at IS NULL FOR SHARE OF t`, [targetId, project, ENVIRONMENT.TEST]);
      if (!target) throw new ConflictException("请选择此项目的可用测试目标。");
      const config = [repository, target.applicationId, targetId, user.id, name, branch, context, dockerfile, state === PIPELINE_STATE.ENABLED];
      if (!id) {
        const [created] = await tx.query(`INSERT INTO gitea_pipelines
          (repository_id,application_id,target_id,actor_id,name,branch,context_path,dockerfile_path,enabled)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, config);
        return created;
      }
      const [saved] = await tx.query(`WITH changed AS (UPDATE gitea_pipelines SET application_id=$2,target_id=$3,
        actor_id=$4,name=$5,branch=$6,context_path=$7,dockerfile_path=$8,enabled=$9
        WHERE repository_id=$1 AND id=$10 RETURNING id) SELECT id FROM changed`, [...config, id]);
      if (!saved) throw new NotFoundException("流水线不存在。");
      return saved;
    });
  }

  async list(project: number, application: number, user: Principal) {
    await this.appScope(project, application, user);
    const [pipelines, builds] = await Promise.all([
      this.db.query<Pipeline[]>(`SELECT ${PIPELINE_COLUMNS} ${PIPELINE_FROM} WHERE p.application_id=$1 ORDER BY p.name, p.id`, [application]),
      this.db.query<Build[]>(`SELECT ${BUILD_COLUMNS} ${BUILD_FROM} WHERE b.application_id=$1 ORDER BY b.created_at DESC, b.id DESC LIMIT $2`, [application, BUILD_HISTORY_LIMIT]),
    ]);
    return { enabled: Boolean(process.env.SHIPDECK_GITEA_URL), pipelines: pipelines.map(pipelineView), builds: builds.map(buildView) };
  }

  async build(project: number, scopeId: number, id: string, user: Principal, byRepository = false) {
    if (byRepository) await this.repository(project, scopeId, user);
    else await this.appScope(project, scopeId, user);
    const scope = byRepository
      ? "JOIN gitea_pipelines p ON p.id=b.pipeline_id WHERE p.repository_id=$1"
      : "WHERE b.application_id=$1";
    const [row] = await this.db.query<Build[]>(`SELECT ${BUILD_COLUMNS}, b.logs ${BUILD_FROM} ${scope} AND b.id=$2`, [scopeId, id]);
    if (!row) throw new NotFoundException("构建不存在。");
    return buildView(row);
  }

  private queue(tx: EntityManager, repository: number, branch: string, sha: string, trigger: Trigger, pipelineId?: string, actor?: number) {
    return tx.query<{ id: string }[]>(`INSERT INTO builds (pipeline_id,pipeline_name,application_id,target_id,actor_id,repository,branch,
      commit_sha,trigger,context_path,dockerfile_path)
      SELECT p.id,p.name,t.application_id,t.id,u.id,r.full_name,p.branch,$3,$4,p.context_path,p.dockerfile_path
      FROM gitea_pipelines p JOIN git_repositories r ON r.id=p.repository_id
      JOIN deployment_targets t ON t.id=p.target_id AND t.project_id=r.project_id AND t.application_id=p.application_id
      JOIN applications a ON a.id=t.application_id JOIN projects proj ON proj.id=t.project_id JOIN project_environments e ON e.id=t.environment_id
      JOIN delivery_hosts h ON h.id=t.host_id JOIN users u ON u.id=COALESCE($6,p.actor_id)
      WHERE p.repository_id=$1 AND p.branch=$2 AND p.enabled AND ($5::uuid IS NULL OR p.id=$5)
        AND t.deleted_at IS NULL AND a.deleted_at IS NULL AND proj.deleted_at IS NULL AND h.deleted_at IS NULL
        AND e.kind=$7 AND u.active AND (u.role=$8 OR ($4=$9 AND EXISTS (
          SELECT 1 FROM project_members m WHERE m.project_id=proj.id AND m.user_id=u.id)))
      ORDER BY p.id ON CONFLICT DO NOTHING RETURNING id`,
    [repository, branch, sha, trigger, pipelineId, actor, ENVIRONMENT.TEST, USER_ROLE.ADMIN, BUILD_TRIGGER.MANUAL]);
  }

  async push(id: number, event: string | undefined, signature: string | undefined, raw: Buffer | undefined, body: unknown, legacy = false) {
    return this.db.transaction(async (tx) => {
      const lookup = legacy
        ? 'SELECT r.id, r.full_name AS "fullName", p.hook_secret AS secret FROM gitea_pipelines p JOIN git_repositories r ON r.id=p.repository_id WHERE p.legacy_application_id=$1 AND p.hook_secret IS NOT NULL'
        : `SELECT ${REPO_COLUMNS} FROM git_repositories r WHERE r.id=$1`;
      const [repo] = await tx.query<Repository[]>(lookup, [id]);
      if (!repo || !validSignature(repo.secret, raw, signature)) throw new UnauthorizedException("Webhook 签名无效。");
      const sha = field(body, "after");
      const ref = field(body, "ref");
      const prefix = "refs/heads/";
      if (event !== BUILD_TRIGGER.PUSH || field(field(body, "repository"), "full_name") !== repo.fullName
        || typeof ref !== "string" || !ref.startsWith(prefix) || typeof sha !== "string" || !GIT_SHA.test(sha) || /^0+$/.test(sha)) {
        return { accepted: false, buildIds: [] };
      }
      const builds = await this.queue(tx, repo.id, ref.slice(prefix.length), sha, BUILD_TRIGGER.PUSH);
      return { accepted: builds.length > 0, buildId: builds[0]?.id, buildIds: builds.map(({ id: buildId }) => buildId) };
    });
  }

  async run(project: number, repository: number, pipeline: string, user: Principal) {
    const repo = await this.repository(project, repository, user);
    return this.db.transaction(async (tx) => {
      const [config] = await tx.query<{ branch: string }[]>(`SELECT branch FROM gitea_pipelines
        WHERE id=$1 AND repository_id=$2 AND enabled FOR SHARE`, [pipeline, repository]);
      if (!config) throw new NotFoundException("流水线不存在或已暂停。");
      const response = await giteaRequest(repo.fullName, `/branches/${encodeURIComponent(config.branch)}`);
      const data = await response.json() as { commit?: { id?: string } };
      const sha = data.commit?.id;
      if (!sha || !GIT_SHA.test(sha)) throw new ConflictException("无法读取流水线分支的提交。");
      const [build] = await this.queue(tx, repo.id, config.branch, sha, BUILD_TRIGGER.MANUAL, pipeline, user.id);
      if (!build) throw new ConflictException("部署目标或项目权限已变更。");
      return build;
    });
  }

  async runForApplication(project: number, application: number, user: Principal) {
    await this.appScope(project, application, user);
    const rows = await this.db.query<{ id: string; repositoryId: number }[]>(`SELECT id, repository_id AS "repositoryId" FROM gitea_pipelines
      WHERE application_id=$1 AND enabled ORDER BY id LIMIT 2`, [application]);
    if (rows.length !== 1) throw new ConflictException("请在仓库中选择要运行的流水线。");
    return this.run(project, rows[0].repositoryId, rows[0].id, user);
  }
}
