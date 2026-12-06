import { NextFunction, Request, Response } from 'express';
import { ZodSchema } from 'zod';
import { ApiError } from '../utils/ApiError.js';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const formatted = parsed.error.issues.map((issue) => {
        const field = issue.path.join('.');
        const needsFieldPrefix =
          field && !issue.message.toLowerCase().includes(field.toLowerCase());
        return {
          path: field,
          message: needsFieldPrefix ? `${field}: ${issue.message}` : issue.message
        };
      });
      return next(new ApiError(400, formatted[0]?.message || 'Validation failed', formatted));
    }
    req.body = parsed.data;
    next();
  };
}
