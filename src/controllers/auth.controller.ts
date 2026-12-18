import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { UserModel } from '../models/User.model.js';
import { SettingModel } from '../models/Setting.model.js';
import { NotificationModel } from '../models/Notification.model.js';
import {
  clearAuthCookies,
  generateRandomToken,
  hashToken,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  signAccessToken,
  signMfaChallengeToken,
  signRefreshToken,
  verifyMfaChallengeToken,
  verifyRefreshToken
} from '../services/token.service.js';
import { EmailService } from '../services/email.service.js';
import { MfaService } from '../services/mfa.service.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';
import {
  assertDeliverableEmail,
  normalizeInternationalPhone
} from '../utils/emailValidation.js';

function sanitizeUser(user: Record<string, any>) {
  return {
    id: String(user._id),
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    studentCode: user.studentCode,
    avatarUrl: user.avatarUrl,
    headline: user.headline,
    bio: user.bio,
    location: user.location,
    emailVerified: Boolean(user.emailVerified),
    mfaEnabled: Boolean(user.mfaEnabled),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt
  };
}

function buildVerificationChallenge() {
  const verifyToken = generateRandomToken();
  const otp = MfaService.generateEmailOtp();
  const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const linkExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return { verifyToken, otp, otpExpiresAt, linkExpiresAt };
}

