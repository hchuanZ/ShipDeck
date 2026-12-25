import type { Credentials } from "./auth-api";

export const AUTH_FIELD = { USERNAME: "username", PASSWORD: "password", ROLE: "role" } as const;
export const ACCOUNT_INPUT = {
  USERNAME_MIN: 3,
  USERNAME_MAX: 64,
  PASSWORD_MIN: 12,
  PASSWORD_MAX: 128,
} as const;

export function readCredentials(fields: FormData): Credentials {
  const username = fields.get(AUTH_FIELD.USERNAME);
  const password = fields.get(AUTH_FIELD.PASSWORD);
  return {
    username: typeof username === "string" ? username : "",
    password: typeof password === "string" ? password : "",
  };
}
