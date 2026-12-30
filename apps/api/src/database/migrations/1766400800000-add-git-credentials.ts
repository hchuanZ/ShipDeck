import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddGitCredentials1766400800000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE git_credentials (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id integer NOT NULL REFERENCES users(id),
        name text NOT NULL,
        digest text NOT NULL UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        last_used_at timestamptz,
        revoked_at timestamptz
      );
      CREATE INDEX git_credentials_user_idx ON git_credentials (user_id, created_at DESC);
      CREATE TABLE git_access_events (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        credential_id uuid NOT NULL REFERENCES git_credentials(id),
        user_id integer NOT NULL REFERENCES users(id),
        repository_id integer NOT NULL REFERENCES git_repositories(id),
        operation text NOT NULL CHECK (operation IN ('fetch', 'push')),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX git_access_events_repo_idx ON git_access_events (repository_id, created_at DESC);
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP TABLE git_access_events; DROP TABLE git_credentials;`);
  }
}
