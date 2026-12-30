import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { Readable } from "node:stream";
import { Client } from "ssh2";
import { DEPLOY_SCRIPT } from "./remote-deploy-script.js";
import { parseHostPorts, PORT_SCAN_COMMAND } from "./port-inventory.js";
import { IMAGE_ID, KEY_FILE_PATTERN, LOG_LIMIT, type HostConnection, type ImageSource, type TargetConfig } from "./delivery-model.js";

const PROXY_IMAGE = "nginx:alpine";
const SSH_READY_TIMEOUT = 10_000;
const COMMAND_TIMEOUT = 20_000;
const DEPLOY_TIMEOUT = 240_000;
const IMPORT_TIMEOUT = 300_000;
const REMOTE_LOCK_BUSY = 75;
const KEY_DIR = process.env.SHIPDECK_DEPLOY_KEY_DIR ?? resolve(import.meta.dirname, "../../../../.shipdeck/keys");
const RESULT_PREFIX = "SHIPDECK_RESULT ";

type CommandResult = { code: number; stdout: string; stderr: string };

export class RemoteDeploymentRejected extends Error {}

function quote(value: string | number): string {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

@Injectable()
export class RemoteDocker {
  async ports(host: HostConnection) {
    const result = await this.run(host, PORT_SCAN_COMMAND);
    if (result.code !== 0) throw new Error("端口探测失败，请检查主机的 ss 和 Docker 权限。");
    return parseHostPorts(result.stdout);
  }

  private async key(name: string) {
    if (!KEY_FILE_PATTERN.test(name)) throw new Error("SSH 密钥引用格式不正确。");
    try {
      const directory = await realpath(KEY_DIR);
      const path = await realpath(resolve(directory, name));
      if (dirname(path) !== directory) throw new Error("Invalid key path");
      return await readFile(path);
    } catch {
      throw new Error("部署密钥不可读取，请检查 ShipDeck 的只读密钥目录与文件名。");
    }
  }

  private async run(host: HostConnection, command: string, options: {
    stdin?: string | Readable; timeout?: number; signal?: AbortSignal; onOutput?: (text: string) => void;
  } = {}): Promise<CommandResult> {
    const privateKey = await this.key(host.keyRef).catch((error: Error) => {
      if (options.stdin instanceof Readable) options.stdin.destroy();
      throw new RemoteDeploymentRejected(error.message);
    });
    return new Promise((resolve, reject) => {
      const { signal, timeout = COMMAND_TIMEOUT } = options;
      const client = new Client();
      let settled = false;
      let commandSent = false;
      let stdout = "";
      let stderr = "";
      const abort = () => finish(new Error("SSH 操作已取消。"));
      const deadline = setTimeout(() => finish(new Error("SSH 操作超时。")), timeout);
      const finish = (error?: Error, result?: CommandResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        signal?.removeEventListener("abort", abort);
        if (options.stdin instanceof Readable) options.stdin.destroy();
        client.destroy();
        if (error) reject(!commandSent && !signal?.aborted ? new RemoteDeploymentRejected(error.message) : error);
        else if (result) resolve(result);
      };
      const chunkText = (chunk: Buffer | string) => typeof chunk === "string" ? chunk : chunk.toString("utf8");
      client.on("error", (error) => finish(new Error(`SSH：${error.message}`)));
      client.on("close", () => finish(new Error("SSH 连接已关闭，远程结果尚未确认。")));
      client.on("ready", () => {
        commandSent = true;
        client.exec(command, (error, channel) => {
          if (error) { finish(error); return; }
          channel.setEncoding("utf8");
          channel.stderr.setEncoding("utf8");
          channel.on("data", (chunk: Buffer | string) => {
            const text = chunkText(chunk);
            stdout = (stdout + text).slice(-LOG_LIMIT);
            options.onOutput?.(text);
          });
          channel.stderr.on("data", (chunk: Buffer | string) => {
            const text = chunkText(chunk);
            stderr = (stderr + text).slice(-LOG_LIMIT);
            options.onOutput?.(text);
          });
          channel.on("error", (failure: Error) => finish(failure));
          channel.on("close", (code: number | undefined) => {
            if (typeof code !== "number") finish(new Error("远程命令未返回退出码。"));
            else finish(undefined, { code, stdout, stderr });
          });
          if (options.stdin instanceof Readable) {
            options.stdin.once("error", (failure) => finish(failure));
            options.stdin.pipe(channel);
          } else {
            channel.end(options.stdin ?? "");
          }
        });
      });
      if (signal?.aborted) { abort(); return; }
      signal?.addEventListener("abort", abort, { once: true });
      try {
        client.connect({
          host: host.address, port: host.sshPort, username: host.sshUser, privateKey,
          readyTimeout: SSH_READY_TIMEOUT, keepaliveInterval: 8_000,
          hostVerifier: (key: Buffer) => `SHA256:${createHash("sha256").update(key).digest("base64").replace(/=+$/, "")}` === host.fingerprint,
        });
      } catch (error) {
        finish(error instanceof Error ? error : new Error("SSH 配置不正确。"));
      }
    });
  }

  async check(host: HostConnection): Promise<string> {
    const result = await this.run(host, `command -v flock >/dev/null && docker version --format '{{.Server.Version}}'`);
    if (result.code !== 0) throw new Error("无法执行 Docker 或运行主机缺少 flock。");
    return `SSH 正常 · Docker ${result.stdout.trim()}`;
  }

  async importImage(host: HostConnection, archive: string, image: string, signal: AbortSignal, onOutput: (text: string) => void) {
    const result = await this.run(host, `docker image load && docker image inspect -f '{{.Id}}' ${quote(image)}`,
      { stdin: createReadStream(archive), timeout: IMPORT_TIMEOUT, signal, onOutput });
    const id = result.stdout.trimEnd().split("\n").at(-1) ?? "";
    if (result.code !== 0 || !IMAGE_ID.test(id)) throw new Error("无法在部署主机导入构建产物。");
    return id;
  }

  async deploy(host: HostConnection, target: TargetConfig, job: { id: string; targetId: string; image: string; imageId: string | null; imageSource: ImageSource },
    signal: AbortSignal, onOutput: (text: string) => void): Promise<string> {
    const args = [job.targetId, job.id, job.image, target.bindAddress, target.hostPort, target.containerPort,
      target.healthPath, job.imageId ?? "", PROXY_IMAGE, job.imageSource].map(quote).join(" ");
    const result = await this.run(host, `sh -s -- ${args}`, { stdin: DEPLOY_SCRIPT, timeout: DEPLOY_TIMEOUT, signal, onOutput });
    if (result.code === REMOTE_LOCK_BUSY) throw new Error("远程目标仍在执行上一条命令，稍后重新核对。");
    if (result.code !== 0) throw new RemoteDeploymentRejected(`远程发布失败，退出码 ${result.code}。`);
    const marker = result.stdout.trimEnd().split("\n").at(-1);
    const imageId = marker?.startsWith(RESULT_PREFIX) ? marker.slice(RESULT_PREFIX.length) : "";
    if (!IMAGE_ID.test(imageId)) throw new Error("远程发布结果缺少镜像 ID，状态有待复查。");
    return imageId;
  }

  async output(host: HostConnection, id: string): Promise<string> {
    const result = await this.run(host, `docker logs --tail 150 ${quote(`shipdeck-release-${id}`)} 2>&1`);
    if (result.code !== 0) throw new Error("无法读取应用日志。");
    return result.stdout;
  }
}
