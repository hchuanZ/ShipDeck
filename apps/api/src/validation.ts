import { BadRequestException } from "@nestjs/common";

export function field(input: unknown, key: string): unknown {
  return input && typeof input === "object" ? (input as Record<string, unknown>)[key] : undefined;
}

export function textField(input: unknown, key: string, label: string, max: number, pattern?: RegExp): string {
  const value = field(input, key);
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max || (pattern && !pattern.test(text))) {
    throw new BadRequestException(`${label}格式不正确。`);
  }
  return text;
}

export function positiveInt(input: unknown, label: string, max = 2_147_483_647): number {
  const number = typeof input === "string" && /^\d+$/.test(input) ? Number(input) : input;
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > max) {
    throw new BadRequestException(`${label}须为 1–${max} 的整数。`);
  }
  return number;
}
