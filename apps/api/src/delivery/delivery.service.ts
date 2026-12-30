import { ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { DataSource, EntityManager, QueryFailedError } from "typeorm";
import type { Principal } from "../auth/auth-access.js";
import { USER_ROLE } from "../auth/user.entity.js";
import { giteaLinks } from "../ci/gitea.js";
import { fetchPage } from "../pagination.js";
import { field, positiveInt, textField } from "../validation.js";
import {
  ENVIRONMENT, imageReference, imageSource, IMAGE_SOURCE, KEY_FILE_PATTERN, RELEASE_STATUS, targetConfig,
  type EnvironmentKind, type HostConnection, type ImageSource, type ReleaseStatus, type Target, type TargetConfig,
} from "./delivery-model.js";
import { RemoteDocker } from "./remote-docker.js";
import { tcpPortOccupied } from "./port-inventory.js";

const PORT_SUGGESTION = { FIRST: 18400, LAST: 18999, COUNT: 30 } as const;
const TARGET_COLUMNS = `t.id, t.project_id AS "projectId", t.application_id AS "applicationId",
  t.environment_id AS "environmentId", e.kind, t.host_id AS "hostId", h.name AS "hostName",
  h.address AS "hostAddress", t.host_port AS "hostPort", t.container_port AS "containerPort",
  t.bind_address AS "bindAddress", t.health_path AS "healthPath", t.current_release_id AS "currentReleaseId",
  current.image AS "currentImage", latest.status AS "latestStatus",
  EXISTS (SELECT 1 FROM releases history WHERE history.target_id = t.id) AS "entryLocked"`;
const TARGET_JOINS = `JOIN project_environments e ON e.id = t.environment_id
  JOIN delivery_hosts h ON h.id = t.host_id
  LEFT JOIN releases current ON current.id = t.current_release_id
  LEFT JOIN LATERAL (SELECT status FROM releases WHERE target_id = t.id ORDER BY created_at DESC LIMIT 1) latest ON true`;
const TARGET_FROM = `FROM deployment_targets t ${TARGET_JOINS} WHERE t.deleted_at IS NULL`;
const RELEASE_COLUMNS = `r.id, r.target_id AS "targetId", r.image, r.image_id AS "imageId", r.image_source AS "imageSource", r.status,
  r.created_at AS "createdAt", r.started_at AS "startedAt", r.finished_at AS "finishedAt", r.rollback_of AS "rollbackOf",
  r.build_id AS "buildId", b.repository, b.branch, b.commit_sha AS "commitSha", b.pipeline_name AS "pipelineName",
  p.id AS "projectId", p.name AS "projectName", a.id AS "applicationId", a.name AS "applicationName", e.kind,
  u.username AS actor, u.id AS "actorId", u.avatar_version AS "actorAvatarVersion", t.current_release_id = r.id AS current`;
const RELEASE_JOINS = `JOIN deployment_targets t ON t.id = r.target_id JOIN projects p ON p.id = t.project_id
  JOIN applications a ON a.id = t.application_id JOIN project_environments e ON e.id = t.environment_id
  JOIN users u ON u.id = r.actor_id LEFT JOIN builds b ON b.id = r.build_id`;
const RELEASE_FROM = `FROM releases r ${RELEASE_JOINS} WHERE t.deleted_at IS NULL`;

const HOST_COLUMNS = `id, name, address, ssh_user AS "sshUser", ssh_port AS "sshPort", key_ref AS "keyRef",
  fingerprint, checked_at AS "checkedAt", check_ok AS "checkOk", check_message AS "checkMessage"`;

type Host = HostConnection & { id: number; name: string };
type ProjectListEntry = {
  id: number; name: string; slug: string; createdAt: string; applicationCount: number; memberCount: number;
};
type HostListEntry = Host & { targetCount: number };
type Release = {
  id: string; targetId: string; projectId: number; applicationId: number; image: string; imageId: string | null;
  status: ReleaseStatus; kind: EnvironmentKind; config: TargetConfig; current: boolean; imageSource: ImageSource;
  buildId: string | null; repository: string | null; commitSha: string | null;
};
type BuildArtifact = { id: string; image: string; imageId: string; hostId: number; logs: string };

function databaseError(error: unknown): string | undefined {
  return error instanceof QueryFailedError ? (error.driverError as { code?: string }).code : undefined;
}

function projectFields(input: unknown) {
  return {
    name: textField(input, "name", "项目名称", 120),
    slug: textField(input, "slug", "项目标识", 80, /^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  };
}

function hostFields(input: unknown) {
  return {
    name: textField(input, "name", "主机名称", 120),
    address: textField(input, "address", "主机地址", 253, /^[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*$/).toLowerCase(),
    sshUser: textField(input, "sshUser", "SSH 用户", 64, /^[a-z_][a-z0-9_-]*$/i),
    sshPort: positiveInt(field(input, "sshPort"), "SSH 端口", 65535),
    keyRef: textField(input, "keyRef", "密钥文件名", 80, KEY_FILE_PATTERN),
    fingerprint: textField(input, "fingerprint", "SSH 指纹", 60, /^SHA256:[A-Za-z0-9+/]{43}$/),
  };
}

function sameConnection(a: HostConnection, b: HostConnection): boolean {
  return a.address === b.address && a.sshUser === b.sshUser && a.sshPort === b.sshPort &&
    a.keyRef === b.keyRef && a.fingerprint === b.fingerprint;
}

/** Locks the row a removal acts on. A missing or already removed row reports as not found. */
async function lockForRemoval(db: EntityManager, sql: string, parameters: unknown[], message: string) {
  const [row] = await db.query(sql, parameters);
  if (!row) throw new NotFoundException(message);
}

/** Callers hold the target row locks, so a concurrent enqueue waits and then sees deleted_at. */
async function requireNoPendingRelease(db: EntityManager, condition: string, parameters: unknown[], message: string) {
  const [pending] = await db.query(`SELECT 1 FROM deployment_targets t JOIN releases r ON r.target_id = t.id
    WHERE t.deleted_at IS NULL AND ${condition} AND r.status IN ($${parameters.length + 1}, $${parameters.length + 2}) LIMIT 1`,
    [...parameters, RELEASE_STATUS.QUEUED, RELEASE_STATUS.RUNNING]);
  if (pending) throw new ConflictException(message);
}

@Injectable()
export class DeliveryService {
  constructor(private readonly db: DataSource, private readonly remote: RemoteDocker) {}

  listProjects(user: Principal, input: unknown) {
    return fetchPage<ProjectListEntry>(this.db, input, `p.id, p.name, p.slug, p.created_at AS "createdAt",
      (SELECT count(*)::int FROM applications a WHERE a.project_id = p.id AND a.deleted_at IS NULL) AS "applicationCount",
      (SELECT count(*)::int FROM project_members m WHERE m.project_id = p.id) AS "memberCount"`,
      `FROM projects p WHERE p.deleted_at IS NULL
        AND ($1 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = $2))`,
      `ORDER BY p.created_at DESC, p.id DESC`, [user.role === USER_ROLE.ADMIN, user.id]);
  }

  projectOptions(user: Principal) {
    return this.db.query(`SELECT p.id, p.name FROM projects p WHERE p.deleted_at IS NULL
      AND ($1 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = $2))
      ORDER BY p.name, p.id`, [user.role === USER_ROLE.ADMIN, user.id]);
  }

  async createProject(input: unknown) {
    const { name, slug } = projectFields(input);
    try {
      return await this.db.transaction(async (db) => {
        const [project] = await db.query(`INSERT INTO projects (name, slug) VALUES ($1, $2) RETURNING id, name, slug`, [name, slug]);
        await db.query(`INSERT INTO project_environments (project_id, kind) VALUES ($1, $2), ($1, $3)`,
          [project.id, ENVIRONMENT.TEST, ENVIRONMENT.PRODUCTION]);
        return project;
      });
    } catch (error) {
      if (databaseError(error) === "23505") throw new ConflictException("项目标识已存在。");
      throw error;
    }
  }

  async updateProject(id: number, input: unknown) {
    const { name, slug } = projectFields(input);
    try {
      const [project] = await this.db.query(`WITH saved AS (
        UPDATE projects SET name = $2, slug = $3 WHERE id = $1 AND deleted_at IS NULL RETURNING id, name, slug
      ) SELECT * FROM saved`, [id, name, slug]);
      if (!project) throw new NotFoundException("项目不存在。");
      return project;
    } catch (error) {
      if (databaseError(error) === "23505") throw new ConflictException("项目标识已存在。");
      throw error;
    }
  }

  removeProject(id: number) {
    return this.db.transaction(async (db) => {
      await lockForRemoval(db, `SELECT id FROM projects WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, [id], "项目不存在。");
      await db.query(`SELECT id FROM deployment_targets WHERE project_id = $1 AND deleted_at IS NULL ORDER BY id FOR UPDATE`, [id]);
      await requireNoPendingRelease(db, `t.project_id = $1`, [id], "项目内有发布正在进行，暂不能删除。");
      await db.query(`UPDATE deployment_targets SET deleted_at = now() WHERE project_id = $1 AND deleted_at IS NULL`, [id]);
      await db.query(`UPDATE applications SET deleted_at = now() WHERE project_id = $1 AND deleted_at IS NULL`, [id]);
      await db.query(`UPDATE projects SET deleted_at = now() WHERE id = $1`, [id]);
      return { ok: true };
    });
  }

  private async projectFor(id: number, user: Principal) {
    const [project] = await this.db.query(`SELECT p.id, p.name, p.slug FROM projects p WHERE p.id = $1 AND p.deleted_at IS NULL
      AND ($2 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = $3))`,
      [id, user.role === USER_ROLE.ADMIN, user.id]);
    if (!project) throw new NotFoundException("项目不存在或无权访问。");
    return project;
  }

  async project(id: number, user: Principal) {
    const project = await this.projectFor(id, user);
    const [members, applications, environments, targets, pipelines] = await Promise.all([
      this.db.query(`SELECT u.id, u.username, u.active, u.avatar_version AS "avatarVersion" FROM project_members m JOIN users u ON u.id = m.user_id
        WHERE m.project_id = $1 ORDER BY u.username`, [id]),
      this.db.query(`SELECT id, name FROM applications WHERE project_id = $1 AND deleted_at IS NULL ORDER BY id`, [id]),
      this.db.query(`SELECT id, kind FROM project_environments WHERE project_id = $1 ORDER BY id`, [id]),
      this.db.query(`SELECT ${TARGET_COLUMNS} ${TARGET_FROM} AND t.project_id = $1`, [id]),
      this.db.query(`SELECT pipeline.id, pipeline.name, pipeline.branch, pipeline.enabled,
        pipeline.application_id AS "applicationId", pipeline.target_id AS "targetId",
        repo.id AS "repositoryId", repo.full_name AS repository
        FROM gitea_pipelines pipeline JOIN git_repositories repo ON repo.id = pipeline.repository_id
        JOIN applications app ON app.id = pipeline.application_id AND app.project_id = repo.project_id
        WHERE repo.project_id = $1 AND app.deleted_at IS NULL
        ORDER BY pipeline.application_id, repo.full_name, pipeline.name, pipeline.id`, [id]),
    ]);
    return { ...project, members, applications, environments, targets, pipelines };
  }

  async setMember(projectId: number, input: unknown) {
    const userId = positiveInt(field(input, "userId"), "账号");
    if (field(input, "remove") === true) {
      await this.db.query(`DELETE FROM project_members WHERE project_id = $1 AND user_id = $2`, [projectId, userId]);
      return { ok: true };
    }
    const [member] = await this.db.query(`SELECT p.id FROM projects p, users u
      WHERE p.id = $1 AND p.deleted_at IS NULL AND u.id = $2 AND u.active`, [projectId, userId]);
    if (!member) throw new NotFoundException("项目或可用账号不存在。");
    await this.db.query(`INSERT INTO project_members (project_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [projectId, userId]);
    return { ok: true };
  }

  async createApplication(projectId: number, input: unknown) {
    const name = textField(input, "name", "应用名称", 120);
    try {
      return await this.db.transaction(async (db) => {
        // Share the project lock with removal so the application cannot land in a deleted project.
        const [project] = await db.query(`SELECT 1 FROM projects WHERE id = $1 AND deleted_at IS NULL FOR SHARE`, [projectId]);
        if (!project) throw new NotFoundException("项目不存在。");
        const [app] = await db.query(`INSERT INTO applications (project_id, name) VALUES ($1, $2) RETURNING id, name`, [projectId, name]);
        return app;
      });
    } catch (error) {
      if (databaseError(error) === "23505") throw new ConflictException("项目中已有同名应用。");
      throw error;
    }
  }

  async application(projectId: number, id: number, user: Principal) {
    const project = await this.projectFor(projectId, user);
    const [[application], environments, targets] = await Promise.all([
      this.db.query(`SELECT id, name FROM applications WHERE project_id = $1 AND id = $2 AND deleted_at IS NULL`, [projectId, id]),
      this.db.query(`SELECT id, kind FROM project_environments WHERE project_id = $1 ORDER BY id`, [projectId]),
      this.db.query(`SELECT ${TARGET_COLUMNS} ${TARGET_FROM} AND t.project_id = $1 AND t.application_id = $2`, [projectId, id]),
    ]);
    if (!application) throw new NotFoundException("应用不存在。");
    return { ...application, project, environments, targets };
  }

  removeApplication(projectId: number, applicationId: number) {
    return this.db.transaction(async (db) => {
      await lockForRemoval(db, `SELECT id FROM applications WHERE id = $1 AND project_id = $2 AND deleted_at IS NULL FOR UPDATE`,
        [applicationId, projectId], "应用不存在。");
      await db.query(`SELECT id FROM deployment_targets WHERE application_id = $1 AND deleted_at IS NULL ORDER BY id FOR UPDATE`,
        [applicationId]);
      await requireNoPendingRelease(db, `t.application_id = $1`, [applicationId], "应用内有发布正在进行，暂不能删除。");
      await db.query(`UPDATE deployment_targets SET deleted_at = now() WHERE application_id = $1 AND deleted_at IS NULL`, [applicationId]);
      await db.query(`UPDATE applications SET deleted_at = now() WHERE id = $1`, [applicationId]);
      return { ok: true };
    });
  }

  listHosts(input: unknown) {
    return fetchPage<HostListEntry>(this.db, input, `${HOST_COLUMNS}, (SELECT count(*)::int FROM deployment_targets t
      WHERE t.host_id = h.id AND t.deleted_at IS NULL) AS "targetCount"`,
      `FROM delivery_hosts h WHERE h.deleted_at IS NULL`, `ORDER BY h.id DESC`);
  }

  hostOptions() {
    return this.db.query(`SELECT id, name, address FROM delivery_hosts WHERE deleted_at IS NULL ORDER BY name, id`);
  }

  async host(id: number) {
    const [host] = await this.db.query<Host[]>(`SELECT ${HOST_COLUMNS} FROM delivery_hosts WHERE id = $1 AND deleted_at IS NULL`, [id]);
    if (!host) throw new NotFoundException("主机不存在。");
    const targets = await this.db.query<(Target & { projectName: string; applicationName: string })[]>(`SELECT ${TARGET_COLUMNS}, p.name AS "projectName", a.name AS "applicationName"
      FROM deployment_targets t ${TARGET_JOINS} JOIN projects p ON p.id = t.project_id
      JOIN applications a ON a.id = t.application_id WHERE t.deleted_at IS NULL AND t.host_id = $1
      ORDER BY t.host_port, t.id`, [id]);
    return { ...host, targets };
  }

  private async inspectPorts(host: HostConnection) {
    return this.remote.ports(host).catch(() => {
      throw new ServiceUnavailableException("无法探测主机端口，请检查 SSH、ss 和 Docker 权限后重试。");
    });
  }

  async hostPorts(id: number) {
    const host = await this.host(id);
    const ports = await this.inspectPorts(host);
    const reserved = host.targets.map(({ id, projectName, applicationName, kind, hostPort, bindAddress }) =>
      ({ id, projectName, applicationName, kind, port: hostPort, address: bindAddress }));
    const available: number[] = [];
    const reservedPorts = new Set(reserved.map(({ port }) => port));
    for (let port = PORT_SUGGESTION.FIRST; port <= PORT_SUGGESTION.LAST && available.length < PORT_SUGGESTION.COUNT; port++) {
      if (!reservedPorts.has(port) && !tcpPortOccupied(ports, port)) available.push(port);
    }
    return { ports, reserved, available, checkedAt: new Date().toISOString() };
  }

  async createHost(input: unknown) {
    const { name, address, sshUser, sshPort, keyRef, fingerprint } = hostFields(input);
    try {
      const [host] = await this.db.query(`INSERT INTO delivery_hosts (name, address, ssh_user, ssh_port, key_ref, fingerprint)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${HOST_COLUMNS}`, [name, address, sshUser, sshPort, keyRef, fingerprint]);
      return host;
    } catch (error) {
      if (databaseError(error) === "23505") throw new ConflictException("此 SSH 地址和端口已登记。");
      throw error;
    }
  }

  async updateHost(id: number, input: unknown) {
    const fields = hostFields(input);
    try {
      return await this.db.transaction(async (db) => {
        const [host] = await db.query<Host[]>(`SELECT ${HOST_COLUMNS} FROM delivery_hosts
          WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, [id]);
        if (!host) throw new NotFoundException("主机不存在。");
        if (sameConnection(host, fields)) {
          await db.query(`UPDATE delivery_hosts SET name = $2 WHERE id = $1`, [id, fields.name]);
          return { ...host, name: fields.name };
        }
        const [target] = await db.query(`SELECT 1 FROM deployment_targets WHERE host_id = $1 AND deleted_at IS NULL LIMIT 1`, [id]);
        if (target) throw new ConflictException("这台主机已绑定部署目标，只能修改名称。");
        const [updated] = await db.query(`WITH saved AS (UPDATE delivery_hosts SET name = $2, address = $3,
          ssh_user = $4, ssh_port = $5, key_ref = $6, fingerprint = $7, checked_at = NULL, check_ok = NULL, check_message = NULL
          WHERE id = $1 RETURNING ${HOST_COLUMNS}) SELECT * FROM saved`,
          [id, fields.name, fields.address, fields.sshUser, fields.sshPort, fields.keyRef, fields.fingerprint]);
        return updated;
      });
    } catch (error) {
      if (databaseError(error) === "23505") throw new ConflictException("此 SSH 地址和端口已登记。");
      throw error;
    }
  }

  removeHost(id: number) {
    return this.db.transaction(async (db) => {
      await lockForRemoval(db, `SELECT id FROM delivery_hosts WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, [id], "主机不存在。");
      const [target] = await db.query(`SELECT 1 FROM deployment_targets WHERE host_id = $1 AND deleted_at IS NULL LIMIT 1`, [id]);
      if (target) throw new ConflictException("这台主机仍绑定部署目标，请先移除部署目标。");
      await db.query(`UPDATE delivery_hosts SET deleted_at = now() WHERE id = $1`, [id]);
      return { ok: true };
    });
  }

  async checkHost(id: number) {
    const host = await this.host(id);
    const result = await this.remote.check(host).then(
      (message) => ({ ok: true, message }),
      (error: unknown) => ({ ok: false, message: error instanceof Error ? error.message : "连接失败。" }),
    );
    const [saved] = await this.db.query(`WITH checked AS (UPDATE delivery_hosts SET checked_at = now(), check_ok = $2, check_message = $3
      WHERE id = $1 AND address = $4 AND ssh_user = $5 AND ssh_port = $6 AND key_ref = $7 AND fingerprint = $8
      RETURNING id) SELECT id FROM checked`,
      [id, result.ok, result.message.slice(0, 2000), host.address, host.sshUser, host.sshPort, host.keyRef, host.fingerprint]);
    if (!saved) throw new ConflictException("主机连接设置已变更，请重新测试连接。");
    return result;
  }

  async saveTarget(projectId: number, applicationId: number, input: unknown) {
    const environmentId = positiveInt(field(input, "environmentId"), "环境");
    const hostId = positiveInt(field(input, "hostId"), "主机");
    try {
      return await this.db.transaction(async (db) => {
        // Share the host and application locks with removal so a target cannot land on a removed row.
        const [scope] = await db.query<HostConnection[]>(`SELECT h.address, h.ssh_user AS "sshUser", h.ssh_port AS "sshPort",
          h.key_ref AS "keyRef", h.fingerprint FROM delivery_hosts h, applications a
          JOIN project_environments e ON e.project_id = a.project_id
          WHERE h.id = $1 AND h.deleted_at IS NULL AND a.id = $2 AND a.project_id = $3 AND e.id = $4 AND a.deleted_at IS NULL
          FOR SHARE OF h, a`, [hostId, applicationId, projectId, environmentId]);
        if (!scope) throw new NotFoundException("应用、环境或主机不存在，或应用与环境不属于同一项目。");
        // Share the target lock with enqueue so it snapshots a complete, committed configuration.
        const [current] = await db.query<Pick<TargetConfig, "hostId" | "hostPort" | "bindAddress">[]>(`SELECT
          host_id AS "hostId", host_port AS "hostPort", bind_address AS "bindAddress"
          FROM deployment_targets WHERE project_id = $1
          AND application_id = $2 AND environment_id = $3 AND deleted_at IS NULL FOR UPDATE`, [projectId, applicationId, environmentId]);
        const config = targetConfig(input, current?.hostId === hostId ? current.hostPort : undefined);
        const sameEntry = current?.hostId === config.hostId && current.hostPort === config.hostPort && current.bindAddress === config.bindAddress;
        if (!sameEntry) {
          const [reserved] = await db.query(`SELECT 1 FROM deployment_targets WHERE host_id = $1 AND host_port = $2
            AND deleted_at IS NULL AND (project_id, application_id, environment_id) <> ($3, $4, $5)`,
          [config.hostId, config.hostPort, projectId, applicationId, environmentId]);
          if (reserved || tcpPortOccupied(await this.inspectPorts(scope), config.hostPort)) {
            throw new ConflictException("该 TCP 端口已被其他服务或部署目标占用，请选择空闲端口。");
          }
        }
        const [target] = await db.query(`INSERT INTO deployment_targets AS t
          (project_id, application_id, environment_id, host_id, host_port, container_port, bind_address, health_path)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (application_id, environment_id) WHERE deleted_at IS NULL DO UPDATE SET host_id = excluded.host_id,
            host_port = excluded.host_port, container_port = excluded.container_port, bind_address = excluded.bind_address,
            health_path = excluded.health_path
          WHERE t.project_id = excluded.project_id AND (NOT EXISTS (SELECT 1 FROM releases r WHERE r.target_id = t.id) OR
            (t.host_id = excluded.host_id AND t.host_port = excluded.host_port AND t.bind_address = excluded.bind_address))
            AND NOT EXISTS (SELECT 1 FROM releases r WHERE r.target_id = t.id AND r.status IN ($9, $10))
          RETURNING t.id`, [projectId, applicationId, environmentId, config.hostId, config.hostPort,
          config.containerPort, config.bindAddress, config.healthPath, RELEASE_STATUS.QUEUED, RELEASE_STATUS.RUNNING]);
        if (!target) throw new ConflictException("已有发布记录的目标保留原主机和入口，发布进行中时配置不可编辑。");
        return target;
      });
    } catch (error) {
      if (databaseError(error) === "23505") throw new ConflictException("该主机端口已被其他目标使用。");
      throw error;
    }
  }

  removeTarget(projectId: number, applicationId: number, targetId: string) {
    return this.db.transaction(async (db) => {
      await lockForRemoval(db, `SELECT id FROM deployment_targets
        WHERE id = $1 AND project_id = $2 AND application_id = $3 AND deleted_at IS NULL FOR UPDATE`,
        [targetId, projectId, applicationId], "部署目标不存在。");
      await requireNoPendingRelease(db, `t.id = $1`, [targetId], "该目标有发布正在进行，暂不能移除。");
      await db.query(`UPDATE deployment_targets SET deleted_at = now() WHERE id = $1`, [targetId]);
      return { ok: true };
    });
  }

  listReleases(user: Principal, filters: { projectId?: number; applicationId?: number; kind?: EnvironmentKind }, input: unknown) {
    return fetchPage<Release>(this.db, input, RELEASE_COLUMNS, `${RELEASE_FROM}
      AND ($1 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = t.project_id AND m.user_id = $2))
      AND ($3::integer IS NULL OR t.project_id = $3) AND ($4::integer IS NULL OR t.application_id = $4)
      AND ($5::text IS NULL OR e.kind = $5)`, `ORDER BY r.created_at DESC, r.id DESC`,
      [user.role === USER_ROLE.ADMIN, user.id, filters.projectId, filters.applicationId, filters.kind]);
  }

  async release(id: string, user: Principal) {
    const [release] = await this.db.query<(Release & { repositoryId: number | null })[]>(`SELECT ${RELEASE_COLUMNS}, r.logs, r.config,
      h.name AS "hostName", h.address AS "hostAddress", repository.id AS "repositoryId"
      FROM releases r ${RELEASE_JOINS} JOIN delivery_hosts h ON h.id = t.host_id
      LEFT JOIN git_repositories repository ON repository.project_id = t.project_id AND repository.full_name = b.repository
      WHERE r.id = $1 AND t.deleted_at IS NULL
      AND ($2 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = t.project_id AND m.user_id = $3))`,
      [id, user.role === USER_ROLE.ADMIN, user.id]);
    if (!release) throw new NotFoundException("发布不存在或无权访问。");
    return { ...release, commitUrl: release.repository && release.commitSha ? giteaLinks(release.repository, release.commitSha).commitUrl : null };
  }

  async releaseOutput(id: string, user: Principal) {
    const release = await this.release(id, user);
    if (!release.current) throw new ConflictException("应用日志仅可从当前运行版本读取。");
    const host = await this.host(release.config.hostId);
    return { output: await this.remote.output(host, id).catch(() => {
      throw new ConflictException("暂时无法读取该运行实例的日志。");
    }) };
  }

  async enqueue(targetId: string, user: Principal, input: unknown, rollback?: Release, build?: BuildArtifact) {
    const image = rollback?.image ?? build?.image ?? imageReference(input);
    const source = rollback || build ? IMAGE_SOURCE.LOCAL : imageSource(input);
    try {
      return await this.db.transaction(async (db) => {
        const [target] = await db.query<Target[]>(`SELECT ${TARGET_COLUMNS} FROM deployment_targets t ${TARGET_JOINS}
          WHERE t.id = $1 AND t.deleted_at IS NULL AND ($2 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = t.project_id AND m.user_id = $3))
          FOR UPDATE OF t`, [targetId, user.role === USER_ROLE.ADMIN, user.id]);
        if (!target) throw new NotFoundException("部署目标不存在或无权访问。");
        if (build && (target.kind !== ENVIRONMENT.TEST || target.hostId !== build.hostId)) {
          throw new ConflictException("构建的测试主机已变更。");
        }
        if (target.kind === ENVIRONMENT.PRODUCTION && user.role !== USER_ROLE.ADMIN) {
          throw new ForbiddenException("生产环境由平台管理员发布。");
        }
        if (rollback && target.currentReleaseId === rollback.id) throw new ConflictException("所选版本已在运行。");
        const { hostId, hostPort, containerPort, bindAddress, healthPath } = rollback?.config ?? target;
        const config: TargetConfig = { hostId, hostPort, containerPort, bindAddress, healthPath };
        const [release] = await db.query(`INSERT INTO releases (target_id, actor_id, image, image_id, rollback_of, config, image_source, build_id)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, status`,
        [targetId, user.id, image, rollback?.imageId ?? build?.imageId, rollback?.id, config, source, rollback?.buildId ?? build?.id]);
        if (build) {
          const [finished] = await db.query(`WITH updated AS (UPDATE builds SET status=$2, logs=$3, finished_at=now()
            WHERE id=$1 AND status=$4 RETURNING id) SELECT id FROM updated`, [build.id, RELEASE_STATUS.SUCCEEDED, build.logs, RELEASE_STATUS.RUNNING]);
          if (!finished) throw new ConflictException("构建已结束，无法重复入队。");
        }
        return release;
      });
    } catch (error) {
      if (databaseError(error) === "23505") throw new ConflictException("该目标已有发布在排队或运行中。");
      throw error;
    }
  }

  async rollback(id: string, user: Principal) {
    const release = await this.release(id, user);
    if (release.status !== RELEASE_STATUS.SUCCEEDED || !release.imageId) throw new ConflictException("请选择成功发布的历史版本。");
    return this.enqueue(release.targetId, user, undefined, release);
  }
}
