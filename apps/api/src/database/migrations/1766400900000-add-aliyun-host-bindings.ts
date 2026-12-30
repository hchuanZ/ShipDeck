import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddAliyunHostBindings1766400900000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`CREATE TABLE aliyun_host_bindings (
      host_id integer PRIMARY KEY REFERENCES delivery_hosts(id),
      region text NOT NULL,
      instance_id text NOT NULL
    )`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query("DROP TABLE aliyun_host_bindings");
  }
}
