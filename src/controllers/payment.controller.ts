import crypto from 'crypto';
import { Request, Response } from 'express';
import { PaymentModel, IPayment } from '../models/Payment.model.js';
import { CourseModel } from '../models/Course.model.js';
import { BatchModel } from '../models/Batch.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { UserModel } from '../models/User.model.js';
import { NotificationModel } from '../models/Notification.model.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { EmailService } from '../services/email.service.js';
import {
  RazorpayPaymentProvider,
  defaultPaymentProvider
} from '../services/payment.provider.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { convertInrToCurrency, normalizeCurrency } from '../utils/currency.js';
import {
  assertDeliverableEmail,
  normalizeInternationalPhone
} from '../utils/emailValidation.js';

const FALLBACK_BATCHES: Record<string, { label: string; startDate: string }> = {
  'batch-1': { label: 'Batch 1', startDate: '21 November 2026' },
  'batch-2': { label: 'Batch 2', startDate: '15 December 2026' },
  'batch-3': { label: 'Batch 3', startDate: '15 January 2027' }
};

async function finalizeVerifiedPayment(params: {
  payment: IPayment;
  gatewayPaymentId: string;
  signature?: string;
}) {
  const { payment, gatewayPaymentId, signature } = params;

  // Idempotent guard: already finalized payments do not duplicate enrollment/notifications/emails
  if (payment.status === 'paid' || payment.status === 'captured') {
    const existingEnrollment = await EnrollmentModel.findOne({
      student: payment.student,
      course: payment.course
    }).lean();
    return { payment, enrollment: existingEnrollment, alreadyProcessed: true };
  }

  payment.status = 'paid';
  payment.paidAt = new Date();
  payment.razorpayPaymentId = gatewayPaymentId;
  if (signature) payment.razorpaySignature = signature;
  await payment.save();

  const course = await CourseModel.findById(payment.course).lean();
  const enrollment = await EnrollmentModel.findOneAndUpdate(
    { student: payment.student, course: payment.course },
    {
      $set: {
        batchId: payment.batchId,
        batchLabel: payment.batchLabel,
        batchDate: payment.batchDate,
        payment: payment._id,
        paymentOption: payment.paymentMode === 'emi' ? 'emi' : 'full',
        status: 'active'
      },
      $setOnInsert: {
        reservationId: `ENR-${Date.now().toString().slice(-6)}`,
        enrolledAt: new Date(),
        progressPercent: 0
      }
    },
    { upsert: true, new: true }
  );

  // Sync batch enrollment count
  await BatchModel.updateOne(
    { course: payment.course, batchId: payment.batchId },
    { $inc: { enrolledCount: 1 } }
  );

  // Notify student
  const paidDisplay = `${payment.amount.toLocaleString('en-US')} ${payment.currency || 'INR'}`;
  if (payment.student) {
    await NotificationModel.create({
      recipient: payment.student,
      title: `Payment Confirmed: ${payment.courseTitle}`,
      message: `${paidDisplay} received (${payment.receiptCode}). Your ${payment.batchLabel} (${payment.batchDate}) access is now unlocked.`,
      type: 'payment',
      actionUrl: course ? `/learn/courses/${course.slug}` : '/learn/courses'
    });
  }

  // Notify all active Admins so Admin Dashboard / alerts reflect new purchase immediately
  const admins = await UserModel.find({
    role: { $in: ['Admin', 'SuperAdmin'] },
    status: 'active'
  })
    .select('_id')
    .lean();
  if (admins.length > 0) {
    await NotificationModel.insertMany(
      admins.map((adm) => ({
        recipient: adm._id,
        title: `New Enrollment Payment: ${paidDisplay}`,
        message: `${payment.studentName} enrolled in ${payment.courseTitle} (${payment.batchLabel}).`,
        type: 'payment',
        actionUrl: '/admin/students'
      }))
    );
  }

  await EmailService.sendPaymentReceiptEmail({
    receiptCode: payment.receiptCode,
    paymentId: gatewayPaymentId,
    fullName: payment.studentName,
    email: payment.studentEmail,
    phone: payment.studentPhone,
    courseTitle: payment.courseTitle,
    batchLabel: payment.batchLabel,
    batchDate: payment.batchDate,
    paymentMode: payment.paymentMode,
    amount: payment.amount,
    currency: payment.currency || 'INR'
  });

  return { payment, enrollment, alreadyProcessed: false };
}

