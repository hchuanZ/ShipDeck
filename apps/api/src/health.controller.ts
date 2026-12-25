import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Project } from "./projects/project.entity.js";

@Controller("health")
export class HealthController {
  constructor(@InjectRepository(Project) private readonly projects: Repository<Project>) {}

  @Get()
  async check(): Promise<{ status: "ok"; database: "ready" }> {
    try {
      await this.projects.exists();
      return { status: "ok", database: "ready" };
    } catch {
      throw new ServiceUnavailableException({ status: "unavailable", database: "unavailable" });
    }
  }
}
