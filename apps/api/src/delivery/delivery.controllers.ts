import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, Req } from "@nestjs/common";
import { type AuthenticatedRequest, RequireRole } from "../auth/auth-access.js";
import { USER_ROLE } from "../auth/user.entity.js";
import { DELIVERY_PATH, ENVIRONMENT, positiveInt } from "./delivery-model.js";
import { DeliveryService } from "./delivery.service.js";

@Controller(DELIVERY_PATH.PROJECTS)
export class ProjectsController {
  constructor(private readonly service: DeliveryService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) { return this.service.listProjects(request.currentUser); }

  @Post()
  @RequireRole(USER_ROLE.ADMIN)
  create(@Body() input: unknown) { return this.service.createProject(input); }

  @Get(":projectId")
  project(@Param("projectId", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.service.project(id, request.currentUser);
  }

  @Patch(":projectId")
  @RequireRole(USER_ROLE.ADMIN)
  update(@Param("projectId", ParseIntPipe) id: number, @Body() input: unknown) { return this.service.updateProject(id, input); }

  @Post(`:projectId/${DELIVERY_PATH.MEMBERS}`)
  @RequireRole(USER_ROLE.ADMIN)
  member(@Param("projectId", ParseIntPipe) id: number, @Body() input: unknown) { return this.service.setMember(id, input); }

  @Post(`:projectId/${DELIVERY_PATH.APPLICATIONS}`)
  @RequireRole(USER_ROLE.ADMIN)
  createApplication(@Param("projectId", ParseIntPipe) projectId: number, @Body() input: unknown) {
    return this.service.createApplication(projectId, input);
  }

  @Get(`:projectId/${DELIVERY_PATH.APPLICATIONS}/:applicationId`)
  application(@Param("projectId", ParseIntPipe) projectId: number, @Param("applicationId", ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest) { return this.service.application(projectId, id, request.currentUser); }

  @Post(`:projectId/${DELIVERY_PATH.APPLICATIONS}/:applicationId/${DELIVERY_PATH.TARGETS}`)
  @RequireRole(USER_ROLE.ADMIN)
  saveTarget(@Param("projectId", ParseIntPipe) projectId: number, @Param("applicationId", ParseIntPipe) id: number,
    @Body() input: unknown) { return this.service.saveTarget(projectId, id, input); }
}

@RequireRole(USER_ROLE.ADMIN)
@Controller(DELIVERY_PATH.HOSTS)
export class HostsController {
  constructor(private readonly service: DeliveryService) {}

  @Get()
  list() { return this.service.listHosts(); }

  @Post()
  create(@Body() input: unknown) { return this.service.createHost(input); }

  @Get(":id")
  host(@Param("id", ParseIntPipe) id: number) { return this.service.host(id); }

  @Patch(":id")
  update(@Param("id", ParseIntPipe) id: number, @Body() input: unknown) { return this.service.updateHost(id, input); }

  @Post(`:id/${DELIVERY_PATH.CHECK}`)
  check(@Param("id", ParseIntPipe) id: number) { return this.service.checkHost(id); }
}

@Controller(DELIVERY_PATH.RELEASES)
export class ReleasesController {
  constructor(private readonly service: DeliveryService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest, @Query("projectId") project: unknown,
    @Query("applicationId") application: unknown, @Query("kind") kind: unknown) {
    if (kind !== undefined && kind !== ENVIRONMENT.TEST && kind !== ENVIRONMENT.PRODUCTION) {
      throw new BadRequestException("环境筛选值无效。");
    }
    return this.service.listReleases(request.currentUser, {
      projectId: project === undefined ? undefined : positiveInt(project, "项目"),
      applicationId: application === undefined ? undefined : positiveInt(application, "应用"), kind,
    });
  }

  @Post(`${DELIVERY_PATH.TARGETS}/:targetId`)
  create(@Param("targetId", ParseUUIDPipe) targetId: string, @Body() input: unknown, @Req() request: AuthenticatedRequest) {
    return this.service.enqueue(targetId, request.currentUser, input);
  }

  @Get(":id")
  detail(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.service.release(id, request.currentUser);
  }

  @Get(`:id/${DELIVERY_PATH.OUTPUT}`)
  output(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.service.releaseOutput(id, request.currentUser);
  }

  @Post(`:id/${DELIVERY_PATH.ROLLBACK}`)
  rollback(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.service.rollback(id, request.currentUser);
  }
}
