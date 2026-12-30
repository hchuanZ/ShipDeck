import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { timingSafeEqual } from "node:crypto";
import { type AuthenticatedRequest, PUBLIC_ACCESS, REQUIRED_ROLE, SIGNED_WEBHOOK } from "./auth-access.js";
import { CSRF_HEADER, CSRF_TOKEN_PATTERN } from "./auth.constants.js";
import { AuthService } from "./auth.service.js";
import type { UserRole } from "./user.entity.js";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const request = context.switchToHttp().getRequest<Request>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ACCESS, targets);
    if (isPublic && this.reflector.get<boolean>(SIGNED_WEBHOOK, context.getHandler())) return true;

    if (!isPublic) {
      const id = request.session?.userId;
      const user = id ? await this.auth.findActiveUser(id) : null;
      if (!user) throw new UnauthorizedException("请先登录。");
      const role = this.reflector.getAllAndOverride<UserRole>(REQUIRED_ROLE, targets);
      if (role && user.role !== role) throw new ForbiddenException("你的账号没有此操作的权限。");
      (request as AuthenticatedRequest).currentUser = user;
    }

    if (!safeMethods.has(request.method)) {
      const expected = request.session?.csrfToken;
      const supplied = request.get(CSRF_HEADER);
      if (
        !expected ||
        !supplied ||
        !CSRF_TOKEN_PATTERN.test(expected) ||
        !CSRF_TOKEN_PATTERN.test(supplied) ||
        !timingSafeEqual(Buffer.from(supplied, "hex"), Buffer.from(expected, "hex"))
      ) {
        throw new ForbiddenException("请求验证已失效，请重试。");
      }
    }
    return true;
  }
}
