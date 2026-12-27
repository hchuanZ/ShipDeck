import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Uniqueness of live slugs is enforced by the partial index uq_projects_slug_active.
@Entity("projects")
export class Project {
  @PrimaryGeneratedColumn("identity")
  id!: number;

  @Column({ type: "varchar", length: 120 })
  name!: string;

  @Column({ type: "varchar", length: 80 })
  slug!: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @Column({ name: "deleted_at", type: "timestamptz", nullable: true })
  deletedAt!: Date | null;
}
