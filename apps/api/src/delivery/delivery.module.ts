import { Module } from "@nestjs/common";
import { AliyunEcs } from "./aliyun-ecs.js";
import { AliyunSecurityGroups, AliyunSecurityGroupsController } from "./aliyun-security-groups.js";
import { HostsController, ProjectsController, ReleasesController } from "./delivery.controllers.js";
import { DeliveryService } from "./delivery.service.js";
import { ReleaseWorker } from "./release-worker.js";
import { RemoteDocker } from "./remote-docker.js";

@Module({
  controllers: [ProjectsController, HostsController, ReleasesController, AliyunSecurityGroupsController],
  providers: [DeliveryService, ReleaseWorker, RemoteDocker, AliyunEcs, AliyunSecurityGroups],
})
export class DeliveryModule {}
