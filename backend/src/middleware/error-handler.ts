import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/errors/app-error';

export function errorHandlerMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      req.log?.error({ err, code: err.code }, err.message);
    } else {
      req.log?.warn({ code: err.code, statusCode: err.statusCode }, err.message);
    }

    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
      requestId: req.requestId,
    });
    return;
  }

  req.log?.error({ err }, 'Unhandled internal error');

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
    },
    requestId: req.requestId,
  });
}
