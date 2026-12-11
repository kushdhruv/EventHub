import type { ZodType, ZodTypeDef } from 'zod';
import { ValidationError } from '../errors/app-error';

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