export const AuthController = {
  register: asyncHandler(async (req: Request, res: Response) => {
    const settings = await SettingModel.findOne({ key: 'platform_settings' }).lean();
    if (settings && settings.features && settings.features.enableSelfRegistration === false) {
      throw new ApiError(403, 'Public registration is currently disabled by administrator.');
    }

    const { fullName, email, phone, password } = req.body;
    const emailCheck = await assertDeliverableEmail(email);
    const normalizedEmail = emailCheck.normalizedEmail;
    const normalizedPhone = normalizeInternationalPhone(phone);

    const existing = await UserModel.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      throw new ApiError(409, 'An account with this email address already exists.');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const { verifyToken, otp, otpExpiresAt, linkExpiresAt } = buildVerificationChallenge();
    const studentCode = `RIS-${new Date().getFullYear()}-${String(
      Math.floor(10000 + Math.random() * 90000)
    )}`;

    const user = await UserModel.create({
      fullName,
      email: normalizedEmail,
      phone: normalizedPhone,
      passwordHash,
      role: 'Student',
      status: 'active',
      studentCode,
      emailVerified: false,
      emailVerificationTokenHash: verifyToken.hash,
      emailVerificationExpires: linkExpiresAt,
      emailVerificationOtpHash: otp.hash,
      emailVerificationOtpExpires: otpExpiresAt
    });

    const verifyUrl = `${env.frontendUrl}/verify-email?token=${verifyToken.raw}`;
    const emailDispatched = await EmailService.sendVerificationEmail(
      user.email,
      user.fullName,
      verifyUrl,
      otp.code
    );

    await NotificationModel.create({
      recipient: user._id,
      title: 'Welcome to RIS NextGen LMS',
      message: 'Explore our 100% online live cohorts and complete your email verification.',
      type: 'system',
      actionUrl: '/learn/profile'
    });

    const accessToken = signAccessToken(String(user._id), user.email, user.role);
    const refreshToken = signRefreshToken(String(user._id), user.email, user.role);
    setAuthCookies(res, accessToken, refreshToken);

    await recordAuditLog({
      req,
      actorId: String(user._id),
      actorEmail: user.email,
      actorRole: user.role,
      action: 'AUTH_REGISTER',
      resourceType: 'User',
      resourceId: String(user._id)
    });

    res.status(201).json({
      success: true,
      message: emailDispatched
        ? 'Account created! A 6-digit verification OTP has been emailed to your inbox.'
        : 'Account created! Complete verification once SMTP delivery is configured.',
      emailDispatched,
      user: sanitizeUser(user.toObject()),
      accessToken
    });
  }),

  login: asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body;
    const normalizedEmail = email.toLowerCase();

    const user = await UserModel.findOne({ email: normalizedEmail }).select(
      '+passwordHash +mfaSecret'
    );
    if (!user) {
      throw new ApiError(401, 'Invalid email address or password.');
    }

    if (user.status === 'suspended') {
      throw new ApiError(
        403,
        user.suspendedReason
          ? `Account suspended: ${user.suspendedReason}`
          : 'This account has been suspended.'
      );
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      await recordAuditLog({
        req,
        actorId: String(user._id),
        actorEmail: user.email,
        actorRole: user.role,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'User',
        resourceId: String(user._id),
        status: 'failure'
      });
      throw new ApiError(401, 'Invalid email address or password.');
    }

    // Enforce Admin MFA when enabled on admin user and dispatch email OTP immediately
    if ((user.role === 'Admin' || user.role === 'SuperAdmin') && user.mfaEnabled) {
      const otp = MfaService.generateEmailOtp();
      user.mfaEmailOtpHash = otp.hash;
      user.mfaEmailOtpExpires = otp.expiresAt;
      await user.save();

      const delivery = await EmailService.sendAdminMfaCodeWithStatus(
        user.email,
        user.fullName,
        otp.code
      );
      const challengeToken = signMfaChallengeToken(String(user._id));
      return res.json({
        success: true,
        mfaRequired: true,
        challengeToken,
        emailOtpSent: delivery.sent,
        mfaDeliveryWarning: delivery.sent ? undefined : delivery.reason,
        message: delivery.sent
          ? `A 6-digit verification OTP has been sent to ${user.email} (or enter your Authenticator App code).`
          : 'Enter your 6-digit Authenticator App code. Automatic email OTP delivery could not send — check SMTP_USER and 16-char Gmail App Password (SMTP_PASS) on Render.'
      });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const accessToken = signAccessToken(String(user._id), user.email, user.role);
    const refreshToken = signRefreshToken(String(user._id), user.email, user.role);
    setAuthCookies(res, accessToken, refreshToken);

    await recordAuditLog({
      req,
      actorId: String(user._id),
      actorEmail: user.email,
      actorRole: user.role,
      action: 'AUTH_LOGIN',
      resourceType: 'User',
      resourceId: String(user._id)
    });

    return res.json({
      success: true,
      mfaRequired: false,
      user: sanitizeUser(user.toObject()),
      accessToken
    });
  }),

  sendAdminMfaEmailOtp: asyncHandler(async (req: Request, res: Response) => {
    const { challengeToken } = req.body;
    if (!challengeToken) {
      throw new ApiError(400, 'Challenge token is required.');
    }
    const payload = verifyMfaChallengeToken(challengeToken);
    const user = await UserModel.findById(payload.sub);
    if (!user) {
      throw new ApiError(404, 'Account not found.');
    }

    const otp = MfaService.generateEmailOtp();
    user.mfaEmailOtpHash = otp.hash;
    user.mfaEmailOtpExpires = otp.expiresAt;
    await user.save();

    const isTestEnv = env.nodeEnv === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
    const delivery = await EmailService.sendAdminMfaCodeWithStatus(
      user.email,
      user.fullName,
      otp.code
    );

    if (!delivery.sent && !isTestEnv) {
      throw new ApiError(
        503,
        `Could not send verification OTP to ${user.email}: ${delivery.reason || 'SMTP failed.'} Set SMTP_USER and a 16-character Gmail App Password in SMTP_PASS on Render, or enter your 6-digit Authenticator App code.`
      );
    }

    res.json({
      success: true,
      emailOtpSent: delivery.sent,
      message: `A 6-digit verification code has been dispatched to ${user.email}.`
    });
  }),

  verifyMfaLogin: asyncHandler(async (req: Request, res: Response) => {
    const { challengeToken, code } = req.body;
    let payload;
    try {
      payload = verifyMfaChallengeToken(challengeToken);
    } catch {
      throw new ApiError(401, 'MFA challenge expired. Please log in again.');
    }

    const user = await UserModel.findById(payload.sub).select(
      '+mfaSecret +mfaEmailOtpHash +mfaEmailOtpExpires'
    );
    if (!user) {
      throw new ApiError(404, 'User not found.');
    }

    const totpValid = user.mfaSecret ? MfaService.verifyTotp(code, user.mfaSecret) : false;
    const emailOtpValid =
      Boolean(user.mfaEmailOtpHash && user.mfaEmailOtpExpires) &&
      user.mfaEmailOtpExpires!.getTime() > Date.now() &&
      hashToken(code) === user.mfaEmailOtpHash;

    if (!totpValid && !emailOtpValid) {
      throw new ApiError(401, 'Invalid or expired verification code.');
    }

    user.mfaEmailOtpHash = undefined;
    user.mfaEmailOtpExpires = undefined;
    user.lastLoginAt = new Date();
    await user.save();

    const accessToken = signAccessToken(String(user._id), user.email, user.role);
    const refreshToken = signRefreshToken(String(user._id), user.email, user.role);
    setAuthCookies(res, accessToken, refreshToken);

    await recordAuditLog({
      req,
      actorId: String(user._id),
      actorEmail: user.email,
      actorRole: user.role,
      action: 'ADMIN_MFA_VERIFIED',
      resourceType: 'User',
      resourceId: String(user._id)
    });

    res.json({
      success: true,
      user: sanitizeUser(user.toObject()),
      accessToken
    });
  }),

  setupAdminMfa: asyncHandler(async (req: Request, res: Response) => {
    const user = await UserModel.findById(req.user!.id).select('+mfaSecret');
    if (!user) throw new ApiError(404, 'User not found.');

    const { secret, otpauthUrl } = MfaService.generateTotpSecret(user.email);
    const qrDataUrl = await MfaService.generateQrDataUrl(otpauthUrl);

    user.mfaSecret = secret;
    await user.save();

    res.json({
      success: true,
      secret,
      qrDataUrl
    });
  }),

  enableAdminMfa: asyncHandler(async (req: Request, res: Response) => {
    const { code } = req.body;
    if (!code) throw new ApiError(400, 'Authenticator code is required to enable MFA.');

    const user = await UserModel.findById(req.user!.id).select('+mfaSecret');
    if (!user || !user.mfaSecret) {
      throw new ApiError(400, 'MFA setup has not been initiated.');
    }

    if (!MfaService.verifyTotp(String(code), user.mfaSecret)) {
      throw new ApiError(400, 'Invalid authenticator verification code.');
    }

    user.mfaEnabled = true;
    await user.save();

    await recordAuditLog({
      req,
      actorId: String(user._id),
      actorEmail: user.email,
      actorRole: user.role,
      action: 'ADMIN_MFA_ENABLED',
      resourceType: 'User',
      resourceId: String(user._id)
    });

    res.json({ success: true, mfaEnabled: true, message: 'Admin MFA enabled successfully.' });
  }),

  disableAdminMfa: asyncHandler(async (req: Request, res: Response) => {
    const user = await UserModel.findById(req.user!.id);
    if (!user) throw new ApiError(404, 'User not found.');
    user.mfaEnabled = false;
    user.mfaSecret = undefined;
    await user.save();

    await recordAuditLog({
      req,
      actorId: String(user._id),
      actorEmail: user.email,
      actorRole: user.role,
      action: 'ADMIN_MFA_DISABLED',
      resourceType: 'User',
      resourceId: String(user._id)
    });

    res.json({ success: true, mfaEnabled: false });
  }),

  logout: asyncHandler(async (req: Request, res: Response) => {
    clearAuthCookies(res);
    if (req.user) {
      await recordAuditLog({
        req,
        actorId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'AUTH_LOGOUT',
        resourceType: 'User',
        resourceId: req.user.id
      });
    }
    res.json({ success: true, message: 'Logged out successfully.' });
  }),

  refresh: asyncHandler(async (req: Request, res: Response) => {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!token) throw new ApiError(401, 'Refresh token missing.');

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      throw new ApiError(401, 'Invalid refresh token.');
    }

    const user = await UserModel.findById(payload.sub);
    if (!user || user.status === 'suspended') {
      throw new ApiError(401, 'Account unavailable.');
    }

    const accessToken = signAccessToken(String(user._id), user.email, user.role);
    const refreshToken = signRefreshToken(String(user._id), user.email, user.role);
    setAuthCookies(res, accessToken, refreshToken);

    res.json({ success: true, accessToken, user: sanitizeUser(user.toObject()) });
  }),

  verifyEmail: asyncHandler(async (req: Request, res: Response) => {
    const rawToken = String(req.query.token || req.body?.token || '');
    if (!rawToken) throw new ApiError(400, 'Verification token is required.');

    const hashed = hashToken(rawToken);
    const user = await UserModel.findOne({
      emailVerificationTokenHash: hashed,
      emailVerificationExpires: { $gt: new Date() }
    });

    if (!user) {
      throw new ApiError(400, 'Email verification token is invalid or expired.');
    }

    user.emailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpires = undefined;
    user.emailVerificationOtpHash = undefined;
    user.emailVerificationOtpExpires = undefined;
    await user.save();

    res.json({ success: true, message: 'Email verified successfully. You can now access all features.' });
  }),

  verifyEmailOtp: asyncHandler(async (req: Request, res: Response) => {
    const normalizedEmail = String(req.body.email || '').trim().toLowerCase();
    const otpCode = String(req.body.otp || '').trim();
    const user = await UserModel.findOne({ email: normalizedEmail }).select(
      '+emailVerificationOtpHash +emailVerificationOtpExpires'
    );

    if (!user) {
      throw new ApiError(400, 'Invalid email address or verification OTP.');
    }
    if (user.emailVerified) {
      return res.json({
        success: true,
        message: 'Email is already verified.',
        user: sanitizeUser(user.toObject())
      });
    }

    const isOtpValid =
      Boolean(user.emailVerificationOtpHash && user.emailVerificationOtpExpires) &&
      user.emailVerificationOtpExpires!.getTime() > Date.now() &&
      hashToken(otpCode) === user.emailVerificationOtpHash;

    if (!isOtpValid) {
      throw new ApiError(400, 'Invalid or expired 6-digit verification OTP.');
    }

    user.emailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpires = undefined;
    user.emailVerificationOtpHash = undefined;
    user.emailVerificationOtpExpires = undefined;
    await user.save();

    res.json({
      success: true,
      message: 'Email verified successfully via 6-digit OTP.',
      user: sanitizeUser(user.toObject())
    });
  }),

  sendVerificationOtp: asyncHandler(async (req: Request, res: Response) => {
    const normalizedEmail = String(req.body.email || '').trim().toLowerCase();
    const user = await UserModel.findOne({ email: normalizedEmail });

    let emailDispatched = false;
    if (user && !user.emailVerified) {
      const { verifyToken, otp, otpExpiresAt, linkExpiresAt } = buildVerificationChallenge();
      user.emailVerificationTokenHash = verifyToken.hash;
      user.emailVerificationExpires = linkExpiresAt;
      user.emailVerificationOtpHash = otp.hash;
      user.emailVerificationOtpExpires = otpExpiresAt;
      await user.save();

      const verifyUrl = `${env.frontendUrl}/verify-email?token=${verifyToken.raw}`;
      emailDispatched = await EmailService.sendVerificationEmail(
        user.email,
        user.fullName,
        verifyUrl,
        otp.code
      );
    }

    res.json({
      success: true,
      emailDispatched,
      message:
        'If an unverified account exists for this email, a 6-digit verification OTP has been sent.'
    });
  }),

  resendVerification: asyncHandler(async (req: Request, res: Response) => {
    const user = await UserModel.findById(req.user!.id);
    if (!user) throw new ApiError(404, 'User not found.');
    if (user.emailVerified) {
      return res.json({ success: true, message: 'Email is already verified.' });
    }
    const { verifyToken, otp, otpExpiresAt, linkExpiresAt } = buildVerificationChallenge();
    user.emailVerificationTokenHash = verifyToken.hash;
    user.emailVerificationExpires = linkExpiresAt;
    user.emailVerificationOtpHash = otp.hash;
    user.emailVerificationOtpExpires = otpExpiresAt;
    await user.save();

    const verifyUrl = `${env.frontendUrl}/verify-email?token=${verifyToken.raw}`;
    const emailDispatched = await EmailService.sendVerificationEmail(
      user.email,
      user.fullName,
      verifyUrl,
      otp.code
    );

    res.json({
      success: true,
      emailDispatched,
      message: emailDispatched
        ? 'Verification OTP and link sent to your email.'
        : 'Verification OTP generated. Configure SMTP credentials on the server for direct inbox delivery.'
    });
  }),

  forgotPassword: asyncHandler(async (req: Request, res: Response) => {
    const normalizedEmail = req.body.email.toLowerCase();
    const user = await UserModel.findOne({ email: normalizedEmail });

    if (user) {
      const resetToken = generateRandomToken();
      user.passwordResetTokenHash = resetToken.hash;
      user.passwordResetExpires = new Date(Date.now() + 30 * 60 * 1000);
      await user.save();

      const resetUrl = `${env.frontendUrl}/reset-password?token=${resetToken.raw}`;
      await EmailService.sendPasswordResetEmail(user.email, user.fullName, resetUrl);
    }

    res.json({
      success: true,
      message: 'If an account matches this email, a password reset link has been sent.'
    });
  }),

  resetPassword: asyncHandler(async (req: Request, res: Response) => {
    const { token, newPassword } = req.body;
    const hashed = hashToken(token);

    const user = await UserModel.findOne({
      passwordResetTokenHash: hashed,
      passwordResetExpires: { $gt: new Date() }
    });

    if (!user) {
      throw new ApiError(400, 'Password reset token is invalid or has expired.');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpires = undefined;
    await user.save();

    res.json({ success: true, message: 'Password updated successfully. Please sign in.' });
  }),

  me: asyncHandler(async (req: Request, res: Response) => {
    const user = await UserModel.findById(req.user!.id).lean();
    if (!user) throw new ApiError(404, 'User not found.');
    res.json({ success: true, user: sanitizeUser(user) });
  }),

  updateProfile: asyncHandler(async (req: Request, res: Response) => {
    const updatePayload = { ...req.body };
    if (updatePayload.phone !== undefined) {
      updatePayload.phone = normalizeInternationalPhone(updatePayload.phone) || '';
    }
    const user = await UserModel.findByIdAndUpdate(
      req.user!.id,
      { $set: updatePayload },
      { new: true, runValidators: true }
    ).lean();
    if (!user) throw new ApiError(404, 'User not found.');
    res.json({ success: true, user: sanitizeUser(user) });
  })
};
