import "reflect-metadata";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { DataSource, type DataSourceOptions } from "typeorm";
import { User } from "../auth/user.entity.js";
import { Project } from "../projects/project.entity.js";
import { CreateProjects1766400000000 } from "./migrations/1766400000000-create-projects.js";
import { CreateAuth1766400100000 } from "./migrations/1766400100000-create-auth.js";
import { CreateDelivery1766400200000 } from "./migrations/1766400200000-create-delivery.js";
import { AddReleaseSource1766400300000 } from "./migrations/1766400300000-add-release-source.js";
import { AddSoftDelete1766400400000 } from "./migrations/1766400400000-add-soft-delete.js";
import { AddUserAvatars1766400500000 } from "./migrations/1766400500000-add-user-avatars.js";
import { AddGiteaBuilds1766400600000 } from "./migrations/1766400600000-add-gitea-builds.js";
import { MovePipelinesToRepositories1766400700000 } from "./migrations/1766400700000-move-pipelines-to-repositories.js";
import { AddGitCredentials1766400800000 } from "./migrations/1766400800000-add-git-credentials.js";
import { AddAliyunHostBindings1766400900000 } from "./migrations/1766400900000-add-aliyun-host-bindings.js";

const localEnvFile = resolve(import.meta.dirname, "../../../../.env");
if (process.env.NODE_ENV !== "production" && existsSync(localEnvFile)) {
  loadEnvFile(localEnvFile);
}

const password = process.env.POSTGRES_PASSWORD;
if (!password) {
  throw new Error("Set POSTGRES_PASSWORD in the environment or in the workspace .env file.");
}

export const databaseOptions = {
  type: "postgres",
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? process.env.SHIPDECK_DB_PORT ?? 5433),
  username: process.env.POSTGRES_USER ?? "shipdeck",
  password,
  database: process.env.POSTGRES_DB ?? "shipdeck",
  entities: [Project, User],
  migrations: [
    CreateProjects1766400000000, CreateAuth1766400100000, CreateDelivery1766400200000, AddReleaseSource1766400300000,
    AddSoftDelete1766400400000, AddUserAvatars1766400500000, AddGiteaBuilds1766400600000, MovePipelinesToRepositories1766400700000,
    AddGitCredentials1766400800000, AddAliyunHostBindings1766400900000,
  ],
  synchronize: false,
} satisfies DataSourceOptions;

export default new DataSource(databaseOptions);
