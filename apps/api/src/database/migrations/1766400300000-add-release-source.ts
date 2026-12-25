import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddReleaseSource1766400300000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE releases ADD COLUMN image_source text NOT NULL DEFAULT 'registry'
      CHECK (image_source IN ('registry', 'local'))`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query("ALTER TABLE releases DROP COLUMN image_source");
  }
}
