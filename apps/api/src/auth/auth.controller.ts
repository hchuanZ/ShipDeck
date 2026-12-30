import { Body, Controller, Get, Header, HttpCode, Param, ParseIntPipe, Patch, Post, Query, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { type AuthenticatedRequest, Public, RequireRole } from "./auth-access.js";
import { AUTH_PATH, CSRF_TOKEN_BYTES, SESSION_COOKIE_NAME } from "./auth.constants.js";
import { AuthService } from "./auth.service.js";
import { sessionCookieOptions } from "./session.middleware.js";
import { USER_ROLE } from "./user.entity.js";

@Controller(AUTH_PATH.controller)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Get(AUTH_PATH.csrf)
  @Header("Cache-Control", "no-store")
  csrf(@Req() request: Request) {
    request.session.csrfToken ??= randomBytes(CSRF_TOKEN_BYTES).toString("hex");
    return { csrfToken: request.session.csrfToken };
  }

  @Public()
  @Post(AUTH_PATH.login)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async login(@Body() input: unknown, @Req() request: Request) {
    const user = await this.auth.login(input);
    await new Promise<void>((resolve, reject) => {
      request.session.regenerate((error: unknown) => error ? reject(error) : resolve());
    });
    request.session.userId = user.id;
    request.session.csrfToken = randomBytes(CSRF_TOKEN_BYTES).toString("hex");
    await new Promise<void>((resolve, reject) => {
      request.session.save((error: unknown) => error ? reject(error) : resolve());
    });
    return user;
  }

  @Get(AUTH_PATH.me)
  @Header("Cache-Control", "no-store")
  me(@Req() request: AuthenticatedRequest) {
    return request.currentUser;
  }

  @Post(AUTH_PATH.logout)
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async logout(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    await new Promise<void>((resolve, reject) => {
      request.session.destroy((error: unknown) => error ? reject(error) : resolve());
    });
    response.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions());
  }
}

@RequireRole(USER_ROLE.ADMIN)
@Controller(AUTH_PATH.users)
export class UsersController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: unknown) {
    return this.auth.listUsers(query);
  }

  @Get(AUTH_PATH.options)
  @Header("Cache-Control", "no-store")
  options() {
    return this.auth.accountOptions();
  }

  @Get(`:id/${AUTH_PATH.projectAccess}`)
  @Header("Cache-Control", "no-store")
  projectAccess(@Param("id", ParseIntPipe) id: number) {
    return this.auth.accountProjectAccess(id);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  create(@Body() input: unknown) {
    return this.auth.createUser(input);
  }

  @Patch(":id")
  update(@Param("id", ParseIntPipe) id: number, @Body() input: unknown, @Req() request: AuthenticatedRequest) {
    return this.auth.updateUser(id, request.currentUser.id, input);
  }

  @Post(`:id/${AUTH_PATH.disable}`)
  disable(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.auth.disableUser(id, request.currentUser.id);
  }
}
