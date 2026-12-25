import { SetMetadata } from "@nestjs/common";
import type { Request } from "express";
import type { UserRole } from "./user.entity.js";

declare module "express-session" {
  interface SessionData {
    userId?: number;
    csrfToken?: string;
  }
}

export const PUBLIC_ACCESS = Symbol("public-access");
export const REQUIRED_ROLE = Symbol("required-role");

export const Public = () => SetMetadata(PUBLIC_ACCESS, true);
export const RequireRole = (role: UserRole) => SetMetadata(REQUIRED_ROLE, role);

export type Principal = { id: number; username: string; role: UserRole };
export type AuthenticatedRequest = Request & { currentUser: Principal };
