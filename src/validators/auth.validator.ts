import { z } from 'zod';

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().trim().email('Valid email address is required'),
  phone: z.string().trim().min(7, 'Phone number is required').max(30).optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100)
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required')
});

export const verifyMfaSchema = z.object({
  challengeToken: z.string().min(10, 'Challenge token is required'),
  code: z.string().trim().min(6, 'Verification code must be 6 digits').max(8)
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email address is required')
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Reset token is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100)
});

export const verifyEmailOtpSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Email verification OTP must be a 6-digit code')
});

export const sendEmailOtpSchema = z.object({
  email: z.string().trim().email('Valid email address is required')
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  headline: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(1000).optional(),
  avatarUrl: z.string().trim().max(500).optional()
});
