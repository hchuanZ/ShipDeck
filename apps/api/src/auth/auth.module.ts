import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthController, UsersController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { AvatarController } from "./avatar.controller.js";
import { AvatarService } from "./avatar.service.js";
import { SessionGuard } from "./session.guard.js";
import { User } from "./user.entity.js";

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [AuthController, UsersController, AvatarController],
  providers: [AuthService, AvatarService, { provide: APP_GUARD, useClass: SessionGuard }],
})
export class AuthModule {}
