import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { errorHandlerMiddleware } from '../../src/middleware/error-handler';
import { FixedClock } from '../../src/shared/clock/clock';
import {
  ConflictError,
  InsufficientInventoryError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableEntityError,
  ValidationError,
} from '../../src/shared/errors/app-error';
import { createLogger } from '../../src/shared/logging/logger';

describe('Error handler middleware and 404 fallback', () => {
  it('returns structured 404 response for unknown routes with requestId', async () => {
    const app = createApp({
      clock: new FixedClock(new Date('2026-12-20T12:00:00.000Z')),
      logger: createLogger('silent'),
      checkDatabase: async () => true,
      corsOrigin: 'http://localhost:5173',
    });

    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.requestId).toBeDefined();
  });

  it('serializes operational AppErrors and non-operational unexpected errors safely', () => {
    const errors = [
      new ValidationError('Bad input', [{ field: 'email', message: 'Invalid' }]),
      new UnauthorizedError(),
      new NotFoundError(),
      new ConflictError(),
      new InsufficientInventoryError(),
      new UnprocessableEntityError(),
    ];

    for (const err of errors) {
      const json = vi.fn();
      const status = vi.fn().mockReturnValue({ json });
      const res = { status } as unknown as Response;
      const req = {
        requestId: 'req-err',
        log: createLogger('silent'),
      } as unknown as Request;

      errorHandlerMiddleware(err, req, res, vi.fn() as NextFunction);

      expect(status).toHaveBeenCalledWith(err.statusCode);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.objectContaining({
            code: err.code,
            message: err.message,
          }),
          requestId: 'req-err',
        }),
      );
    }

    const unexpectedJson = vi.fn();
    const unexpectedStatus = vi.fn().mockReturnValue({ json: unexpectedJson });
    errorHandlerMiddleware(
      new Error('database password leaked'),
      { requestId: 'req-500', log: createLogger('silent') } as unknown as Request,
      { status: unexpectedStatus } as unknown as Response,
      vi.fn() as NextFunction,
    );

    expect(unexpectedStatus).toHaveBeenCalledWith(500);
    expect(unexpectedJson).toHaveBeenCalledWith({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
      },
      requestId: 'req-500',
    });
  });
});
