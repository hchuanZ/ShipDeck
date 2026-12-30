const INVENTORY_START = "SHIPDECK_PORTS_V1";
const DOCKER_START = "SHIPDECK_DOCKER_PORTS";
const INVENTORY_END = "SHIPDECK_PORTS_END";
export const PORT_SCAN_COMMAND = `printf '%s\n' '${INVENTORY_START}' && LC_ALL=C ss -H -lntup && printf '%s\n' '${DOCKER_START}' && docker ps --format '{{json .Names}} {{json .Ports}}' && printf '%s\n' '${INVENTORY_END}'`;

export type HostPort = {
  address: string;
  port: number;
  endPort: number;
  protocol: string;
  service: string | null;
  source: "socket" | "docker";
};

const unbracket = (address: string) => address.replace(/^\[(.*)\]$/, "$1");
const covers = ({ port, endPort }: HostPort, number: number) => port <= number && number <= endPort;

function socketPort(line: string): HostPort {
  const [protocol, , , , endpoint] = line.trim().split(/\s+/, 5);
  const match = /^(.*):(\d+)$/.exec(endpoint ?? "");
  if (!match || (protocol !== "tcp" && protocol !== "udp")) throw new Error("主机监听端口输出格式异常。");
  const port = Number(match[2]);
  return { address: unbracket(match[1]), port, endPort: port, protocol,
    service: /users:\(\("([^"]+)"/.exec(line)?.[1] ?? null, source: "socket" };
}

function dockerPorts(line: string): HostPort[] {
  const split = line.indexOf('" ');
  if (split < 0) throw new Error("Docker 端口输出格式异常。");
  const service: string = JSON.parse(line.slice(0, split + 1));
  const ports: string = JSON.parse(line.slice(split + 2));
  return ports.split(", ").flatMap((binding): HostPort[] => {
    if (!binding.includes("->")) return [];
    const match = /^(.+):(\d+)(?:-(\d+))?->\d+(?:-\d+)?\/(tcp|udp|sctp)$/.exec(binding);
    if (!match) throw new Error("Docker 映射端口输出格式异常。");
    const port = Number(match[2]);
    return [{ address: unbracket(match[1]), port, endPort: Number(match[3] ?? port),
      protocol: match[4], service, source: "docker" }];
  });
}

export function parseHostPorts(output: string) {
  const lines = output.trim().split(/\r?\n/);
  const separator = lines.indexOf(DOCKER_START);
  if (lines[0] !== INVENTORY_START || lines.at(-1) !== INVENTORY_END || separator < 1) {
    throw new Error("主机端口结果不完整，请重新检查。");
  }
  const docker = lines.slice(separator + 1, -1).filter(Boolean).flatMap(dockerPorts);
  const sockets = lines.slice(1, separator).filter(Boolean).map(socketPort).filter((socket) =>
    !docker.some((port) => port.protocol === socket.protocol && port.address === socket.address && covers(port, socket.port)));
  return [...sockets, ...docker].sort((a, b) =>
    a.port - b.port || a.protocol.localeCompare(b.protocol) || a.address.localeCompare(b.address));
}

export function tcpPortOccupied(ports: HostPort[], port: number) {
  return ports.some((entry) => entry.protocol === "tcp" && covers(entry, port));
}
