import { Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { DataSource } from "typeorm";
import { USER_ROLE } from "../auth/user.entity.js";
import { textField } from "../validation.js";

export const GIT_ROUTE = { transport: "/git", tokens: "git-tokens" } as const;
export const GIT_OPERATION = { fetch: "fetch", push: "push" } as const;
export type GitOperation = (typeof GIT_OPERATION)[keyof typeof GIT_OPERATION];
const TOKEN_PREFIX = "sdgit_";
const TOKEN_BYTES = 32;
const TOKEN_TTL_DAYS = 90;
const TOKEN_PATTERN = new RegExp(`^${TOKEN_PREFIX}[a-zA-Z0-9_-]{${Math.ceil(TOKEN_BYTES * 4 / 3)}}$`);
const TOKEN_COLUMNS = `id,name,created_at AS "createdAt", expires_at AS "expiresAt", last_used_at AS "lastUsedAt", revoked_at AS "revokedAt"`;

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function gitTransport() {
  const origin = process.env.SHIPDECK_GITEA_URL;
  const username = process.env.SHIPDECK_GITEA_GIT_USER;
  const token = process.env.SHIPDECK_GITEA_GIT_TOKEN;
  return origin && username && token ? { origin, username, token } : null;
}

export function gitClonePath(projectSlug: string, fullName: string) {
  if (!gitTransport()) return null;
  const [owner, repo] = fullName.split("/");
  return `${GIT_ROUTE.transport}/${encodeURIComponent(projectSlug)}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}.git`;
}

type Credential = { id: string; userId: number };
type Repository = { id: number; fullName: string };

@Injectable()
export class GitCredentialsService {
  constructor(private readonly db: DataSource) {}

  async list(userId: number) {
    const items = await this.db.query(`SELECT ${TOKEN_COLUMNS} FROM git_credentials WHERE user_id=$1
      AND revoked_at IS NULL ORDER BY created_at DESC, id DESC`, [userId]);
    return { enabled: Boolean(gitTransport()), items };
  }

  async create(userId: number, input: unknown) {
    if (!gitTransport()) throw new ServiceUnavailableException("此实例尚未启用 Git 令牌访问。");
    const name = textField(input, "name", "令牌名称", 80);
    const token = TOKEN_PREFIX + randomBytes(TOKEN_BYTES).toString("base64url");
    const [row] = await this.db.query(`INSERT INTO git_credentials (user_id,name,digest,expires_at)
      SELECT id,$2,$3,now() + ($4 * interval '1 day') FROM users WHERE id=$1 AND active RETURNING ${TOKEN_COLUMNS}`,
    [userId, name, digest(token), TOKEN_TTL_DAYS]);
    if (!row) throw new NotFoundException("账号不可用。");
    return { ...row, token };
  }

  async revoke(userId: number, id: string) {
    const [row] = await this.db.query(`WITH changed AS (UPDATE git_credentials SET revoked_at=COALESCE(revoked_at,now())
      WHERE id=$1 AND user_id=$2 RETURNING id) SELECT id FROM changed`, [id, userId]);
    if (!row) throw new NotFoundException("令牌不存在。");
    return { ok: true };
  }

  async credential(authorization: string | undefined) {
    if (!authorization || authorization.length > 512 || !/^Basic [a-zA-Z0-9+/]+={0,2}$/i.test(authorization)) return null;
    const text = Buffer.from(authorization.slice(6), "base64").toString("utf8");
    const separator = text.indexOf(":");
    if (separator < 1) return null;
    const username = text.slice(0, separator);
    const token = text.slice(separator + 1);
    if (!TOKEN_PATTERN.test(token)) return null;
    const [row] = await this.db.query<Credential[]>(`SELECT c.id,c.user_id AS "userId"
      FROM git_credentials c JOIN users u ON u.id=c.user_id
      WHERE c.digest=$1 AND u.username=$2 AND u.active AND c.revoked_at IS NULL AND c.expires_at>now()`, [digest(token), username]);
    return row ?? null;
  }

  async repository(projectSlug: string, fullName: string, credential: Credential, operation: GitOperation | null) {
    const [row] = await this.db.query<Repository[]>(`SELECT r.id,r.full_name AS "fullName" FROM git_repositories r
      JOIN projects p ON p.id=r.project_id JOIN git_credentials c ON c.id=$3 JOIN users u ON u.id=c.user_id
      WHERE p.slug=$1 AND r.full_name=$2 AND p.deleted_at IS NULL AND u.active AND c.revoked_at IS NULL AND c.expires_at>now()
      AND (u.role=$4 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=u.id))`,
    [projectSlug, fullName, credential.id, USER_ROLE.ADMIN]);
    if (!row) return null;
    if (operation) {
      await this.db.query(`WITH touched AS (UPDATE git_credentials SET last_used_at=now()
        WHERE id=$1 AND revoked_at IS NULL AND expires_at>now() RETURNING id)
        INSERT INTO git_access_events (credential_id,user_id,repository_id,operation) SELECT id,$2,$3,$4 FROM touched`,
      [credential.id, credential.userId, row.id, operation]);
    }
    return row;
  }
}
