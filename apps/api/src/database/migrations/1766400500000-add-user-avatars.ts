import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddUserAvatars1766400500000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE users
      ADD COLUMN avatar_data bytea,
      ADD COLUMN avatar_version uuid,
      ADD CONSTRAINT chk_users_avatar_pair CHECK ((avatar_data IS NULL) = (avatar_version IS NULL))`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query("ALTER TABLE users DROP CONSTRAINT chk_users_avatar_pair, DROP COLUMN avatar_data, DROP COLUMN avatar_version");
  }
}
