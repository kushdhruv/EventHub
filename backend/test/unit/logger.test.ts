import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger, createRequestLogger } from '../../src/shared/logging/logger';

describe('Structured logger', () => {
  it('attaches requestId and redacts sensitive fields', () => {
    const stream = new PassThrough();
    const chunks: string[] = [];
    stream.on('data', (chunk) => chunks.push(chunk.toString()));

    const rootLogger = createLogger('info', stream);
    const reqLogger = createRequestLogger(rootLogger, 'req-123');

    reqLogger.info(
      {
        email: 'user@example.com',
        password: 'super-secret-password',
        passwordHash: '$argon2id$secret',
        token: 'jwt-secret-token',
        authorization: 'Bearer abc.def.ghi',
      },
      'User action',
    );

    const output = chunks.join('');
    const parsed = JSON.parse(output.trim());

    expect(parsed.requestId).toBe('req-123');
    expect(parsed.msg).toBe('User action');
    expect(output).not.toContain('super-secret-password');
    expect(output).not.toContain('$argon2id$secret');
    expect(output).not.toContain('jwt-secret-token');
    expect(output).not.toContain('Bearer abc.def.ghi');
  });
});
