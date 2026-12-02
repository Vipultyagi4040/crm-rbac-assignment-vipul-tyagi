import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`, 'NOT_FOUND');
export const forbidden = (message = "You don't have permission to do that") =>
  new HttpError(403, message, 'FORBIDDEN');
export const badRequest = (message: string) => new HttpError(400, message, 'BAD_REQUEST');

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    const field = issue.path.join('.');
    res.status(400).json({
      error: field ? `${field}: ${issue.message}` : issue.message,
      code: 'VALIDATION_ERROR',
      issues: err.issues,
    });
    return;
  }
  // Postgres constraint errors that can be triggered by user input
  if (err?.code === '23505') {
    res.status(409).json({ error: 'That name or email is already taken', code: 'CONFLICT' });
    return;
  }
  if (err?.code === '23503') {
    res.status(400).json({ error: 'Referenced record does not exist in your organisation', code: 'INVALID_REFERENCE' });
    return;
  }
  if (err?.code === '22P02') {
    res.status(400).json({ error: 'Malformed id', code: 'BAD_REQUEST' });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON body', code: 'BAD_REQUEST' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong', code: 'INTERNAL' });
};
