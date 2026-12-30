import type { MigrationInterface, QueryRunner } from "typeorm";

export class MovePipelinesToRepositories1766400700000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE git_repositories (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        project_id integer NOT NULL REFERENCES projects(id),
        full_name text NOT NULL,
        hook_secret text NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
        UNIQUE (project_id, full_name)
      );
      INSERT INTO git_repositories (project_id, full_name)
        SELECT DISTINCT a.project_id, p.repository FROM gitea_pipelines p JOIN applications a ON a.id=p.application_id;
      ALTER TABLE gitea_pipelines ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid(),
        ADD COLUMN repository_id integer REFERENCES git_repositories(id),
        ADD COLUMN name text NOT NULL DEFAULT '测试发布',
        ADD COLUMN context_path text NOT NULL DEFAULT '.', ADD COLUMN dockerfile_path text NOT NULL DEFAULT 'Dockerfile',
        ADD COLUMN enabled boolean NOT NULL DEFAULT true, ADD COLUMN legacy_application_id integer,
        ALTER COLUMN hook_secret DROP NOT NULL;
      UPDATE gitea_pipelines p SET repository_id=r.id FROM git_repositories r, applications a
        WHERE a.id=p.application_id AND r.project_id=a.project_id AND r.full_name=p.repository;
      UPDATE gitea_pipelines p SET name=a.name || ' · 测试发布', legacy_application_id=p.application_id
        FROM applications a WHERE a.id=p.application_id;
      ALTER TABLE builds DROP CONSTRAINT builds_application_id_fkey,
        ADD CONSTRAINT builds_application_id_fkey FOREIGN KEY (application_id) REFERENCES applications(id),
        ADD COLUMN pipeline_id uuid, ADD COLUMN pipeline_name text,
        ADD COLUMN context_path text NOT NULL DEFAULT '.', ADD COLUMN dockerfile_path text NOT NULL DEFAULT 'Dockerfile';
      UPDATE builds b SET pipeline_id=p.id, pipeline_name=p.name FROM gitea_pipelines p
        WHERE p.application_id=b.application_id AND p.repository=b.repository;
      ALTER TABLE gitea_pipelines DROP CONSTRAINT gitea_pipelines_pkey, ADD PRIMARY KEY (id),
        ALTER COLUMN repository_id SET NOT NULL, DROP COLUMN repository;
      CREATE INDEX gitea_pipelines_repo_idx ON gitea_pipelines (repository_id, id);
      CREATE UNIQUE INDEX gitea_pipelines_legacy_hook_idx ON gitea_pipelines (legacy_application_id) WHERE hook_secret IS NOT NULL;
      ALTER TABLE builds ADD CONSTRAINT builds_pipeline_id_fkey FOREIGN KEY (pipeline_id) REFERENCES gitea_pipelines(id);
      CREATE INDEX builds_pipeline_created_idx ON builds (pipeline_id, created_at DESC);
      DROP INDEX builds_push_commit_idx;
      CREATE UNIQUE INDEX builds_push_commit_idx ON builds (pipeline_id, branch, commit_sha) WHERE trigger = 'push';
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM gitea_pipelines WHERE hook_secret IS NULL OR NOT enabled OR context_path <> '.' OR dockerfile_path <> 'Dockerfile')
          OR EXISTS (SELECT 1 FROM git_repositories r WHERE NOT EXISTS (SELECT 1 FROM gitea_pipelines p WHERE p.repository_id=r.id))
          OR EXISTS (SELECT 1 FROM builds WHERE context_path <> '.' OR dockerfile_path <> 'Dockerfile')
          OR EXISTS (SELECT 1 FROM gitea_pipelines WHERE application_id <> legacy_application_id) THEN
          RAISE EXCEPTION 'Repository pipeline data cannot be represented by the previous schema';
        END IF;
      END $$;
      DROP INDEX builds_push_commit_idx;
      ALTER TABLE builds DROP COLUMN pipeline_id, DROP COLUMN pipeline_name, DROP COLUMN context_path, DROP COLUMN dockerfile_path,
        DROP CONSTRAINT builds_application_id_fkey;
      ALTER TABLE gitea_pipelines ADD COLUMN repository text;
      UPDATE gitea_pipelines p SET repository=r.full_name FROM git_repositories r WHERE r.id=p.repository_id;
      ALTER TABLE gitea_pipelines DROP CONSTRAINT gitea_pipelines_pkey, DROP COLUMN id, DROP COLUMN repository_id,
        DROP COLUMN name, DROP COLUMN context_path, DROP COLUMN dockerfile_path, DROP COLUMN enabled,
        ALTER COLUMN repository SET NOT NULL, ALTER COLUMN hook_secret SET NOT NULL, ADD PRIMARY KEY (application_id);
      ALTER TABLE gitea_pipelines DROP COLUMN legacy_application_id;
      ALTER TABLE builds ADD CONSTRAINT builds_application_id_fkey FOREIGN KEY (application_id) REFERENCES gitea_pipelines(application_id);
      CREATE UNIQUE INDEX builds_push_commit_idx ON builds (application_id, repository, branch, commit_sha) WHERE trigger = 'push';
      DROP TABLE git_repositories;
    `);
  }
}
