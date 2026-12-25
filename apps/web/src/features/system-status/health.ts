import { queryOptions } from "@tanstack/react-query";

type Health = "ready" | "database-error" | "api-error";

async function fetchHealth(signal: AbortSignal): Promise<Health> {
  try {
    const response = await fetch("/api/health", {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    });
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !("database" in body)) {
      return "api-error";
    }
    if (response.ok && "status" in body && body.status === "ok" && body.database === "ready") {
      return "ready";
    }
    if (response.status === 503 && body.database === "unavailable") {
      return "database-error";
    }
    return "api-error";
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    return "api-error";
  }
}

export const healthQueryOptions = queryOptions({
  queryKey: ["system", "health"],
  queryFn: ({ signal }) => fetchHealth(signal),
  retry: false,
  refetchOnWindowFocus: false,
});
