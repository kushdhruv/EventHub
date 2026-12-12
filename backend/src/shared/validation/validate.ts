import { z, type ZodType, type ZodTypeDef } from 'zod';
import { ValidationError } from '../errors/app-error';

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(1, 'Idempotency-Key header cannot be blank')
  .max(255, 'Idempotency-Key header must not exceed 255 characters');

export function parseWithSchema<Output, Def extends ZodTypeDef = ZodTypeDef, Input = Output>(
  schema: ZodType<Output, Def, Input>,
  payload: unknown,
): Output {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    }));
    throw new ValidationError('Invalid request data', details);
  }
  return result.data;
}

export function parseOptionalIdempotencyKey(
  rawKey: string | undefined,
): string | undefined;
export function parseOptionalIdempotencyKey(
  rawKey: string | undefined,
  fallback: string,
): string;
export function parseOptionalIdempotencyKey(
  rawKey: string | undefined,
  fallback?: string,
): string | undefined {
  if (rawKey === undefined) {
    return fallback;
  }
  return parseWithSchema(idempotencyKeySchema, rawKey);
}
