import { Module } from "@nestjs/common";
import { HostsController, ProjectsController, ReleasesController } from "./delivery.controllers.js";
import { DeliveryService } from "./delivery.service.js";
import { ReleaseWorker } from "./release-worker.js";
import { RemoteDocker } from "./remote-docker.js";

@Module({
  controllers: [ProjectsController, HostsController, ReleasesController],
  providers: [DeliveryService, ReleaseWorker, RemoteDocker],
})
export class DeliveryModule {}
