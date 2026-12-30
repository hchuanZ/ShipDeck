import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { managementDate } from "@/components/management-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DELIVERY_API, deliveryQuery, type HostPortInventory } from "./delivery-api";
import { LoadError } from "./delivery-ui";

export function LiveHostPorts({ hostId }: { hostId: string }) {
  const [search, setSearch] = useState("");
  const scan = useQuery({
    ...deliveryQuery<HostPortInventory>(DELIVERY_API.hostPorts(hostId)),
    enabled: false,
  });
  const query = search.trim().toLowerCase();
  const rows = scan.data?.ports.filter((port) =>
    `${port.address} ${port.port} ${port.endPort} ${port.protocol} ${port.service ?? ""}`
      .toLowerCase()
      .includes(query),
  );
  return (
    <section className="space-y-3" aria-labelledby="live-host-ports">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="live-host-ports" className="text-lg font-semibold">
            实际端口占用
          </h2>
          <p className="text-sm text-muted-foreground">
            {scan.data
              ? `探测时间 ${managementDate.format(new Date(scan.data.checkedAt))}`
              : "通过 SSH 查询系统监听和 Docker 端口映射。"}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={scan.isFetching}
          onClick={() => void scan.refetch()}
        >
          <RefreshCw aria-hidden="true" /> {scan.isFetching ? "探测中…" : "探测端口"}
        </Button>
      </div>
      <LoadError error={scan.error} onRetry={() => void scan.refetch()} />
      {rows && !scan.isError && (
        <>
          <Input
            aria-label="搜索端口或服务"
            placeholder="搜索端口或服务"
            className="max-w-72"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="max-h-96 overflow-y-auto rounded-panel">
            <Table aria-label="实际端口占用">
              <TableHeader>
                <TableRow>
                  <TableHead>端口</TableHead>
                  <TableHead>协议</TableHead>
                  <TableHead>绑定地址</TableHead>
                  <TableHead>进程或容器</TableHead>
                  <TableHead>来源</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!rows.length && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-muted-foreground">
                      没有匹配的端口。
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((port) => (
                  <TableRow
                    key={`${port.address}:${port.port}-${port.endPort}/${port.protocol}/${port.source}/${port.service}`}
                  >
                    <TableCell>
                      <code>
                        {port.port}
                        {port.endPort !== port.port ? `–${port.endPort}` : ""}
                      </code>
                    </TableCell>
                    <TableCell>
                      <code>{port.protocol.toUpperCase()}</code>
                    </TableCell>
                    <TableCell>
                      <code>{port.address}</code>
                    </TableCell>
                    <TableCell className="whitespace-normal break-all">
                      {port.service ?? "未知"}
                    </TableCell>
                    <TableCell>{port.source === "docker" ? "Docker 映射" : "系统监听"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}
