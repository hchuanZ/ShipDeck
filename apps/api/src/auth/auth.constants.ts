export const API_PREFIX = "api";
export const AUTH_PATH = {
  controller: "auth",
  csrf: "csrf",
  login: "login",
  me: "me",
  logout: "logout",
  users: "users",
  avatars: "avatars",
  options: "options",
  projectAccess: "project-access",
  disable: "disable",
} as const;

export const SESSION_COOKIE_NAME = "shipdeck.sid";
export const SESSION_SECRET_MIN_LENGTH = 32;
export const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
export const LOGIN_RATE_LIMIT = { windowMs: 5 * 60 * 1000, attempts: 12 } as const;
export const CSRF_HEADER = "x-csrf-token";
export const CSRF_TOKEN_BYTES = 32;
export const CSRF_TOKEN_PATTERN = new RegExp(`^[a-f0-9]{${CSRF_TOKEN_BYTES * 2}}$`);
