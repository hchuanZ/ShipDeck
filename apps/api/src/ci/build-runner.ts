import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import type { Principal } from "../auth/auth-access.js";
import { USER_ROLE } from "../auth/user.entity.js";
import database from "../database/data-source.js";
import { ENVIRONMENT, LOG_LIMIT, RELEASE_STATUS, type HostConnection } from "../delivery/delivery-model.js";
import { DeliveryService } from "../delivery/delivery.service.js";
import { RemoteDocker } from "../delivery/remote-docker.js";
import { BUILD_TRIGGER, giteaRequest } from "./gitea.js";

const BUILD_QUEUE_LOCK = 3413;
const BUILD_LIMIT_MS = 10 * 60_000;
const SOURCE_LIMIT_BYTES = 40 * 1024 * 1024;
const REFRESH_MS = 1000;
const BUILD_PLATFORM = "linux/amd64";
type Job = { id: string; applicationId: number; targetId: string; actorId: number; repository: string; commitSha: string;
  trigger: string; contextPath: string; dockerfilePath: string };
type Destination = HostConnection & { hostId: number; username: string; role: Principal["role"] };

function run(command: string, args: string[], signal: AbortSignal, append: (text: string) => void) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { signal, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.setEncoding("utf8").on("data", append);
    child.stderr.setEncoding("utf8").on("data", append);
    let failure: Error | undefined;
    child.once("error", (error) => { failure = error; });
    child.once("close", (code) => {
      if (failure) reject(failure);
      else if (code === 0) resolve();
      else reject(new Error(`${command} 执行失败（退出码 ${code}）。`));
    });
  });
}

async function unpack(job: Job, archive: string, context: string, signal: AbortSignal, append: (text: string) => void) {
  const response = await giteaRequest(job.repository, `/archive/${job.commitSha}.tar.gz`, 120_000);
  if (!response.body) throw new Error("Gitea 未返回源码压缩包。");
  const body = response.body as unknown as AsyncIterable<Uint8Array>;
  const limited = Readable.from((async function* () {
    let size = 0;
    for await (const chunk of body) {
      size += chunk.byteLength;
      if (size > SOURCE_LIMIT_BYTES) throw new Error("源码压缩包超过 40 MiB。");
      yield chunk;
    }
  })());
  await pipeline(limited, createWriteStream(archive, { flags: "wx", mode: 0o600 }), { signal });
  await mkdir(context);
  await run("tar", ["-xzf", archive, "-C", context, "--strip-components=1", "--no-same-owner", "--no-same-permissions"], signal, append);
}

async function destination(job: Job): Promise<Destination> {
  const [target] = await database.query<Destination[]>(`SELECT h.id AS "hostId", h.address, h.ssh_user AS "sshUser", h.ssh_port AS "sshPort",
      h.key_ref AS "keyRef", h.fingerprint, u.role, u.username FROM deployment_targets t
    JOIN project_environments e ON e.id=t.environment_id JOIN delivery_hosts h ON h.id=t.host_id
    JOIN applications a ON a.id=t.application_id JOIN projects p ON p.id=t.project_id JOIN users u ON u.id=$3
    WHERE t.id=$1 AND t.application_id=$2 AND e.kind=$4 AND h.deleted_at IS NULL AND t.deleted_at IS NULL
      AND a.deleted_at IS NULL AND p.deleted_at IS NULL AND u.active AND (u.role=$5 OR ($6=$7 AND EXISTS (
        SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=u.id)))`,
  [job.targetId, job.applicationId, job.actorId, ENVIRONMENT.TEST, USER_ROLE.ADMIN, job.trigger, BUILD_TRIGGER.MANUAL]);
  if (!target) throw new Error("测试目标或操作人的项目权限已变更。");
  return target;
}

async function sourcePath(source: string, path: string, directory: boolean) {
  const root = await realpath(source);
  const full = await realpath(join(root, path)).catch(() => { throw new Error(`仓库中找不到 ${path}。`); });
  const within = relative(root, full);
  if (isAbsolute(within) || within === ".." || within.startsWith(`..${sep}`)) {
    throw new Error("构建路径必须位于仓库内。");
  }
  const type = await stat(full);
  if (directory ? !type.isDirectory() : !type.isFile()) throw new Error(`构建路径 ${path} 的类型不正确。`);
  return full;
}

