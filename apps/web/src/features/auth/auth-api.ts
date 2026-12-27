import { queryOptions } from "@tanstack/react-query";

export const ROLE = { ADMIN: "admin", DEVELOPER: "developer" } as const;
export type Role = (typeof ROLE)[keyof typeof ROLE];
export const roleLabel: Record<Role, string> = {
  [ROLE.ADMIN]: "管理员",
  [ROLE.DEVELOPER]: "开发者",
};

export const AUTH_API = {
  csrf: "/api/auth/csrf",
  login: "/api/auth/login",
  me: "/api/auth/me",
  logout: "/api/auth/logout",
  users: "/api/users",
  userOptions: "/api/users/options",
} as const;
export const accountsKey = ["auth", "accounts"] as const;

const HTTP_UNAUTHORIZED = 401;
const CSRF_HEADER = "X-CSRF-Token";

export type CurrentUser = { id: number; username: string; role: Role };
export type Account = CurrentUser & { active: boolean; createdAt: string };
export type AccountOption = { id: number; username: string };
export type Credentials = { username: string; password: string };

export class AuthRequestError extends Error {}

async function requireSuccess(response: Response): Promise<void> {
  if (response.ok) return;
  const result: unknown = await response.json().catch(() => undefined);
  const message =
    result &&
    typeof result === "object" &&
    "message" in result &&
    typeof result.message === "string"
      ? result.message
      : "操作失败，请稍后重试。";
  throw new AuthRequestError(message);
}

async function mutate(path: string, data?: unknown, method: "POST" | "PATCH" | "DELETE" = "POST") {
  const response = await fetch(AUTH_API.csrf, { cache: "no-store" });
  await requireSuccess(response);
  const { csrfToken } = (await response.json()) as { csrfToken: string };
  return fetch(path, {
    method,
    headers: { [CSRF_HEADER]: csrfToken, "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
}

export async function readApi<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { cache: "no-store", signal });
  await requireSuccess(response);
  return (await response.json()) as T;
}

export async function writeApi<T>(path: string, data?: unknown, method?: "PATCH" | "DELETE") {
  const response = await mutate(path, data, method);
  await requireSuccess(response);
  return (await response.json()) as T;
}

export function disableAccount(id: number) {
  return writeApi(`${AUTH_API.users}/${id}/disable`);
}

export function updateAccount(id: number, identity: Pick<CurrentUser, "username" | "role">) {
  return writeApi<CurrentUser>(`${AUTH_API.users}/${id}`, identity, "PATCH");
}

export const sessionQuery = queryOptions({
  queryKey: ["auth", "session"],
  retry: false,
  queryFn: async ({ signal }): Promise<CurrentUser | null> => {
    const response = await fetch(AUTH_API.me, { cache: "no-store", signal });
    if (response.status === HTTP_UNAUTHORIZED) return null;
    await requireSuccess(response);
    return (await response.json()) as CurrentUser;
  },
});

export const accountOptionsQuery = queryOptions({
  queryKey: ["auth", "account-options"],
  queryFn: async ({ signal }): Promise<AccountOption[]> => {
    const response = await fetch(AUTH_API.userOptions, { cache: "no-store", signal });
    await requireSuccess(response);
    return (await response.json()) as AccountOption[];
  },
});

export async function signIn(credentials: Credentials): Promise<CurrentUser> {
  const response = await mutate(AUTH_API.login, credentials);
  await requireSuccess(response);
  return (await response.json()) as CurrentUser;
}

export async function signOut(): Promise<void> {
  const response = await mutate(AUTH_API.logout);
  if (response.status !== HTTP_UNAUTHORIZED) await requireSuccess(response);
}

export async function createAccount(account: Credentials & { role: Role }): Promise<CurrentUser> {
  return writeApi<CurrentUser>(AUTH_API.users, account);
}
