import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { databaseOptions } from "./database/data-source.js";
import { HealthController } from "./health.controller.js";
import { Project } from "./projects/project.entity.js";

@Module({
  imports: [TypeOrmModule.forRoot(databaseOptions), TypeOrmModule.forFeature([Project])],
  controllers: [HealthController],
})
export class AppModule {}
