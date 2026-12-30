import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthModule } from "./auth/auth.module.js";
import { CiModule } from "./ci/ci.module.js";
import { databaseOptions } from "./database/data-source.js";
import { DeliveryModule } from "./delivery/delivery.module.js";
import { GitModule } from "./git/git.module.js";
import { HealthController } from "./health.controller.js";
import { Project } from "./projects/project.entity.js";

@Module({
  imports: [TypeOrmModule.forRoot(databaseOptions), TypeOrmModule.forFeature([Project]), AuthModule, DeliveryModule, CiModule, GitModule],
  controllers: [HealthController],
})
export class AppModule {}
