import { Router } from 'express';
import { PaymentController } from '../controllers/payment.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { createPaymentOrderSchema, verifyPaymentSchema } from '../validators/lms.validator.js';

const router = Router();

// Public gateway webhook (authenticated via HMAC signature header)
router.post('/webhook', PaymentController.handleWebhook);

router.get('/', requireAuth, PaymentController.listPayments);
router.post(
  '/create-order',
  requireAuth,
  validateBody(createPaymentOrderSchema),
  PaymentController.createOrder
);
router.post(
  '/verify',
  requireAuth,
  validateBody(verifyPaymentSchema),
  PaymentController.verifyPayment
);
router.post('/mark-failed', requireAuth, PaymentController.markPaymentFailed);

// Backward-compatible aliases
router.post(
  '/razorpay/order',
  requireAuth,
  validateBody(createPaymentOrderSchema),
  PaymentController.createOrder
);
router.post(
  '/razorpay/verify',
  requireAuth,
  validateBody(verifyPaymentSchema),
  PaymentController.verifyPayment
);

router.patch(
  '/:id/status',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  PaymentController.updatePaymentStatus
);

export default router;
