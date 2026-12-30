import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddGiteaBuilds1766400600000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE gitea_pipelines (
        application_id integer PRIMARY KEY REFERENCES applications(id),
        target_id uuid NOT NULL REFERENCES deployment_targets(id),
        actor_id integer NOT NULL REFERENCES users(id),
        repository text NOT NULL,
        branch text NOT NULL,
        hook_secret text NOT NULL
      );
      CREATE TABLE builds (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        application_id integer NOT NULL REFERENCES gitea_pipelines(application_id),
        target_id uuid NOT NULL REFERENCES deployment_targets(id),
        actor_id integer NOT NULL REFERENCES users(id),
        repository text NOT NULL,
        branch text NOT NULL,
        commit_sha text NOT NULL CHECK (commit_sha ~ '^[0-9a-f]{40}$'),
        trigger text NOT NULL CHECK (trigger IN ('push', 'manual')),
        status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
        logs text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        finished_at timestamptz
      );
      CREATE INDEX builds_application_created_idx ON builds (application_id, created_at DESC);
      CREATE INDEX builds_queue_idx ON builds (created_at) WHERE status IN ('queued', 'running');
      CREATE UNIQUE INDEX builds_push_commit_idx ON builds (application_id, repository, branch, commit_sha) WHERE trigger = 'push';
      ALTER TABLE releases ADD COLUMN build_id uuid REFERENCES builds(id);
      CREATE UNIQUE INDEX releases_build_idx ON releases (build_id) WHERE build_id IS NOT NULL AND rollback_of IS NULL;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE releases DROP COLUMN build_id; DROP TABLE builds; DROP TABLE gitea_pipelines;`);
  }
}
