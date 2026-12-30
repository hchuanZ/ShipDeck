import { Body, Controller, Get, Delete, Header, Module, Param, ParseUUIDPipe, Post, Req } from "@nestjs/common";
import type { AuthenticatedRequest } from "../auth/auth-access.js";
import { AUTH_PATH } from "../auth/auth.constants.js";
import { GIT_ROUTE, GitCredentialsService } from "./git-credentials.service.js";
import { GitHttpGateway } from "./git-http.gateway.js";

@Controller(`${AUTH_PATH.controller}/${GIT_ROUTE.tokens}`)
class GitCredentialsController {
  constructor(private readonly credentials: GitCredentialsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Req() request: AuthenticatedRequest) {
    return this.credentials.list(request.currentUser.id);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  create(@Req() request: AuthenticatedRequest, @Body() input: unknown) {
    return this.credentials.create(request.currentUser.id, input);
  }

  @Delete(":id")
  @Header("Cache-Control", "no-store")
  revoke(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.credentials.revoke(request.currentUser.id, id);
  }
}

@Module({ controllers: [GitCredentialsController], providers: [GitCredentialsService, GitHttpGateway] })
export class GitModule {}
