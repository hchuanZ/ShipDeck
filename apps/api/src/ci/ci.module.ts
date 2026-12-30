import { Body, Controller, Get, Header, Headers, HttpCode, Module, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Req, type RawBodyRequest } from "@nestjs/common";
import type { Request } from "express";
import { Public, RequireRole, SignedWebhook, type AuthenticatedRequest } from "../auth/auth-access.js";
import { USER_ROLE } from "../auth/user.entity.js";
import { DELIVERY_PATH } from "../delivery/delivery-model.js";
import { BuildsService } from "./builds.service.js";
import { CI_PATH, GITEA_EVENT, GITEA_SIGNATURE } from "./gitea.js";
import { MergeRequestsController } from "./merge-requests.js";
import { RepositoryBrowserController } from "./repository-browser.js";

@Controller(`${DELIVERY_PATH.PROJECTS}/:projectId/${DELIVERY_PATH.APPLICATIONS}/:applicationId/${CI_PATH.pipeline}`)
class PipelinesController {
  constructor(private readonly builds: BuildsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Param("projectId", ParseIntPipe) project: number, @Param("applicationId", ParseIntPipe) app: number, @Req() req: AuthenticatedRequest) {
    return this.builds.list(project, app, req.currentUser);
  }

  @Post(CI_PATH.run)
  run(@Param("projectId", ParseIntPipe) project: number, @Param("applicationId", ParseIntPipe) app: number, @Req() req: AuthenticatedRequest) {
    return this.builds.runForApplication(project, app, req.currentUser);
  }

  @Get(`${CI_PATH.builds}/:buildId`)
  @Header("Cache-Control", "no-store")
  build(@Param("projectId", ParseIntPipe) project: number, @Param("applicationId", ParseIntPipe) app: number,
    @Param("buildId", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.builds.build(project, app, id, req.currentUser);
  }
}

@Controller(`${DELIVERY_PATH.PROJECTS}/:projectId/${CI_PATH.repositories}`)
class RepositoriesController {
  constructor(private readonly builds: BuildsService) {}

  @Get()
  list(@Param("projectId", ParseIntPipe) project: number, @Req() req: AuthenticatedRequest) {
    return this.builds.repositories(project, req.currentUser);
  }

  @Post()
  @RequireRole(USER_ROLE.ADMIN)
  register(@Param("projectId", ParseIntPipe) project: number, @Req() req: AuthenticatedRequest, @Body() input: unknown) {
    return this.builds.registerRepository(project, req.currentUser, input);
  }

  @Get(":repositoryId")
  @Header("Cache-Control", "no-store")
  detail(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) repo: number, @Req() req: AuthenticatedRequest) {
    return this.builds.detail(project, repo, req.currentUser);
  }

  @Post(`:repositoryId/${CI_PATH.hook}`)
  @RequireRole(USER_ROLE.ADMIN)
  hook(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) repo: number, @Req() req: AuthenticatedRequest) {
    return this.builds.hook(project, repo, req.currentUser);
  }

  @Post(`:repositoryId/${CI_PATH.pipelines}`)
  @RequireRole(USER_ROLE.ADMIN)
  create(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) repo: number,
    @Req() req: AuthenticatedRequest, @Body() input: unknown) {
    return this.builds.savePipeline(project, repo, req.currentUser, input);
  }

  @Put(`:repositoryId/${CI_PATH.pipelines}/:pipelineId`)
  @RequireRole(USER_ROLE.ADMIN)
  update(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) repo: number,
    @Param("pipelineId", ParseUUIDPipe) pipeline: string, @Req() req: AuthenticatedRequest, @Body() input: unknown) {
    return this.builds.savePipeline(project, repo, req.currentUser, input, pipeline);
  }

  @Post(`:repositoryId/${CI_PATH.pipelines}/:pipelineId/${CI_PATH.run}`)
  run(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) repo: number,
    @Param("pipelineId", ParseUUIDPipe) pipeline: string, @Req() req: AuthenticatedRequest) {
    return this.builds.run(project, repo, pipeline, req.currentUser);
  }

  @Get(`:repositoryId/${CI_PATH.builds}/:buildId`)
  build(@Param("projectId", ParseIntPipe) project: number, @Param("repositoryId", ParseIntPipe) repo: number,
    @Param("buildId", ParseUUIDPipe) build: string, @Req() req: AuthenticatedRequest) {
    return this.builds.build(project, repo, build, req.currentUser, true);
  }
}

@Controller(CI_PATH.webhook)
class GiteaWebhookController {
  constructor(private readonly builds: BuildsService) {}

  @Public()
  @SignedWebhook()
  @Post(":applicationId")
  @HttpCode(202)
  push(@Param("applicationId", ParseIntPipe) application: number, @Headers(GITEA_EVENT) event: string | undefined,
    @Headers(GITEA_SIGNATURE) signature: string | undefined, @Req() req: RawBodyRequest<Request>, @Body() body: unknown) {
    return this.builds.push(application, event, signature, req.rawBody, body, true);
  }

  @Public()
  @SignedWebhook()
  @Post(`${CI_PATH.repositories}/:repositoryId`)
  @HttpCode(202)
  repoPush(@Param("repositoryId", ParseIntPipe) repository: number, @Headers(GITEA_EVENT) event: string | undefined,
    @Headers(GITEA_SIGNATURE) signature: string | undefined, @Req() req: RawBodyRequest<Request>, @Body() body: unknown) {
    return this.builds.push(repository, event, signature, req.rawBody, body);
  }
}

@Module({ controllers: [PipelinesController, RepositoriesController, RepositoryBrowserController, MergeRequestsController, GiteaWebhookController], providers: [BuildsService] })
export class CiModule {}
