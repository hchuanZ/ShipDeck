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
  projectAccess: (id: number) => `/api/users/${id}/project-access`,
  avatars: "/api/avatars",
} as const;
export const accountsKey = ["auth", "accounts"] as const;

const HTTP_UNAUTHORIZED = 401;
const CSRF_HEADER = "X-CSRF-Token";

export type AvatarIdentity = { id: number; username: string; avatarVersion: string | null };
export type CurrentUser = AvatarIdentity & { role: Role };
export type Account = CurrentUser & { active: boolean; createdAt: string; projectCount: number };
export type AccountProject = { id: number; name: string; slug: string };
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

type WriteMethod = "POST" | "PATCH" | "PUT" | "DELETE";

async function mutate(path: string, data?: unknown, method: WriteMethod = "POST") {
  const response = await fetch(AUTH_API.csrf, { cache: "no-store" });
  await requireSuccess(response);
  const { csrfToken } = (await response.json()) as { csrfToken: string };
  const headers: Record<string, string> = { [CSRF_HEADER]: csrfToken };
  if (!(data instanceof FormData)) headers["Content-Type"] = "application/json";
  return fetch(path, {
    method,
    headers,
    body: data instanceof FormData ? data : JSON.stringify(data),
  });
}

export async function readApi<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { cache: "no-store", signal });
  await requireSuccess(response);
  return (await response.json()) as T;
}

export async function writeApi<T>(path: string, data?: unknown, method?: WriteMethod) {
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

export function accountProjectAccessQuery(id: number) {
  return queryOptions({
    queryKey: [...accountsKey, AUTH_API.projectAccess(id)],
    queryFn: ({ signal }) => readApi<AccountProject[]>(AUTH_API.projectAccess(id), signal),
    retry: false,
  });
}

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