export const PaymentController = {
  listPayments: asyncHandler(async (req: Request, res: Response) => {
    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    const filter: Record<string, unknown> = isAdmin ? {} : { student: req.user!.id };
    if (isAdmin && req.query.status && String(req.query.status) !== 'all') {
      const st = String(req.query.status);
      filter.status = st === 'paid' ? { $in: ['paid', 'captured'] } : st;
    }

    const items = await PaymentModel.find(filter)
      .populate('course', 'title slug')
      .populate('student', 'fullName email studentCode')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, items });
  }),

  createOrder: asyncHandler(async (req: Request, res: Response) => {
    const {
      courseId,
      batchId,
      paymentOption,
      currency: requestedCurrency,
      countryCode,
      countryName,
      fullName,
      phone,
      email
    } = req.body;
    const course = await CourseModel.findById(courseId).lean();
    if (!course || !course.isPublished) {
      throw new ApiError(404, 'Selected course is not available.');
    }

    const studentUser = await UserModel.findById(req.user!.id)
      .select('fullName email phone')
      .lean();

    const effectiveEmail = email?.trim() || studentUser?.email || req.user!.email;
    const emailCheck = await assertDeliverableEmail(effectiveEmail);
    const normalizedPhone = normalizeInternationalPhone(
      phone?.trim() || studentUser?.phone
    );

    const batchDoc = await BatchModel.findOne({ course: course._id, batchId }).lean();
    const courseBatchOption = course.batches?.find((b) => b.batchId === batchId);
    const chosenBatch = batchDoc
      ? {
          batchId: batchDoc.batchId,
          label: batchDoc.label,
          startDate: batchDoc.startDate,
          isOpen: batchDoc.isOpen,
          seatsLimit: batchDoc.seatsLimit,
          enrolledCount: batchDoc.enrolledCount
        }
      : courseBatchOption
        ? {
            batchId: courseBatchOption.batchId,
            label: courseBatchOption.label,
            startDate: courseBatchOption.startDate,
            isOpen: courseBatchOption.isOpen,
            seatsLimit: courseBatchOption.seatsLimit,
            enrolledCount: 0
          }
        : {
            batchId: batchId || 'batch-1',
            label: FALLBACK_BATCHES[batchId]?.label || 'Batch 1',
            startDate: FALLBACK_BATCHES[batchId]?.startDate || '21 November 2026',
            isOpen: true,
            seatsLimit: 40,
            enrolledCount: 0
          };

    if (!chosenBatch.isOpen) {
      throw new ApiError(400, `${chosenBatch.label} registration is currently closed.`);
    }

    // Server-side INR calculation + safe FX conversion for international buyers (client price never trusted)
    const discount = paymentOption === 'full' && course.price > 5000 ? 2000 : 0;
    const amountInr = Math.max(1, course.price - discount);
    const targetCurrency = normalizeCurrency(requestedCurrency);
    const pricing = convertInrToCurrency(amountInr, targetCurrency);

    const receiptCode = `RCP-${Date.now().toString().slice(-6)}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const order = await defaultPaymentProvider.createOrder({
      amountSubunits: pricing.amountSubunits,
      currency: pricing.currency,
      receiptCode,
      notes: {
        courseId: String(course._id),
        batchId: chosenBatch.batchId,
        studentId: req.user!.id,
        countryCode: countryCode || 'IN'
      }
    });

    const payment = await PaymentModel.create({
      receiptCode,
      student: req.user!.id,
      studentName: fullName?.trim() || studentUser?.fullName || req.user!.fullName,
      studentEmail: emailCheck.normalizedEmail,
      studentPhone: normalizedPhone || 'Not provided',
      course: course._id,
      courseTitle: course.title,
      batchId: chosenBatch.batchId,
      batchLabel: chosenBatch.label,
      batchDate: chosenBatch.startDate,
      amount: pricing.amount,
      currency: pricing.currency,
      baseAmountInr: pricing.baseAmountInr,
      countryCode: countryCode || undefined,
      countryName: countryName || undefined,
      paymentMode: paymentOption === 'full' ? 'full' : 'emi',
      provider: 'razorpay',
      gatewayName: defaultPaymentProvider.name,
      razorpayOrderId: order.gatewayOrderId,
      status: 'pending'
    });

    let mockHint: { paymentId: string; signature: string } | undefined;
    if (order.mockMode && defaultPaymentProvider instanceof RazorpayPaymentProvider) {
      const mockPayId = `pay_mock_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      mockHint = {
        paymentId: mockPayId,
        signature: defaultPaymentProvider.signTestCheckout(order.gatewayOrderId, mockPayId)
      };
    }

    res.status(201).json({
      success: true,
      paymentId: String(payment._id),
      receiptCode: payment.receiptCode,
      orderId: order.gatewayOrderId,
      amount: pricing.amount,
      baseAmountInr: pricing.baseAmountInr,
      amountPaise: order.amountSubunits,
      amountSubunits: order.amountSubunits,
      currency: order.currency,
      keyId: order.keyId,
      mockMode: order.mockMode,
      mockHint,
      batchLabel: chosenBatch.label,
      batchDate: chosenBatch.startDate,
      courseTitle: course.title
    });
  }),

  verifyPayment: asyncHandler(async (req: Request, res: Response) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    const payment = await PaymentModel.findOne({ razorpayOrderId: razorpay_order_id });
    if (!payment) {
      throw new ApiError(404, 'Payment order not found.');
    }
    if (String(payment.student) !== req.user!.id && req.user!.role === 'Student') {
      throw new ApiError(403, 'You cannot verify another student’s payment order.');
    }

    const isValidSig = defaultPaymentProvider.verifyCheckoutSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature
    });

    if (!isValidSig) {
      payment.status = 'failed';
      payment.failureReason = 'Gateway signature verification failed';
      await payment.save();
      throw new ApiError(400, 'Payment signature verification failed. No enrollment was activated.');
    }

    const result = await finalizeVerifiedPayment({
      payment,
      gatewayPaymentId: razorpay_payment_id,
      signature: razorpay_signature
    });

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'PAYMENT_VERIFIED',
      resourceType: 'Payment',
      resourceId: String(payment._id),
      details: { orderId: razorpay_order_id, amount: payment.amount }
    });

    res.json({
      success: true,
      alreadyProcessed: result.alreadyProcessed,
      payment: result.payment,
      enrollment: result.enrollment
    });
  }),

  markPaymentFailed: asyncHandler(async (req: Request, res: Response) => {
    const { orderId, reason } = req.body;
    const payment = await PaymentModel.findOne({
      razorpayOrderId: orderId,
      student: req.user!.id
    });
    if (!payment) {
      throw new ApiError(404, 'Payment order not found.');
    }
    if (payment.status === 'pending') {
      payment.status = 'failed';
      payment.failureReason = reason || 'Payment cancelled by user';
      await payment.save();
    }
    res.json({ success: true, payment });
  }),

  handleWebhook: asyncHandler(async (req: Request, res: Response) => {
    const signatureHeader = String(req.headers['x-razorpay-signature'] || '');
    const rawBody =
      (req as Request & { rawBody?: Buffer }).rawBody ||
      Buffer.from(JSON.stringify(req.body || {}), 'utf8');

    const isValid = defaultPaymentProvider.verifyWebhookSignature(rawBody, signatureHeader);
    if (!isValid) {
      throw new ApiError(401, 'Invalid webhook signature.');
    }

    const eventName = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;
    const orderId = paymentEntity?.order_id;
    const paymentId = paymentEntity?.id;

    if ((eventName === 'payment.captured' || eventName === 'order.paid') && orderId && paymentId) {
      const payment = await PaymentModel.findOne({ razorpayOrderId: orderId });
      if (payment) {
        await finalizeVerifiedPayment({
          payment,
          gatewayPaymentId: String(paymentId)
        });
      }
    } else if (eventName === 'payment.failed' && orderId) {
      const payment = await PaymentModel.findOne({ razorpayOrderId: orderId });
      if (payment && payment.status === 'pending') {
        payment.status = 'failed';
        payment.failureReason = paymentEntity?.error_description || 'Gateway reported failure';
        await payment.save();
      }
    }

    res.json({ success: true, received: true });
  }),

  updatePaymentStatus: asyncHandler(async (req: Request, res: Response) => {
    const payment = await PaymentModel.findByIdAndUpdate(
      req.params.id,
      { $set: { status: req.body.status, notes: req.body.notes } },
      { new: true }
    );
    if (!payment) throw new ApiError(404, 'Payment record not found.');

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'PAYMENT_STATUS_UPDATE',
      resourceType: 'Payment',
      resourceId: String(payment._id),
      details: { status: req.body.status }
    });

    res.json({ success: true, payment });
  })
};
