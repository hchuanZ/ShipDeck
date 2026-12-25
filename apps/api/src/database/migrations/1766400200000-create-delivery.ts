import type { MigrationInterface, QueryRunner } from "typeorm";

export class CreateDelivery1766400200000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE project_members (
        project_id integer REFERENCES projects(id) ON DELETE CASCADE,
        user_id integer REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (project_id, user_id)
      );
      CREATE INDEX project_members_user_idx ON project_members (user_id, project_id);
      CREATE TABLE project_environments (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        project_id integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        kind text NOT NULL CHECK (kind IN ('test', 'production')),
        UNIQUE (project_id, kind), UNIQUE (project_id, id)
      );
      INSERT INTO project_environments (project_id, kind)
        SELECT id, kind FROM projects CROSS JOIN (VALUES ('test'), ('production')) AS defaults(kind);
      CREATE TABLE applications (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        project_id integer NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name varchar(120) NOT NULL,
        UNIQUE (project_id, name), UNIQUE (project_id, id)
      );
      CREATE TABLE delivery_hosts (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        name varchar(120) NOT NULL,
        address varchar(253) NOT NULL,
        ssh_user varchar(64) NOT NULL,
        ssh_port integer NOT NULL CHECK (ssh_port BETWEEN 1 AND 65535),
        key_ref varchar(80) NOT NULL,
        fingerprint varchar(60) NOT NULL,
        checked_at timestamptz,
        check_ok boolean,
        check_message text,
        UNIQUE (address, ssh_port)
      );
      CREATE TABLE deployment_targets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id integer NOT NULL,
        application_id integer NOT NULL,
        environment_id integer NOT NULL,
        host_id integer NOT NULL REFERENCES delivery_hosts(id),
        host_port integer NOT NULL CHECK (host_port BETWEEN 1 AND 65535),
        container_port integer NOT NULL CHECK (container_port BETWEEN 1 AND 65535),
        bind_address text NOT NULL CHECK (bind_address IN ('127.0.0.1', '0.0.0.0')),
        health_path varchar(180) NOT NULL,
        current_release_id uuid,
        FOREIGN KEY (project_id, application_id) REFERENCES applications(project_id, id),
        FOREIGN KEY (project_id, environment_id) REFERENCES project_environments(project_id, id),
        UNIQUE (application_id, environment_id), UNIQUE (host_id, host_port)
      );
      CREATE TABLE releases (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        target_id uuid NOT NULL REFERENCES deployment_targets(id),
        actor_id integer NOT NULL REFERENCES users(id),
        image varchar(400) NOT NULL,
        image_id varchar(80),
        rollback_of uuid REFERENCES releases(id),
        status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
        config jsonb NOT NULL,
        logs text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        retry_at timestamptz NOT NULL DEFAULT now(),
        started_at timestamptz,
        finished_at timestamptz
      );
      CREATE INDEX releases_target_history_idx ON releases (target_id, created_at DESC);
      CREATE UNIQUE INDEX releases_target_pending_idx ON releases (target_id) WHERE status IN ('queued', 'running');
      ALTER TABLE deployment_targets ADD FOREIGN KEY (current_release_id) REFERENCES releases(id);
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query("ALTER TABLE deployment_targets DROP CONSTRAINT deployment_targets_current_release_id_fkey");
    await db.query("DROP TABLE releases, deployment_targets, delivery_hosts, applications, project_environments, project_members");
  }
}
