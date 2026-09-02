import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  // Log full error details server-side
  console.error('Unhandled error:', err);

  const status = err.status || err.statusCode || 500;

  // Only return specific error messages for client errors (4xx)
  // For server errors (5xx), return a generic message to avoid leaking internals
  const message = status < 500 ? (err.message || 'Request error') : 'Internal server error';

  res.status(status).json({
    error: message,
    timestamp: new Date().toISOString(),
  });
}
