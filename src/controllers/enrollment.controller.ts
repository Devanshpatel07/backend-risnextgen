import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { CourseModel } from '../models/Course.model.js';
import { UserModel } from '../models/User.model.js';
import { PaymentModel } from '../models/Payment.model.js';
import { NotificationModel } from '../models/Notification.model.js';
import { EmailService } from '../services/email.service.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildPaginatedResponse, getPagination } from '../utils/pagination.js';

const BATCH_LOOKUP: Record<string, { label: string; date: string }> = {
  'batch-1': { label: 'Batch 1', date: '21 November 2026' },
  'batch-2': { label: 'Batch 2', date: '15 December 2026' },
  'batch-3': { label: 'Batch 3', date: '15 January 2027' }
};

export const EnrollmentController = {
  // Public reservation or authenticated student fast-track enrollment
  reserveOrEnroll: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, fullName, email, phone, batchId, paymentOption } = req.body;

    const course = await CourseModel.findById(courseId).lean();
    if (!course) {
      throw new ApiError(404, 'Selected program not found.');
    }

    let targetUser = req.user ? await UserModel.findById(req.user.id) : null;
    if (!targetUser) {
      if (!fullName || !email || !phone) {
        throw new ApiError(400, 'Full name, email, and WhatsApp phone number are required.');
      }
      const normalizedEmail = email.toLowerCase();
      targetUser = await UserModel.findOne({ email: normalizedEmail });
      if (!targetUser) {
        const tempPasswordHash = await bcrypt.hash(`RIS@${Date.now().toString(36)}`, 10);
        targetUser = await UserModel.create({
          fullName,
          email: normalizedEmail,
          phone,
          passwordHash: tempPasswordHash,
          role: 'Student',
          status: 'active',
          studentCode: `RIS-${new Date().getFullYear()}-${String(
            Math.floor(10000 + Math.random() * 90000)
          )}`
        });
      }
    }

    const chosenBatch =
      course.batches?.find((b) => b.batchId === batchId) ||
      (BATCH_LOOKUP[batchId]
        ? {
            batchId,
            label: BATCH_LOOKUP[batchId].label,
            startDate: BATCH_LOOKUP[batchId].date
          }
        : {
            batchId: 'batch-1',
            label: 'Batch 1',
            startDate: '21 November 2026'
          });

    const reservationId = `RSV-${new Date().getFullYear()}-${String(
      Math.floor(1000 + Math.random() * 9000)
    )}`;

    const payment = await PaymentModel.create({
      receiptCode: `PAY-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
      student: targetUser._id,
      studentName: targetUser.fullName,
      studentEmail: targetUser.email,
      studentPhone: phone || targetUser.phone || 'Not provided',
      course: course._id,
      courseTitle: course.title,
      batchId: chosenBatch.batchId,
      batchLabel: chosenBatch.label,
      batchDate: chosenBatch.startDate,
      amount: course.price,
      paymentMode: paymentOption === 'full' ? 'full' : 'emi',
      provider: 'reservation',
      status: 'pending'
    });

    const enrollment = await EnrollmentModel.findOneAndUpdate(
      { student: targetUser._id, course: course._id },
      {
        $set: {
          batchId: chosenBatch.batchId,
          batchLabel: chosenBatch.label,
          batchDate: chosenBatch.startDate,
          paymentOption: paymentOption || 'emi',
          payment: payment._id,
          status: 'active'
        },
        $setOnInsert: {
          reservationId,
          enrolledAt: new Date(),
          progressPercent: 0
        }
      },
      { upsert: true, new: true, runValidators: true }
    );

    await NotificationModel.create({
      recipient: targetUser._id,
      title: `Enrolled: ${course.title}`,
      message: `Your seat in ${chosenBatch.label} (${chosenBatch.startDate}) is confirmed. Live sessions run at 6:00 PM IST.`,
      type: 'enrollment',
      actionUrl: `/learn/courses/${course.slug}`
    });

    await EmailService.sendReservationEmails({
      reservationId: enrollment.reservationId || reservationId,
      fullName: targetUser.fullName,
      email: targetUser.email,
      phone: phone || targetUser.phone || 'N/A',
      courseTitle: course.title,
      batchLabel: chosenBatch.label,
      batchDate: chosenBatch.startDate,
      paymentOption: paymentOption || 'emi',
      fee: course.price
    });

    res.status(201).json({
      success: true,
      reservationId: enrollment.reservationId || reservationId,
      batchLabel: chosenBatch.label,
      batchDate: chosenBatch.startDate,
      enrollment,
      message: 'Seat reserved and enrollment activated in platform database.'
    });
  }),

  // Student: Get own paid / active enrolled courses with progress
  getMyEnrollments: asyncHandler(async (req: Request, res: Response) => {
    const enrollments = await EnrollmentModel.find({
      student: req.user!.id,
      status: { $in: ['active', 'completed'] }
    })
      .populate(
        'course',
        'title slug subtitle thumbnailUrl duration difficultyLevel categoryName mentorName mentorAvatar mode totalModulesCount totalLessonsCount'
      )
      .populate('lastAccessedLesson', 'title durationLabel')
      .sort({ enrolledAt: -1 })
      .lean();

    res.json({ success: true, items: enrollments });
  }),

  // Admin: List all enrollments / reservations with batch filter
  listAllEnrollments: asyncHandler(async (req: Request, res: Response) => {
    const pagination = getPagination(req, 20, 100);
    const { batchId, courseId, status, search } = req.query;

    const filter: Record<string, unknown> = {};
    if (batchId && String(batchId).toLowerCase() !== 'all') {
      filter.batchId = String(batchId);
    }
    if (courseId && String(courseId).toLowerCase() !== 'all') {
      filter.course = String(courseId);
    }
    if (status && String(status).toLowerCase() !== 'all') {
      filter.status = String(status);
    }

    let query = EnrollmentModel.find(filter)
      .populate('student', 'fullName email phone studentCode status')
      .populate('course', 'title slug categoryName duration price')
      .populate('payment', 'receiptCode amount status paymentMode')
      .sort({ enrolledAt: -1 });

    if (!search) {
      const [items, total] = await Promise.all([
        query.skip(pagination.skip).limit(pagination.limit).lean(),
        EnrollmentModel.countDocuments(filter)
      ]);
      return res.json({ success: true, ...buildPaginatedResponse(items, total, pagination) });
    }

    const allItems = await query.lean();
    const q = String(search).trim().toLowerCase();
    const filtered = allItems.filter((item) => {
      const stu = item.student as any;
      const crs = item.course as any;
      return (
        stu?.fullName?.toLowerCase().includes(q) ||
        stu?.email?.toLowerCase().includes(q) ||
        item.reservationId?.toLowerCase().includes(q) ||
        crs?.title?.toLowerCase().includes(q)
      );
    });
    const paged = filtered.slice(pagination.skip, pagination.skip + pagination.limit);
    return res.json({
      success: true,
      ...buildPaginatedResponse(paged, filtered.length, pagination)
    });
  }),

  // Admin: Manually grant enrollment
  adminCreateEnrollment: asyncHandler(async (req: Request, res: Response) => {
    const { studentId, courseId, batchId, status } = req.body;
    const [student, course] = await Promise.all([
      UserModel.findById(studentId).lean(),
      CourseModel.findById(courseId).lean()
    ]);

    if (!student || !course) {
      throw new ApiError(404, 'Student or course not found.');
    }

    const batch = BATCH_LOOKUP[batchId || 'batch-1'] || BATCH_LOOKUP['batch-1'];
    const enrollment = await EnrollmentModel.findOneAndUpdate(
      { student: student._id, course: course._id },
      {
        $set: {
          batchId: batchId || 'batch-1',
          batchLabel: batch.label,
          batchDate: batch.date,
          paymentOption: 'admin_granted',
          status: status || 'active'
        },
        $setOnInsert: {
          reservationId: `ADM-${Date.now().toString().slice(-6)}`,
          enrolledAt: new Date()
        }
      },
      { upsert: true, new: true }
    );

    await NotificationModel.create({
      recipient: student._id,
      title: `Course Access Granted: ${course.title}`,
      message: `An administrator enrolled you into ${batch.label} (${batch.date}).`,
      type: 'enrollment',
      actionUrl: `/learn/courses/${course.slug}`
    });

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ENROLLMENT_GRANT',
      resourceType: 'Enrollment',
      resourceId: String(enrollment._id),
      details: { studentId, courseId, batchId }
    });

    res.status(201).json({ success: true, enrollment });
  }),

  // Admin: Update or remove enrollment
  adminUpdateEnrollment: asyncHandler(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const update: Record<string, unknown> = {};
    if (req.body.status) update.status = req.body.status;
    if (req.body.batchId && BATCH_LOOKUP[req.body.batchId]) {
      update.batchId = req.body.batchId;
      update.batchLabel = BATCH_LOOKUP[req.body.batchId].label;
      update.batchDate = BATCH_LOOKUP[req.body.batchId].date;
    }

    const enrollment = await EnrollmentModel.findByIdAndUpdate(
      id,
      { $set: update },
      { new: true }
    );
    if (!enrollment) throw new ApiError(404, 'Enrollment not found.');

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ENROLLMENT_UPDATE',
      resourceType: 'Enrollment',
      resourceId: id,
      details: update
    });

    res.json({ success: true, enrollment });
  }),

  adminDeleteEnrollment: asyncHandler(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const removed = await EnrollmentModel.findByIdAndDelete(id).lean();
    if (!removed) throw new ApiError(404, 'Enrollment not found.');

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ENROLLMENT_DELETE',
      resourceType: 'Enrollment',
      resourceId: id
    });

    res.json({ success: true, message: 'Enrollment removed.' });
  })
};
