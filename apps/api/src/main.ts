import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";
import { existsSync } from "node:fs";
import { extname, resolve } from "node:path";
import { AppModule } from "./app.module.js";
import { API_PREFIX } from "./auth/auth.constants.js";
import { installSessionMiddleware } from "./auth/session.middleware.js";
import { GIT_ROUTE } from "./git/git-credentials.service.js";
import { GitHttpGateway } from "./git/git-http.gateway.js";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  app.enableShutdownHooks();
  app.setGlobalPrefix(API_PREFIX);
  const git = app.get(GitHttpGateway);
  app.use(GIT_ROUTE.transport, (request: Request, response: Response) => {
    void git.handle(request, response).catch(() => {
      if (response.destroyed) return;
      if (response.headersSent) response.destroy();
      else response.status(500).type("text/plain").send("ShipDeck Git access could not be verified.\n");
    });
  });
  installSessionMiddleware(app);
  const publicDirectory = resolve(import.meta.dirname, "../public");
  const indexFile = resolve(publicDirectory, "index.html");
  app.useStaticAssets(publicDirectory);
  if (existsSync(indexFile)) {
    app.use((request: Request, response: Response, next: NextFunction) => {
      const path = request.path.toLowerCase();
      const isDocumentMethod = request.method === "GET" || request.method === "HEAD";
      const apiPath = `/${API_PREFIX}`;
      const isApiPath = path === apiPath || path.startsWith(`${apiPath}/`);
      const isAssetPath = path === "/assets" || path.startsWith("/assets/") || extname(path) !== "";
      if (!isDocumentMethod || isApiPath || isAssetPath) {
        next();
        return;
      }
      response.vary("Accept");
      if (!request.accepts("html")) {
        next();
        return;
      }
      response.sendFile(indexFile);
    });
  }
  const host = process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
  await app.listen(Number(process.env.PORT ?? 3401), host);
}

void bootstrap().catch((error: unknown) => {
  Logger.error(error, undefined, "ShipDeck");
  process.exitCode = 1;
});
