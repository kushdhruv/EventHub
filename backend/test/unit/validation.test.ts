import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ValidationError } from '../../src/shared/errors/app-error';
import { parseWithSchema } from '../../src/shared/validation/validate';

describe('Zod validation helper', () => {
  const schema = z.object({
    tickets: z.number().int().positive(),
    email: z.string().email(),
  });

  it('returns parsed data for valid input', () => {
    const parsed = parseWithSchema(schema, {
      tickets: 2,
      email: 'alice@example.com',
    });

    expect(parsed).toEqual({ tickets: 2, email: 'alice@example.com' });
  });

  it('throws ValidationError with field issues for invalid input', () => {
    expect(() =>
      parseWithSchema(schema, {
        tickets: 0,
        email: 'invalid-email',
      }),
    ).toThrow(ValidationError);
  });
});
