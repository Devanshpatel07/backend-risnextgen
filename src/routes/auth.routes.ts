import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sendEmailOtpSchema,
  updateProfileSchema,
  verifyEmailOtpSchema,
  verifyMfaSchema
} from '../validators/auth.validator.js';

const router = Router();

router.post('/register', validateBody(registerSchema), AuthController.register);
router.post('/login', validateBody(loginSchema), AuthController.login);
router.post('/mfa/email-otp', AuthController.sendAdminMfaEmailOtp);
router.post('/mfa/verify', validateBody(verifyMfaSchema), AuthController.verifyMfaLogin);
router.post('/logout', AuthController.logout);
router.post('/refresh', AuthController.refresh);
router.get('/verify-email', AuthController.verifyEmail);
router.post('/verify-email', AuthController.verifyEmail);
router.post('/send-verification-otp', validateBody(sendEmailOtpSchema), AuthController.sendVerificationOtp);
router.post('/verify-email-otp', validateBody(verifyEmailOtpSchema), AuthController.verifyEmailOtp);
router.post('/resend-verification', requireAuth, AuthController.resendVerification);
router.post('/forgot-password', validateBody(forgotPasswordSchema), AuthController.forgotPassword);
router.post('/reset-password', validateBody(resetPasswordSchema), AuthController.resetPassword);
router.get('/me', requireAuth, AuthController.me);
router.patch('/me', requireAuth, validateBody(updateProfileSchema), AuthController.updateProfile);

// Admin MFA management
router.post(
  '/mfa/setup',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  AuthController.setupAdminMfa
);
router.post(
  '/mfa/enable',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  AuthController.enableAdminMfa
);
router.post(
  '/mfa/disable',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  AuthController.disableAdminMfa
);

export default router;
