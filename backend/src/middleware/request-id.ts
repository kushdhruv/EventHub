import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AppLogger } from '../shared/logging/logger';
import { createRequestLogger } from '../shared/logging/logger';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      log: AppLogger;
      rawBody?: string;
    }
  }
}

export function requestIdMiddleware(rootLogger: AppLogger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const incomingId = req.header('x-request-id');
    const requestId =
      incomingId !== undefined && incomingId.trim().length > 0
        ? incomingId.trim()
        : randomUUID();

    req.requestId = requestId;
    req.log = createRequestLogger(rootLogger, requestId);
    res.setHeader('x-request-id', requestId);

    const start = Date.now();
    res.on('finish', () => {
      req.log.info(
        {
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
        },
        'HTTP request completed',
      );
    });

    next();
  };
}
