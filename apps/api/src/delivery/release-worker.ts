import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { DataSource } from "typeorm";
import { LOG_LIMIT, RELEASE_STATUS, type HostConnection, type ImageSource, type TargetConfig } from "./delivery-model.js";
import { RemoteDeploymentRejected, RemoteDocker } from "./remote-docker.js";

const QUEUE_LOCK = 3412;
const TICK_MS = 1000;
const RETRY_SECONDS = 30;

type Job = {
  id: string; targetId: string; image: string; imageId: string | null; imageSource: ImageSource; config: TargetConfig;
  logs: string; startedAt: Date | null;
} & HostConnection;

@Injectable()
export class ReleaseWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ReleaseWorker.name);
  private readonly controller = new AbortController();
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<void>;

  constructor(private readonly db: DataSource, private readonly remote: RemoteDocker) {}

  onApplicationBootstrap() {
    this.timer = setInterval(() => {
      if (this.active) return;
      this.active = this.tick().catch((error: unknown) => this.logger.error(error)).finally(() => { this.active = undefined; });
    }, TICK_MS);
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    this.controller.abort();
    await this.active;
  }

  private async tick() {
    const runner = this.db.createQueryRunner();
    await runner.connect();
    let locked = false;
    try {
      const [lock] = await runner.query(`SELECT pg_try_advisory_lock($1) AS acquired`, [QUEUE_LOCK]);
      locked = Boolean(lock.acquired);
      if (!locked || this.controller.signal.aborted) return;
      const [job] = await runner.manager.query<Job[]>(`SELECT r.id, r.target_id AS "targetId", r.image, r.image_id AS "imageId", r.image_source AS "imageSource",
          r.config, r.logs, r.started_at AS "startedAt", h.address, h.ssh_user AS "sshUser", h.ssh_port AS "sshPort",
          h.key_ref AS "keyRef", h.fingerprint FROM releases r
        JOIN delivery_hosts h ON h.id = (r.config->>'hostId')::integer
        WHERE r.status IN ($1, $2) AND r.retry_at <= now() ORDER BY r.created_at LIMIT 1`,
        [RELEASE_STATUS.QUEUED, RELEASE_STATUS.RUNNING]);
      if (!job) return;
      await runner.query(`UPDATE releases SET status = $2, started_at = COALESCE(started_at, now()) WHERE id = $1`,
        [job.id, RELEASE_STATUS.RUNNING]);

      let logs = job.logs;
      const append = (text: string) => { logs = (logs + text).slice(-LOG_LIMIT); };
      append(job.startedAt ? "\n重新核对远程发布状态。\n" : "准备连接部署主机。\n");
      let writes = Promise.resolve();
      const persist = () => {
        const snapshot = logs;
        writes = writes.then(async () => {
          await runner.query(`UPDATE releases SET logs = $2 WHERE id = $1`, [job.id, snapshot]);
        }).catch((error: unknown) => { this.logger.error(error); });
      };
      persist();
      const streamTimer = setInterval(persist, TICK_MS);
      let imageId: string | undefined;
      let rejected = false;
      try {
        imageId = await this.remote.deploy(job, job.config, job, this.controller.signal, append);
      } catch (error) {
        append(`\n${error instanceof Error ? error.message : "远程发布失败。"}\n`);
        rejected = error instanceof RemoteDeploymentRejected;
      } finally {
        clearInterval(streamTimer);
        await writes;
      }
      if (imageId) {
        await runner.startTransaction();
        try {
          await runner.query(`UPDATE releases SET status = $2, image_id = $3, logs = $4, finished_at = now() WHERE id = $1`,
            [job.id, RELEASE_STATUS.SUCCEEDED, imageId, logs]);
          await runner.query(`UPDATE deployment_targets SET current_release_id = $1 WHERE id = $2`, [job.id, job.targetId]);
          await runner.commitTransaction();
        } catch (error) {
          await runner.rollbackTransaction();
          throw error;
        }
      } else if (rejected && !this.controller.signal.aborted) {
        await runner.query(`UPDATE releases SET status = $2, logs = $3, finished_at = now() WHERE id = $1`,
          [job.id, RELEASE_STATUS.FAILED, logs]);
      } else {
        await runner.query(`UPDATE releases SET logs = $2, retry_at = now() + ($3 * interval '1 second') WHERE id = $1`,
          [job.id, logs, RETRY_SECONDS]);
      }
    } finally {
      try { if (locked) await runner.query(`SELECT pg_advisory_unlock($1)`, [QUEUE_LOCK]); }
      finally { await runner.release(); }
    }
  }
}
