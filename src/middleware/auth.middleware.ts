import { NextFunction, Request, Response } from 'express';
import { UserModel, UserRole } from '../models/User.model.js';
import {
  ACCESS_COOKIE_NAME,
  verifyAccessToken
} from '../services/token.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: string;
  studentCode?: string;
  avatarUrl?: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function extractTokenFromRequest(req: Request): string | null {
  const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME];
  if (cookieToken && typeof cookieToken === 'string') {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export const requireAuth = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractTokenFromRequest(req);
    if (!token) {
      throw new ApiError(401, 'Authentication required. Please log in.');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new ApiError(401, 'Session expired or invalid. Please log in again.');
    }

    const user = await UserModel.findById(payload.sub).lean();
    if (!user) {
      throw new ApiError(401, 'User account no longer exists.');
    }
    if (user.status === 'suspended') {
      throw new ApiError(
        403,
        user.suspendedReason
          ? `Account suspended: ${user.suspendedReason}`
          : 'Your account has been suspended. Contact support.'
      );
    }

    req.user = {
      id: String(user._id),
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
      studentCode: user.studentCode,
      avatarUrl: user.avatarUrl,
      emailVerified: Boolean(user.emailVerified),
      mfaEnabled: Boolean(user.mfaEnabled)
    };

    next();
  }
);

export const optionalAuth = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractTokenFromRequest(req);
    if (!token) {
      return next();
    }
    try {
      const payload = verifyAccessToken(token);
      const user = await UserModel.findById(payload.sub).lean();
      if (user && user.status !== 'suspended') {
        req.user = {
          id: String(user._id),
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          status: user.status,
          studentCode: user.studentCode,
          avatarUrl: user.avatarUrl,
          emailVerified: Boolean(user.emailVerified),
          mfaEnabled: Boolean(user.mfaEnabled)
        };
      }
    } catch {
      // Ignore expired/invalid optional auth token
    }
    next();
  }
);

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have permission to access this resource.'));
    }
    next();
  };
}
