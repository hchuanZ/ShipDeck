import { Algorithm, hash, verify } from "@node-rs/argon2";

const usernamePattern = /^[a-z0-9][a-z0-9._-]{2,63}$/;
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export function normalizeUsername(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const username = input.trim().toLowerCase();
  return usernamePattern.test(username) ? username : undefined;
}

export function isValidPassword(input: unknown): input is string {
  return typeof input === "string" &&
    input.length >= PASSWORD_MIN_LENGTH &&
    input.length <= PASSWORD_MAX_LENGTH;
}

export function hashPassword(password: string): Promise<string> {
  return hash(password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19 * 1024,
    timeCost: 2,
    parallelism: 1,
  });
}

export function verifyPassword(hashValue: string, password: string): Promise<boolean> {
  return verify(hashValue, password);
}
