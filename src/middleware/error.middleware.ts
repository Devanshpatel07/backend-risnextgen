import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction) {
  next(new ApiError(404, `Endpoint not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof multer.MulterError) {
    const msg =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded file exceeds the maximum allowed upload size limit.'
        : err.message;
    return res.status(400).json({
      success: false,
      message: msg
    });
  }

  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      details: err.details
    });
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return res.status(400).json({
      success: false,
      message: Object.values(err.errors)[0]?.message || 'Database validation error',
      details: err.errors
    });
  }

  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({
      success: false,
      message: `Invalid identifier format for field "${err.path}".`
    });
  }

  if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
    const dupErr = err as { keyPattern?: Record<string, unknown> };
    const field = dupErr.keyPattern ? Object.keys(dupErr.keyPattern)[0] : 'field';
    return res.status(409).json({
      success: false,
      message: `A record with this ${field} already exists.`
    });
  }

  const message = err instanceof Error ? err.message : 'Internal Server Error';
  if (env.nodeEnv !== 'test') {
    console.error('[API ERROR]', err);
  }
  return res.status(500).json({
    success: false,
    message: env.isProd ? 'An unexpected server error occurred.' : message
  });
}
