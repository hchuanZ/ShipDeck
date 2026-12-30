import { Injectable } from "@nestjs/common";
import type { Request, Response } from "express";
import { request as httpRequest, type OutgoingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { GIT_OPERATION, GitCredentialsService, gitTransport, type GitOperation } from "./git-credentials.service.js";

const GIT_ENDPOINT = { discovery: "info/refs", fetch: "git-upload-pack", push: "git-receive-pack" } as const;
const GIT_PATH = /^\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-zA-Z0-9][a-zA-Z0-9_.-]*)\/([a-zA-Z0-9][a-zA-Z0-9_.-]*)\.git\/(info\/refs|git-upload-pack|git-receive-pack)$/;
const FORWARD_REQUEST_HEADERS = ["accept", "content-type", "content-length", "content-encoding", "git-protocol"] as const;
const FORWARD_RESPONSE_HEADERS = ["content-type", "content-length", "content-encoding"] as const;
const TRANSFER_TIMEOUT_MS = 180_000;

function parse(request: Request) {
  const match = GIT_PATH.exec(request.path);
  if (!match) return null;
  const [, project, owner, repo, action] = match;
  const query = new URLSearchParams(request.url.slice(request.path.length));
  const service = query.get("service");
  if (action === GIT_ENDPOINT.discovery) {
    if (request.method !== "GET" || query.size !== 1 || (service !== GIT_ENDPOINT.fetch && service !== GIT_ENDPOINT.push)) return null;
  } else if (request.method !== "POST" || query.size !== 0 || !request.is(`application/x-${action}-request`)) {
    return null;
  }
  const operation: GitOperation | null = action === GIT_ENDPOINT.discovery ? null : action === GIT_ENDPOINT.push ? GIT_OPERATION.push : GIT_OPERATION.fetch;
  return { project, repository: `${owner}/${repo}`, action, service, operation };
}

@Injectable()
export class GitHttpGateway {
  constructor(private readonly credentials: GitCredentialsService) {}

  async handle(request: Request, response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const path = parse(request);
    if (!path) { response.status(404).type("text/plain").send("Git endpoint not found.\n"); return; }
    const transport = gitTransport();
    if (!transport) { response.status(503).type("text/plain").send("ShipDeck Git access is disabled.\n"); return; }
    const identity = await this.credentials.credential(request.get("authorization"));
    if (!identity) {
      response.setHeader("WWW-Authenticate", 'Basic realm="ShipDeck Git", charset="UTF-8"');
      response.status(401).type("text/plain").send("Use your ShipDeck username and a Git token.\n");
      return;
    }
    const repository = await this.credentials.repository(path.project, path.repository, identity, path.operation);
    if (!repository) { response.status(404).type("text/plain").send("Git repository not found.\n"); return; }
    if (request.destroyed || response.destroyed) return;

    const [owner, name] = repository.fullName.split("/");
    const upstream = new URL(`/${encodeURIComponent(owner)}/${encodeURIComponent(name)}.git/${path.action}`, transport.origin);
    if (path.service) upstream.searchParams.set("service", path.service);
    const headers: OutgoingHttpHeaders = {
      Authorization: `Basic ${Buffer.from(`${transport.username}:${transport.token}`).toString("base64")}`,
    };
    for (const key of FORWARD_REQUEST_HEADERS) {
      const value = request.get(key);
      if (value) headers[key] = value;
    }
    const forward = upstream.protocol === "https:" ? httpsRequest : httpRequest;
    const failure = () => {
      if (response.destroyed) return;
      if (response.headersSent) response.destroy();
      else response.status(502).type("text/plain").send("Git storage request failed.\n");
    };
    const outbound = forward(upstream, { method: request.method, headers, timeout: TRANSFER_TIMEOUT_MS }, (incoming) => {
      const status = incoming.statusCode ?? 502;
      if (status === 401 || (status >= 300 && status < 400)) {
        incoming.resume();
        failure();
        return;
      }
      response.status(status);
      for (const key of FORWARD_RESPONSE_HEADERS) {
        const value = incoming.headers[key];
        if (value) response.setHeader(key, value);
      }
      incoming.on("error", failure);
      incoming.on("aborted", failure);
      incoming.pipe(response);
    });
    outbound.on("error", failure);
    outbound.on("timeout", () => outbound.destroy(new Error("Git upstream timed out")));
    request.on("error", () => outbound.destroy());
    response.on("close", () => outbound.destroy());
    request.pipe(outbound);
  }
}
