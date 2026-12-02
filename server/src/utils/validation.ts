import { z } from 'zod';
import { notFound } from './errors';

const uuid = z.string().uuid();

/** Invalid ids are treated as "not found" so we never leak whether something exists. */
export function parseId(value: unknown, what = 'Resource'): string {
  const result = uuid.safeParse(value);
  if (!result.success) throw notFound(what);
  return result.data;
}

/** Treat "" from HTML forms as null for optional text fields. */
export const emptyToNull = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema);

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
