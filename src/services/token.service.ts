import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import { Response } from 'express';
import { env } from '../config/env.js';
import { UserRole } from '../models/User.model.js';

export interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  email: string;
  type: 'access' | 'refresh';
}

export interface VideoPlaybackPayload {
  sub: string;
  lessonId: string;
  videoAssetId: string;
  courseId: string;
  exp: number;
}

export interface MfaChallengePayload {
  sub: string;
  purpose: 'admin_mfa';
}

export const ACCESS_COOKIE_NAME = 'ris_access_token';
export const REFRESH_COOKIE_NAME = 'ris_refresh_token';

export function signAccessToken(userId: string, email: string, role: UserRole): string {
  const options: SignOptions = { expiresIn: env.jwtAccessExpiresIn as SignOptions['expiresIn'] };
  return jwt.sign({ sub: userId, email, role, type: 'access' }, env.jwtAccessSecret, options);
}

export function signRefreshToken(userId: string, email: string, role: UserRole): string {
  const options: SignOptions = { expiresIn: env.jwtRefreshExpiresIn as SignOptions['expiresIn'] };
  return jwt.sign({ sub: userId, email, role, type: 'refresh' }, env.jwtRefreshSecret, options);
}

export function verifyAccessToken(token: string): AuthTokenPayload {
  const payload = jwt.verify(token, env.jwtAccessSecret) as AuthTokenPayload;
  if (payload.type !== 'access') {
    throw new Error('Invalid access token type');
  }
  return payload;
}

export function verifyRefreshToken(token: string): AuthTokenPayload {
  const payload = jwt.verify(token, env.jwtRefreshSecret) as AuthTokenPayload;
  if (payload.type !== 'refresh') {
    throw new Error('Invalid refresh token type');
  }
  return payload;
}

export function signMfaChallengeToken(userId: string): string {
  return jwt.sign({ sub: userId, purpose: 'admin_mfa' }, env.jwtAccessSecret, {
    expiresIn: '10m'
  });
}

export function verifyMfaChallengeToken(token: string): MfaChallengePayload {
  const payload = jwt.verify(token, env.jwtAccessSecret) as MfaChallengePayload;
  if (payload.purpose !== 'admin_mfa') {
    throw new Error('Invalid MFA token purpose');
  }
  return payload;
}

export function createVideoPlaybackToken(
  data: Omit<VideoPlaybackPayload, 'exp'>,
  ttlSeconds = 300
): string {
  const payload: VideoPlaybackPayload = {
    ...data,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', env.videoTokenSecret)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyVideoPlaybackToken(token: string): VideoPlaybackPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, signature] = parts;
    const expectedSig = crypto
      .createHmac('sha256', env.videoTokenSecret)
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as VideoPlaybackPayload;

    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function generateRandomToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(32).toString('hex');
  const hash = hashToken(raw);
  return { raw, hash };
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string
): void {
  const cookieBase = {
    httpOnly: true,
    secure: env.isProd,
    sameSite: (env.isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: '/'
  };

  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    ...cookieBase,
    maxAge: 24 * 60 * 60 * 1000
  });
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...cookieBase,
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

export function clearAuthCookies(res: Response): void {
  const cookieBase = {
    httpOnly: true,
    secure: env.isProd,
    sameSite: (env.isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: '/'
  };
  res.clearCookie(ACCESS_COOKIE_NAME, cookieBase);
  res.clearCookie(REFRESH_COOKIE_NAME, cookieBase);
}
