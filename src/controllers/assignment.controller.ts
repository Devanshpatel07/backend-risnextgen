import { Request, Response } from 'express';
import { AssignmentModel } from '../models/Assignment.model.js';
import { SubmissionModel } from '../models/Submission.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { NotificationModel } from '../models/Notification.model.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const AssignmentController = {
  // List assignments (Student sees enrolled courses, Admin sees all)
  listAssignments: asyncHandler(async (req: Request, res: Response) => {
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
      filter.isPublished = true;
    } else if (req.query.courseId) {
      filter.course = req.query.courseId;
    }

    const assignments = await AssignmentModel.find(filter)
      .populate('course', 'title slug')
      .populate('module', 'title')
      .sort({ dueDate: 1 })
      .lean();

    if (!isAdmin) {
      const submissions = await SubmissionModel.find({ student: req.user!.id }).lean();
      const subMap = new Map(submissions.map((s) => [String(s.assignment), s]));
      const items = assignments.map((a) => ({
        ...a,
        mySubmission: subMap.get(String(a._id)) || null
      }));
      return res.json({ success: true, items });
    }

    const subCounts = await SubmissionModel.aggregate([
      { $group: { _id: '$assignment', count: { $sum: 1 } } }
    ]);
    const countMap = new Map(subCounts.map((c) => [String(c._id), c.count]));
    const items = assignments.map((a) => ({
      ...a,
      submissionsCount: countMap.get(String(a._id)) || 0
    }));

    return res.json({ success: true, items });
  }),

  createAssignment: asyncHandler(async (req: Request, res: Response) => {
    const assignment = await AssignmentModel.create({
      ...req.body,
      dueDate: new Date(req.body.dueDate),
      createdBy: req.user!.id
    });

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ASSIGNMENT_CREATE',
      resourceType: 'Assignment',
      resourceId: String(assignment._id)
    });

    res.status(201).json({ success: true, assignment });
  }),

  updateAssignment: asyncHandler(async (req: Request, res: Response) => {
    const update = { ...req.body };
    if (update.dueDate) update.dueDate = new Date(update.dueDate);
    const assignment = await AssignmentModel.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true }
    );
    if (!assignment) throw new ApiError(404, 'Assignment not found.');
    res.json({ success: true, assignment });
  }),

  deleteAssignment: asyncHandler(async (req: Request, res: Response) => {
    const removed = await AssignmentModel.findByIdAndDelete(req.params.id).lean();
    if (!removed) throw new ApiError(404, 'Assignment not found.');
    await SubmissionModel.deleteMany({ assignment: req.params.id });
    res.json({ success: true, message: 'Assignment deleted.' });
  }),

  // Student submits assignment
  submitAssignment: asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const assignment = await AssignmentModel.findById(id).lean();
    if (!assignment) throw new ApiError(404, 'Assignment not found.');

    const enrollment = await EnrollmentModel.findOne({
      student: req.user!.id,
      course: assignment.course,
      status: { $in: ['active', 'completed'] }
    }).lean();
    if (!enrollment && req.user!.role === 'Student') {
      throw new ApiError(403, 'You must be enrolled in this course to submit assignments.');
    }

    const submission = await SubmissionModel.findOneAndUpdate(
      { assignment: assignment._id, student: req.user!.id },
      {
        $set: {
          course: assignment.course,
          submissionText: req.body.submissionText,
          repoOrLinkUrl: req.body.repoOrLinkUrl,
          attachmentName: req.body.attachmentName,
          attachmentUrl: req.body.attachmentUrl,
          status: 'submitted',
          submittedAt: new Date()
        }
      },
      { upsert: true, new: true }
    );

    res.status(201).json({ success: true, submission });
  }),

  // Admin lists all submissions for grading
  listSubmissions: asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.assignmentId) filter.assignment = req.query.assignmentId;
    if (req.query.courseId) filter.course = req.query.courseId;
    if (req.query.status && String(req.query.status) !== 'all') filter.status = req.query.status;

    const items = await SubmissionModel.find(filter)
      .populate('assignment', 'title maxScore dueDate')
      .populate('course', 'title')
      .populate('student', 'fullName email studentCode')
      .sort({ submittedAt: -1 })
      .lean();

    res.json({ success: true, items });
  }),

  // Admin reviews & grades a submission
  reviewSubmission: asyncHandler(async (req: Request, res: Response) => {
    const { submissionId } = req.params;
    const { score, feedback, status } = req.body;

    const submission = await SubmissionModel.findById(submissionId).populate(
      'assignment',
      'title maxScore'
    );
    if (!submission) throw new ApiError(404, 'Submission not found.');

    submission.score = score;
    submission.feedback = feedback;
    submission.status = status || 'graded';
    submission.gradedBy = req.user!.id as any;
    submission.gradedAt = new Date();
    await submission.save();

    await NotificationModel.create({
      recipient: submission.student,
      title: `Assignment Graded: ${(submission.assignment as any)?.title || 'Project'}`,
      message: `Score: ${score}/${(submission.assignment as any)?.maxScore || 100}. Feedback: ${feedback}`,
      type: 'assignment',
      actionUrl: '/learn/assignments'
    });

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'SUBMISSION_REVIEW',
      resourceType: 'Submission',
      resourceId: String(submission._id),
      details: { score, status }
    });

    res.json({ success: true, submission });
  })
};
