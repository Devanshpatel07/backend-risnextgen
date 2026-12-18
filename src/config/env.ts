import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend .env first, falling back to legacy server/.env for existing SMTP settings
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../server/.env') });
dotenv.config();

const parseOrigins = (raw: string | undefined): string[] => {
  const defaults = [
    'http://localhost:3000',
    'https://frontend-risnextgen.vercel.app',
    'https://ris-next-gen.vercel.app'
  ];
  if (!raw) return defaults;
  const parsed = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return Array.from(new Set([...parsed, ...defaults]));
};

const resolvedSmtpPass = (
  process.env.SMTP_PASS ||
  process.env.EMAIL_PASS ||
  process.env.GMAIL_APP_PASSWORD ||
  process.env.GMAIL_PASS ||
  process.env.MAIL_PASS ||
  ''
).replace(/["'\s]/g, '');

const resolvedSmtpUser = (
  process.env.SMTP_USER ||
  process.env.EMAIL_USER ||
  process.env.GMAIL_USER ||
  process.env.MAIL_USER ||
  (resolvedSmtpPass ? process.env.ADMIN_EMAIL : '') ||
  ''
).trim();

export const env = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/risnext_lms',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  allowedOrigins: parseOrigins(process.env.ALLOWED_ORIGINS || process.env.FRONTEND_URL),
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'dev-only-risnext-access-secret-please-rotate-32ch',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'dev-only-risnext-refresh-secret-please-rotate-32ch',
  videoTokenSecret:
    process.env.VIDEO_TOKEN_SECRET || 'dev-only-risnext-video-hmac-secret-please-rotate-32ch',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '1d',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  smtpHost: (process.env.SMTP_HOST || 'smtp.gmail.com').trim(),
  smtpPort: parseInt(process.env.SMTP_PORT || '587', 10),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: resolvedSmtpUser,
  smtpPass: resolvedSmtpPass,
  resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
  resendFrom: (process.env.RESEND_FROM || 'RIS NextGen LMS <onboarding@resend.dev>').trim(),
  adminEmail: (process.env.ADMIN_EMAIL || resolvedSmtpUser || 'risnextgenpvtltd@gmail.com').trim(),
  storageProvider: process.env.STORAGE_PROVIDER || 'local',
  s3Bucket: process.env.S3_BUCKET || '',
  s3Region: process.env.S3_REGION || '',
  s3Endpoint: process.env.S3_ENDPOINT || '',
  s3AccessKey: process.env.S3_ACCESS_KEY || '',
  s3SecretKey: process.env.S3_SECRET_KEY || '',
  razorpayKeyId: (process.env.RAZORPAY_KEY_ID || '').trim(),
  razorpayKeySecret: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
  razorpayWebhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim(),
  allowMockPayments: process.env.ALLOW_MOCK_PAYMENTS !== 'false'
} as const;
