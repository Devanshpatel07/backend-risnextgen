import { Request, Response } from 'express';
import { UserModel } from '../models/User.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { LiveSessionModel } from '../models/LiveSession.model.js';
import { AssignmentModel } from '../models/Assignment.model.js';
import { SubmissionModel } from '../models/Submission.model.js';
import { QuizAttemptModel } from '../models/QuizAttempt.model.js';
import { AttendanceModel } from '../models/Attendance.model.js';
import { PaymentModel } from '../models/Payment.model.js';
import { SupportTicketModel } from '../models/SupportTicket.model.js';
import { NotificationModel } from '../models/Notification.model.js';
import { AnnouncementModel } from '../models/Announcement.model.js';
import { LessonProgressModel } from '../models/LessonProgress.model.js';
import { CertificateModel } from '../models/Certificate.model.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildPaginatedResponse, getPagination } from '../utils/pagination.js';

export const StudentController = {
  // Student Dashboard Overview (aggregated from real MongoDB records)
  getDashboardOverview: asyncHandler(async (req: Request, res: Response) => {
    const studentId = req.user!.id;

    const enrollments = await EnrollmentModel.find({
      student: studentId,
      status: { $in: ['active', 'completed'] }
    })
      .populate(
        'course',
        'title slug thumbnailUrl duration difficultyLevel categoryName mentorName mode totalLessonsCount'
      )
      .populate('lastAccessedLesson', 'title durationLabel')
      .sort({ updatedAt: -1 })
      .lean();

    const courseIds = enrollments.map((e) => (e.course as any)?._id).filter(Boolean);

    const [
      upcomingClasses,
      recentProgress,
      assignments,
      submissions,
      notifications,
      announcements,
      certificatesCount
    ] = await Promise.all([
      LiveSessionModel.find({
        course: { $in: courseIds },
        status: { $in: ['scheduled', 'live'] },
        scheduledAt: { $gte: new Date(Date.now() - 2 * 60 * 60 * 1000) }
      })
        .populate('course', 'title slug')
        .sort({ scheduledAt: 1 })
        .limit(5)
        .lean(),
      LessonProgressModel.find({ student: studentId })
        .populate('lesson', 'title durationLabel durationSeconds')
        .populate('course', 'title slug')
        .sort({ lastWatchedAt: -1 })
        .limit(5)
        .lean(),
      AssignmentModel.find({ course: { $in: courseIds }, isPublished: true })
        .populate('course', 'title slug')
        .sort({ dueDate: 1 })
        .lean(),
      SubmissionModel.find({ student: studentId }).select('assignment status score').lean(),
      NotificationModel.find({ recipient: studentId })
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      AnnouncementModel.find({
        isPublished: true,
        $or: [
          { audience: 'all' },
          { audience: 'course', course: { $in: courseIds } }
        ]
      })
        .sort({ isPinned: -1, publishedAt: -1 })
        .limit(5)
        .lean(),
      CertificateModel.countDocuments({ student: studentId, status: 'issued' })
    ]);

    const submittedAssignmentIds = new Set(submissions.map((s) => String(s.assignment)));
    const pendingAssignments = assignments.filter(
      (a) => !submittedAssignmentIds.has(String(a._id))
    );

    const totalLearningSeconds = enrollments.reduce(
      (sum, e) => sum + (e.totalLearningSeconds || 0),
      0
    );
    const averageCompletion =
      enrollments.length > 0
        ? Math.round(
            enrollments.reduce((sum, e) => sum + (e.progressPercent || 0), 0) /
              enrollments.length
          )
        : 0;

    res.json({
      success: true,
      stats: {
        enrolledCoursesCount: enrollments.length,
        averageCompletion,
        totalLearningHours: Number((totalLearningSeconds / 3600).toFixed(1)),
        pendingAssignmentsCount: pendingAssignments.length,
        certificatesCount,
        unreadNotificationsCount: notifications.filter((n) => !n.isRead).length
      },
      enrollments,
      continueLearning: enrollments.find((e) => e.progressPercent < 100) || enrollments[0] || null,
      upcomingClasses,
      recentRecordings: recentProgress,
      pendingAssignments: pendingAssignments.slice(0, 5),
      notifications,
      announcements
    });
  }),

  // Admin: List students with filters (search, status, courseId, batchId, paymentStatus)
  listStudents: asyncHandler(async (req: Request, res: Response) => {
    const pagination = getPagination(req, 20, 100);
    const { search, status, courseId, batchId, paymentStatus } = req.query;

    const filter: Record<string, unknown> = { role: 'Student' };
    if (status && String(status) !== 'all') {
      filter.status = String(status);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$or = [
        { fullName: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { phone: { $regex: q, $options: 'i' } },
        { studentCode: { $regex: q, $options: 'i' } }
      ];
    }

    // Pre-filter student IDs if courseId, batchId, or paymentStatus filter is active
    let constrainedIds: string[] | null = null;
    if ((courseId && String(courseId) !== 'all') || (batchId && String(batchId) !== 'all')) {
      const enrFilter: Record<string, unknown> = { status: { $ne: 'cancelled' } };
      if (courseId && String(courseId) !== 'all') enrFilter.course = String(courseId);
      if (batchId && String(batchId) !== 'all') enrFilter.batchId = String(batchId);
      const matchingEnr = await EnrollmentModel.find(enrFilter).select('student').lean();
      constrainedIds = Array.from(new Set(matchingEnr.map((e) => String(e.student))));
    }

    if (paymentStatus && String(paymentStatus) !== 'all') {
      const payFilter: Record<string, unknown> =
        String(paymentStatus) === 'paid'
          ? { status: { $in: ['paid', 'captured'] } }
          : { status: String(paymentStatus) };
      const matchingPay = await PaymentModel.find(payFilter).select('student').lean();
      const payStudentIds = new Set(matchingPay.map((p) => String(p.student)).filter(Boolean));
      constrainedIds =
        constrainedIds === null
          ? Array.from(payStudentIds)
          : constrainedIds.filter((id) => payStudentIds.has(id));
    }

    if (constrainedIds !== null) {
      filter._id = { $in: constrainedIds };
    }

    const [students, total] = await Promise.all([
      UserModel.find(filter)
        .select('-passwordHash -mfaSecret')
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      UserModel.countDocuments(filter)
    ]);

    const studentIds = students.map((s) => s._id);
    const [enrollments, payments] = await Promise.all([
      EnrollmentModel.find({ student: { $in: studentIds }, status: { $ne: 'cancelled' } })
        .populate('course', 'title slug')
        .populate('payment', 'amount status receiptCode')
        .lean(),
      PaymentModel.find({ student: { $in: studentIds } }).lean()
    ]);

    const enrByStudent = new Map<string, any[]>();
    for (const enr of enrollments) {
      const k = String(enr.student);
      enrByStudent.set(k, [...(enrByStudent.get(k) || []), enr]);
    }

    const paidByStudent = new Map<string, { totalPaid: number; latestStatus: string }>();
    for (const pay of payments) {
      if (!pay.student) continue;
      const k = String(pay.student);
      const prev = paidByStudent.get(k) || { totalPaid: 0, latestStatus: 'none' };
      const isPaid = pay.status === 'paid' || pay.status === 'captured';
      paidByStudent.set(k, {
        totalPaid: prev.totalPaid + (isPaid ? pay.baseAmountInr || pay.amount || 0 : 0),
        latestStatus: prev.latestStatus === 'paid' ? 'paid' : isPaid ? 'paid' : pay.status
      });
    }

    const enriched = students.map((s) => {
      const sEnr = enrByStudent.get(String(s._id)) || [];
      const avgProgress =
        sEnr.length > 0
          ? Math.round(sEnr.reduce((sum, e) => sum + (e.progressPercent || 0), 0) / sEnr.length)
          : 0;
      const payStats = paidByStudent.get(String(s._id)) || { totalPaid: 0, latestStatus: 'none' };
      return {
        ...s,
        enrollmentsCount: sEnr.length,
        avgProgress,
        totalPaid: payStats.totalPaid,
        paymentStatus: payStats.latestStatus,
        coursesPurchased: sEnr.map((e) => ({
          enrollmentId: String(e._id),
          courseId: String(e.course?._id || ''),
          title: e.course?.title || 'Course',
          slug: e.course?.slug || '',
          batchId: e.batchId,
          batchLabel: e.batchLabel,
          batchDate: e.batchDate,
          progressPercent: e.progressPercent || 0,
          status: e.status
        }))
      };
    });

    res.json({
      success: true,
      ...buildPaginatedResponse(enriched, total, pagination)
    });
  }),

  // Admin: Full student 360-degree profile & activity detail
  getStudentDetail: asyncHandler(async (req: Request, res: Response) => {
    const studentId = String(req.params.id);
    const student = await UserModel.findOne({ _id: studentId, role: 'Student' })
      .select('-passwordHash -mfaSecret')
      .lean();
    if (!student) throw new ApiError(404, 'Student not found.');

    const [
      enrollments,
      lessonProgress,
      submissions,
      quizAttempts,
      certificates,
      attendance,
      payments,
      supportTickets
    ] = await Promise.all([
      EnrollmentModel.find({ student: studentId })
        .populate('course', 'title slug price categoryName')
        .populate('payment', 'receiptCode amount status paymentMode paidAt createdAt')
        .sort({ enrolledAt: -1 })
        .lean(),
      LessonProgressModel.find({ student: studentId })
        .populate('course', 'title')
        .populate('lesson', 'title durationLabel')
        .sort({ lastWatchedAt: -1 })
        .limit(40)
        .lean(),
      SubmissionModel.find({ student: studentId })
        .populate('assignment', 'title maxScore dueDate')
        .populate('course', 'title')
        .sort({ submittedAt: -1 })
        .lean(),
      QuizAttemptModel.find({ student: studentId })
        .populate('quiz', 'title passingPercentage')
        .populate('course', 'title')
        .sort({ submittedAt: -1 })
        .lean(),
      CertificateModel.find({ student: studentId }).sort({ issuedAt: -1 }).lean(),
      AttendanceModel.find({ student: studentId })
        .populate('liveSession', 'title scheduledAt timingLabel')
        .populate('course', 'title')
        .sort({ createdAt: -1 })
        .lean(),
      PaymentModel.find({ student: studentId })
        .populate('course', 'title')
        .sort({ createdAt: -1 })
        .lean(),
      SupportTicketModel.find({ user: studentId }).sort({ createdAt: -1 }).lean()
    ]);

    const totalPaid = payments
      .filter((p) => p.status === 'paid' || p.status === 'captured')
      .reduce((sum, p) => sum + (p.baseAmountInr || p.amount || 0), 0);

    const overallProgress =
      enrollments.length > 0
        ? Math.round(
            enrollments.reduce((sum, e) => sum + (e.progressPercent || 0), 0) / enrollments.length
          )
        : 0;

    res.json({
      success: true,
      student,
      summary: {
        coursesCount: enrollments.filter((e) => e.status !== 'cancelled').length,
        overallProgress,
        totalPaid,
        certificatesCount: certificates.filter((c) => c.status === 'issued').length
      },
      enrollments,
      lessonProgress,
      submissions,
      quizAttempts,
      certificates,
      attendance,
      payments,
      supportTickets
    });
  }),

  // Admin: Direct message notification to single student
  notifyStudent: asyncHandler(async (req: Request, res: Response) => {
    const student = await UserModel.findOne({ _id: req.params.id, role: 'Student' }).lean();
    if (!student) throw new ApiError(404, 'Student not found.');
    const { title, message, actionUrl } = req.body;
    if (!title?.trim() || !message?.trim()) {
      throw new ApiError(400, 'Title and message are required.');
    }

    const notification = await NotificationModel.create({
      recipient: student._id,
      title: title.trim(),
      message: message.trim(),
      type: 'system',
      actionUrl: actionUrl || '/learn'
    });

    res.status(201).json({ success: true, notification });
  }),

  // Admin: Update student fields
  updateStudent: asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const allowedFields: Record<string, unknown> = {};
    const fields = ['fullName', 'phone', 'headline', 'bio', 'status', 'emailVerified', 'suspendedReason'];
    for (const key of fields) {
      if (req.body[key] !== undefined) {
        allowedFields[key] = req.body[key];
      }
    }

    const updated = await UserModel.findOneAndUpdate(
      { _id: id, role: 'Student' },
      { $set: allowedFields },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) throw new ApiError(404, 'Student not found.');

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'STUDENT_UPDATE',
      resourceType: 'User',
      resourceId: String(updated._id),
      details: { updatedFields: Object.keys(allowedFields) }
    });

    res.json({ success: true, student: updated });
  }),

  // Admin: Suspend / Reactivate student
  toggleSuspendStudent: asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const { suspend, reason } = req.body;

    const student = await UserModel.findOne({ _id: id, role: 'Student' });
    if (!student) throw new ApiError(404, 'Student not found.');

    student.status = suspend ? 'suspended' : 'active';
    student.suspendedReason = suspend ? reason || 'Suspended by administrator' : undefined;
    await student.save();

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: suspend ? 'STUDENT_SUSPEND' : 'STUDENT_REACTIVATE',
      resourceType: 'User',
      resourceId: String(student._id),
      details: { reason }
    });

    res.json({
      success: true,
      student,
      message: suspend ? 'Student account suspended.' : 'Student account reactivated.'
    });
  })
};