async function execute(job: Job, buildkit: string, remote: RemoteDocker, delivery: DeliveryService, shutdown: AbortSignal) {
  let logs = "";
  const append = (text: string) => { logs = (logs + text).slice(-LOG_LIMIT); };
  let writes = Promise.resolve();
  const logTimer = setInterval(() => {
    const snapshot = logs;
    writes = writes.then(async () => {
      await database.query(`UPDATE builds SET logs=$2 WHERE id=$1 AND status=$3`, [job.id, snapshot, RELEASE_STATUS.RUNNING]);
    }).catch((error: unknown) => console.error(error));
  }, REFRESH_MS);
  const signal = AbortSignal.any([shutdown, AbortSignal.timeout(BUILD_LIMIT_MS)]);
  let directory: string | undefined;
  try {
    await destination(job);
    directory = await mkdtemp(join(tmpdir(), "shipdeck-build-"));
    const source = join(directory, "source");
    const archive = join(directory, "image.tar");
    const image = `shipdeck-ci/app-${job.applicationId}:${job.commitSha.slice(0, 12)}-${job.id}`;
    append(`检出 ${job.repository} 的提交 ${job.commitSha}。\n`);
    await unpack(job, join(directory, "source.tar.gz"), source, signal, append);
    const [context, dockerfile] = await Promise.all([sourcePath(source, job.contextPath, true), sourcePath(source, job.dockerfilePath, false)]);
    append(`使用 ${job.dockerfilePath} 构建 ${BUILD_PLATFORM} 镜像（构建目录 ${job.contextPath}）。\n`);
    await run("buildctl", ["--addr", buildkit, "build", "--frontend", "dockerfile.v0", "--local", `context=${context}`,
      "--local", `dockerfile=${dirname(dockerfile)}`, "--opt", `filename=${basename(dockerfile)}`,
      "--opt", `platform=${BUILD_PLATFORM}`, "--progress", "plain", "--output", `type=docker,name=${image},dest=${archive}`], signal, append);
    const target = await destination(job);
    append("通过 SSH 将镜像导入测试主机。\n");
    const imageId = await remote.importImage(target, archive, image, signal, append);
    append(`镜像 ${imageId} 已就绪，提交测试发布。\n`);
    await delivery.enqueue(job.targetId, { id: job.actorId, username: target.username, role: target.role, avatarVersion: null },
      undefined, undefined, { id: job.id, image, imageId, hostId: target.hostId, logs });
  } catch (error) {
    append(`\n${error instanceof Error ? error.message : "构建失败。"}\n`);
    if (!shutdown.aborted) {
      await database.query(`UPDATE builds SET status=$2, logs=$3, finished_at=now() WHERE id=$1 AND status=$4`,
        [job.id, RELEASE_STATUS.FAILED, logs, RELEASE_STATUS.RUNNING]);
    }
  } finally {
    clearInterval(logTimer);
    await writes;
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}

async function tick(buildkit: string, remote: RemoteDocker, delivery: DeliveryService, signal: AbortSignal) {
  const runner = database.createQueryRunner();
  await runner.connect();
  let locked = false;
  try {
    const [lock] = await runner.query(`SELECT pg_try_advisory_lock($1) AS locked`, [BUILD_QUEUE_LOCK]);
    locked = lock.locked;
    if (!locked || signal.aborted) return;
    const [job] = await runner.query(`WITH next AS (
      SELECT b.id FROM builds b WHERE b.status IN ($1,$2) AND NOT EXISTS (
        SELECT 1 FROM releases r WHERE r.target_id=b.target_id AND r.status IN ($1,$2))
      ORDER BY b.created_at, b.id LIMIT 1), claimed AS (
      UPDATE builds b SET status=$2 FROM next WHERE b.id=next.id RETURNING b.id, b.application_id AS "applicationId",
        b.target_id AS "targetId", b.actor_id AS "actorId", b.repository, b.commit_sha AS "commitSha", b.trigger,
        b.context_path AS "contextPath", b.dockerfile_path AS "dockerfilePath")
      SELECT * FROM claimed`,
    [RELEASE_STATUS.QUEUED, RELEASE_STATUS.RUNNING]);
    if (job) await execute(job, buildkit, remote, delivery, signal);
  } finally {
    try { if (locked) await runner.query(`SELECT pg_advisory_unlock($1)`, [BUILD_QUEUE_LOCK]); }
    finally { await runner.release(); }
  }
}

async function main() {
  const buildkit = process.env.SHIPDECK_BUILDKIT_ADDR;
  if (!buildkit) throw new Error("Set SHIPDECK_BUILDKIT_ADDR for the CI runner.");
  const shutdown = new AbortController();
  process.once("SIGINT", () => shutdown.abort());
  process.once("SIGTERM", () => shutdown.abort());
  await database.initialize();
  try {
    const remote = new RemoteDocker();
    const delivery = new DeliveryService(database, remote);
    while (!shutdown.signal.aborted) {
      await tick(buildkit, remote, delivery, shutdown.signal).catch((error: unknown) => console.error(error));
      await sleep(REFRESH_MS, undefined, { signal: shutdown.signal }).catch(() => {});
    }
  } finally {
    await database.destroy();
  }
}

void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
