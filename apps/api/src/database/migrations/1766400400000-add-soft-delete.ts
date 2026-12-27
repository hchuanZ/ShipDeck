import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddSoftDelete1766400400000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE projects ADD COLUMN deleted_at timestamptz;
      ALTER TABLE applications ADD COLUMN deleted_at timestamptz;
      ALTER TABLE delivery_hosts ADD COLUMN deleted_at timestamptz;
      ALTER TABLE deployment_targets ADD COLUMN deleted_at timestamptz;
      ALTER TABLE projects DROP CONSTRAINT uq_projects_slug;
      CREATE UNIQUE INDEX uq_projects_slug_active ON projects (slug) WHERE deleted_at IS NULL;
      ALTER TABLE applications DROP CONSTRAINT applications_project_id_name_key;
      CREATE UNIQUE INDEX uq_applications_project_name_active ON applications (project_id, name) WHERE deleted_at IS NULL;
      ALTER TABLE delivery_hosts DROP CONSTRAINT delivery_hosts_address_ssh_port_key;
      CREATE UNIQUE INDEX uq_delivery_hosts_address_port_active ON delivery_hosts (address, ssh_port) WHERE deleted_at IS NULL;
      ALTER TABLE deployment_targets DROP CONSTRAINT deployment_targets_application_id_environment_id_key;
      CREATE UNIQUE INDEX uq_deployment_targets_application_environment_active
        ON deployment_targets (application_id, environment_id) WHERE deleted_at IS NULL;
      ALTER TABLE deployment_targets DROP CONSTRAINT deployment_targets_host_id_host_port_key;
      CREATE UNIQUE INDEX uq_deployment_targets_host_port_active
        ON deployment_targets (host_id, host_port) WHERE deleted_at IS NULL;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    // The restored constraints cover every row, so soft-deleted rows are discarded first.
    // Targets point back to their releases, so clear that reference before dropping the rows.
    await db.query(`
      UPDATE deployment_targets SET current_release_id = NULL WHERE current_release_id IN (
        SELECT r.id FROM releases r JOIN deployment_targets t ON t.id = r.target_id WHERE t.deleted_at IS NOT NULL);
      DELETE FROM releases WHERE target_id IN (SELECT id FROM deployment_targets WHERE deleted_at IS NOT NULL);
      DELETE FROM deployment_targets WHERE deleted_at IS NOT NULL;
      DELETE FROM applications WHERE deleted_at IS NOT NULL;
      DELETE FROM delivery_hosts WHERE deleted_at IS NOT NULL;
      DELETE FROM projects WHERE deleted_at IS NOT NULL;
      ALTER TABLE projects DROP COLUMN deleted_at;
      ALTER TABLE applications DROP COLUMN deleted_at;
      ALTER TABLE delivery_hosts DROP COLUMN deleted_at;
      ALTER TABLE deployment_targets DROP COLUMN deleted_at;
      ALTER TABLE projects ADD CONSTRAINT uq_projects_slug UNIQUE (slug);
      ALTER TABLE applications ADD CONSTRAINT applications_project_id_name_key UNIQUE (project_id, name);
      ALTER TABLE delivery_hosts ADD CONSTRAINT delivery_hosts_address_ssh_port_key UNIQUE (address, ssh_port);
      ALTER TABLE deployment_targets ADD CONSTRAINT deployment_targets_application_id_environment_id_key
        UNIQUE (application_id, environment_id);
      ALTER TABLE deployment_targets ADD CONSTRAINT deployment_targets_host_id_host_port_key UNIQUE (host_id, host_port);
    `);
  }
}
