import { Check, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from "typeorm";

export const USER_ROLE = { ADMIN: "admin", DEVELOPER: "developer" } as const;
export type UserRole = (typeof USER_ROLE)[keyof typeof USER_ROLE];

@Entity("users")
@Unique("uq_users_username", ["username"])
@Check("chk_users_role", `role IN ('${USER_ROLE.ADMIN}', '${USER_ROLE.DEVELOPER}')`)
export class User {
  @PrimaryGeneratedColumn("identity")
  id!: number;

  @Column({ type: "varchar", length: 64 })
  username!: string;

  @Column({ name: "password_hash", type: "varchar", length: 255, select: false })
  passwordHash!: string;

  @Column({ type: "varchar", length: 16 })
  role!: UserRole;

  @Column({ type: "boolean", default: true })
  active!: boolean;

  @Column({ name: "avatar_data", type: "bytea", nullable: true, select: false })
  avatarData!: Buffer | null;

  @Column({ name: "avatar_version", type: "uuid", nullable: true })
  avatarVersion!: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}
