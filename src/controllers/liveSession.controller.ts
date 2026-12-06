import { Request, Response } from 'express';
import { LiveSessionModel } from '../models/LiveSession.model.js';
import { AttendanceModel } from '../models/Attendance.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { NotificationModel } from '../models/Notification.model.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const LiveSessionController = {
  listLiveSessions: asyncHandler(async (req: Request, res: Response) => {
    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    const filter: Record<string, unknown> = {};

    if (!isAdmin) {
      const enrollments = await EnrollmentModel.find({
        student: req.user!.id,
        status: { $in: ['active', 'completed'] }
      })
        .select('course')
        .lean();
      filter.course = { $in: enrollments.map((e) => e.course) };
    } else if (req.query.courseId) {
      filter.course = req.query.courseId;
    }

    const sessions = await LiveSessionModel.find(filter)
      .populate('course', 'title slug')
      .sort({ scheduledAt: 1 })
      .lean();

    if (!isAdmin) {
      const att = await AttendanceModel.find({ student: req.user!.id }).lean();
      const attMap = new Map(att.map((a) => [String(a.liveSession), a]));
      return res.json({
        success: true,
        items: sessions.map((s) => ({ ...s, myAttendance: attMap.get(String(s._id)) || null }))
      });
    }

    return res.json({ success: true, items: sessions });
  }),

  createLiveSession: asyncHandler(async (req: Request, res: Response) => {
    const session = await LiveSessionModel.create({
      ...req.body,
      mentorName: req.body.mentorName || req.body.instructorName || 'RIS NextGen Lead Mentor',
      scheduledAt: new Date(req.body.scheduledAt),
      createdBy: req.user!.id
    });

    const enrollments = await EnrollmentModel.find({
      course: session.course,
      status: 'active'
    })
      .select('student')
      .lean();

    if (enrollments.length > 0) {
      await NotificationModel.insertMany(
        enrollments.map((e) => ({
          recipient: e.student,
          title: `Live Class Scheduled: ${session.title}`,
          message: `Join online on ${new Date(session.scheduledAt).toLocaleString('en-IN')} (${session.timingLabel}).`,
          type: 'live_class',
          actionUrl: '/learn/live-classes'
        }))
      );
    }

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'LIVE_SESSION_CREATE',
      resourceType: 'LiveSession',
      resourceId: String(session._id)
    });

    res.status(201).json({ success: true, liveSession: session });
  }),

  updateLiveSession: asyncHandler(async (req: Request, res: Response) => {
    const update = { ...req.body };
    if (update.scheduledAt) update.scheduledAt = new Date(update.scheduledAt);
    const liveSession = await LiveSessionModel.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true }
    );
    if (!liveSession) throw new ApiError(404, 'Live session not found.');
    res.json({ success: true, liveSession });
  }),

  deleteLiveSession: asyncHandler(async (req: Request, res: Response) => {
    const removed = await LiveSessionModel.findByIdAndDelete(req.params.id).lean();
    if (!removed) throw new ApiError(404, 'Live session not found.');
    await AttendanceModel.deleteMany({ liveSession: req.params.id });
    res.json({ success: true, message: 'Live session deleted.' });
  }),

  // Admin attendance roster for a live session
  getSessionAttendance: asyncHandler(async (req: Request, res: Response) => {
    const { sessionId } = req.params;
    const session = await LiveSessionModel.findById(sessionId).populate('course', 'title').lean();
    if (!session) throw new ApiError(404, 'Live session not found.');

    const [enrollments, existingAttendance] = await Promise.all([
      EnrollmentModel.find({ course: (session.course as any)._id || session.course, status: 'active' })
        .populate('student', 'fullName email studentCode')
        .lean(),
      AttendanceModel.find({ liveSession: sessionId }).lean()
    ]);

    const attMap = new Map(existingAttendance.map((a) => [String(a.student), a]));
    const roster = enrollments.map((e) => {
      const stu = e.student as any;
      const attRecord = attMap.get(String(stu?._id));
      return {
        student: stu,
        batchLabel: e.batchLabel,
        status: attRecord?.status || 'absent',
        remarks: attRecord?.remarks || ''
      };
    });

    res.json({ success: true, session, roster });
  }),

  markAttendance: asyncHandler(async (req: Request, res: Response) => {
    const { liveSessionId, records } = req.body;
    const session = await LiveSessionModel.findById(liveSessionId).lean();
    if (!session) throw new ApiError(404, 'Live session not found.');

    await Promise.all(
      records.map((rec: any) =>
        AttendanceModel.findOneAndUpdate(
          { liveSession: session._id, student: rec.studentId },
          {
            $set: {
              course: session.course,
              status: rec.status,
              remarks: rec.remarks,
              joinedAt: rec.status === 'present' || rec.status === 'late' ? new Date() : undefined,
              markedBy: req.user!.id
            }
          },
          { upsert: true, new: true }
        )
      )
    );

    res.json({ success: true, message: 'Attendance records saved.' });
  }),

  listAllAttendance: asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.courseId) filter.course = req.query.courseId;
    if (req.query.liveSessionId) filter.liveSession = req.query.liveSessionId;

    const items = await AttendanceModel.find(filter)
      .populate('student', 'fullName email studentCode')
      .populate('course', 'title')
      .populate('liveSession', 'title scheduledAt timingLabel')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({ success: true, items });
  })
};
