import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthModule } from "./auth/auth.module.js";
import { databaseOptions } from "./database/data-source.js";
import { DeliveryModule } from "./delivery/delivery.module.js";
import { HealthController } from "./health.controller.js";
import { Project } from "./projects/project.entity.js";

@Module({
  imports: [TypeOrmModule.forRoot(databaseOptions), TypeOrmModule.forFeature([Project]), AuthModule, DeliveryModule],
  controllers: [HealthController],
})
export class AppModule {}
