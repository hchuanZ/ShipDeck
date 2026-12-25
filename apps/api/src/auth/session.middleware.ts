import { Logger } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import connectPgSimple from "connect-pg-simple";
import { rateLimit } from "express-rate-limit";
import session from "express-session";
import type { Server } from "node:http";
import { databaseOptions } from "../database/data-source.js";
import {
  API_PREFIX, AUTH_PATH, LOGIN_RATE_LIMIT, SESSION_COOKIE_NAME, SESSION_MAX_AGE_MS, SESSION_SECRET_MIN_LENGTH,
} from "./auth.constants.js";

export function sessionCookieOptions() {
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.SHIPDECK_COOKIE_SECURE === "true",
  };
}

export function installSessionMiddleware(app: NestExpressApplication): void {
  const secret = process.env.SHIPDECK_SESSION_SECRET;
  if (!secret || secret.length < SESSION_SECRET_MIN_LENGTH) {
    throw new Error(`Set SHIPDECK_SESSION_SECRET to at least ${SESSION_SECRET_MIN_LENGTH} random characters.`);
  }

  const proxyHops = Number(process.env.SHIPDECK_PROXY_HOPS ?? 0);
  if (!Number.isSafeInteger(proxyHops) || proxyHops < 0) {
    throw new Error("SHIPDECK_PROXY_HOPS must be a nonnegative integer.");
  }
  if (proxyHops > 0) app.set("trust proxy", proxyHops);

  app.use(
    `/${API_PREFIX}/${AUTH_PATH.controller}/${AUTH_PATH.login}`,
    rateLimit({
      windowMs: LOGIN_RATE_LIMIT.windowMs,
      limit: LOGIN_RATE_LIMIT.attempts,
      skipSuccessfulRequests: true,
      skip: (request) => request.method !== "POST",
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { message: "登录尝试过多，请几分钟后再试。" },
    }),
  );
  const PgStore = connectPgSimple(session);
  const store = new PgStore({
    tableName: "auth_sessions",
    conObject: {
      host: databaseOptions.host,
      port: databaseOptions.port,
      user: databaseOptions.username,
      password: databaseOptions.password,
      database: databaseOptions.database,
    },
    errorLog: (error) => Logger.error(error, undefined, "SessionStore"),
  });
  const server: Server = app.getHttpServer();
  server.once("close", () => {
    void Promise.resolve(store.close()).catch((error: unknown) =>
      Logger.error(error, undefined, "SessionStore"),
    );
  });
  app.use(
    `/${API_PREFIX}`,
    session({
      name: SESSION_COOKIE_NAME,
      secret,
      store,
      resave: false,
      saveUninitialized: false,
      cookie: { ...sessionCookieOptions(), maxAge: SESSION_MAX_AGE_MS },
    }),
  );
}
