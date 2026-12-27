import { field, positiveInt } from "./validation.js";

export const PAGE_SIZE = 20;
export const PAGE_SIZE_MAX = 100;

export type PageInput = { page: number; pageSize: number };
export type PageResult<T> = PageInput & { items: T[]; total: number };

type Querier = {
  query<T = any>(sql: string, parameters?: any[], queryRunner?: unknown): Promise<T>;
};

/** Reads `page` and `pageSize` from a query string object. */
export function pagination(input: unknown): PageInput & { offset: number } {
  const page = field(input, "page") === undefined ? 1 : positiveInt(field(input, "page"), "页码");
  const pageSize = field(input, "pageSize") === undefined
    ? PAGE_SIZE
    : positiveInt(field(input, "pageSize"), "每页条数", PAGE_SIZE_MAX);
  return { page, pageSize, offset: (page - 1) * pageSize };
}

/** Runs a list query and its count against the same FROM and WHERE clause. */
export async function fetchPage<T>(
  db: Querier,
  input: unknown,
  select: string,
  from: string,
  order: string,
  parameters: unknown[] = [],
): Promise<PageResult<T>> {
  const { page, pageSize, offset } = pagination(input);
  const [items, [count]] = await Promise.all([
    db.query<T[]>(
      `SELECT ${select} ${from} ${order} LIMIT $${parameters.length + 1} OFFSET $${parameters.length + 2}`,
      [...parameters, pageSize, offset],
    ),
    db.query<{ total: number }[]>(`SELECT count(*)::int AS total ${from}`, parameters),
  ]);
  return { items, total: count.total, page, pageSize };
}
