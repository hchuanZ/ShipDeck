import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { resolve } from "node:path";
import { AppModule } from "./app.module.js";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.enableShutdownHooks();
  app.setGlobalPrefix("api");
  app.useStaticAssets(resolve(import.meta.dirname, "../public"));
  const host = process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
  await app.listen(Number(process.env.PORT ?? 3401), host);
}

void bootstrap().catch((error: unknown) => {
  Logger.error(error, undefined, "ShipDeck");
  process.exitCode = 1;
});
