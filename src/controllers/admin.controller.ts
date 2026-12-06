import { Request, Response } from 'express';
import { AnalyticsService } from '../services/analytics.service.js';
import { CategoryModel } from '../models/Category.model.js';
import { SettingModel } from '../models/Setting.model.js';
import { AuditLogModel } from '../models/AuditLog.model.js';
import { CareerApplicationModel } from '../models/CareerApplication.model.js';
import { CourseModel } from '../models/Course.model.js';
import { UserModel } from '../models/User.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { PaymentModel } from '../models/Payment.model.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildPaginatedResponse, getPagination } from '../utils/pagination.js';

function slugify(val: string) {
  return val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export const AdminController = {
  getDashboardAnalytics: asyncHandler(async (_req: Request, res: Response) => {
    const metrics = await AnalyticsService.getAdminDashboardMetrics();
    res.json({ success: true, ...metrics });
  }),

  getReports: asyncHandler(async (_req: Request, res: Response) => {
    const [courseReport, batchReport, statusBreakdown] = await Promise.all([
      EnrollmentModel.aggregate([
        {
          $group: {
            _id: '$course',
            totalStudents: { $sum: 1 },
            completedStudents: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] }
            },
            avgProgress: { $avg: '$progressPercent' },
            totalHours: { $sum: { $divide: ['$totalLearningSeconds', 3600] } }
          }
        },
        {
          $lookup: {
            from: 'courses',
            localField: '_id',
            foreignField: '_id',
            as: 'course'
          }
        },
        { $unwind: '$course' },
        {
          $project: {
            courseTitle: '$course.title',
            categoryName: '$course.categoryName',
            totalStudents: 1,
            completedStudents: 1,
            avgProgress: { $round: ['$avgProgress', 1] },
            totalHours: { $round: ['$totalHours', 1] }
          }
        },
        { $sort: { totalStudents: -1 } }
      ]),
      EnrollmentModel.aggregate([
        {
          $group: {
            _id: { batchId: '$batchId', batchLabel: '$batchLabel', batchDate: '$batchDate' },
            enrollments: { $sum: 1 },
            avgProgress: { $avg: '$progressPercent' }
          }
        },
        { $sort: { '_id.batchId': 1 } }
      ]),
      PaymentModel.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amount: { $sum: '$amount' }
          }
        }
      ])
    ]);

    res.json({
      success: true,
      courseReport,
      batchReport,
      paymentBreakdown: statusBreakdown
    });
  }),

  // Inline Categories helper for Course form dropdown ("+ Create New")
  listCategories: asyncHandler(async (_req: Request, res: Response) => {
    const items = await CategoryModel.find().sort({ displayOrder: 1, name: 1 }).lean();
    res.json({ success: true, items });
  }),

  createCategory: asyncHandler(async (req: Request, res: Response) => {
    const name = String(req.body.name || '').trim();
    if (name.length < 2) throw new ApiError(400, 'Category name must be at least 2 characters.');
    const slug = req.body.slug ? slugify(req.body.slug) : slugify(name);
    const existing = await CategoryModel.findOne({ slug }).lean();
    if (existing) {
      return res.json({ success: true, category: existing });
    }
    const category = await CategoryModel.create({ ...req.body, name, slug });
    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CATEGORY_CREATE',
      resourceType: 'Category',
      resourceId: String(category._id)
    });
    res.status(201).json({ success: true, category });
  }),

  // Website Settings (includes editable publicMentors list)
  getSettings: asyncHandler(async (_req: Request, res: Response) => {
    let settings = await SettingModel.findOne({ key: 'platform_settings' }).lean();
    if (!settings) {
      await SettingModel.create({ key: 'platform_settings' });
      settings = await SettingModel.findOne({ key: 'platform_settings' }).lean();
    }
    res.json({ success: true, settings });
  }),

  updateSettings: asyncHandler(async (req: Request, res: Response) => {
    const settings = await SettingModel.findOneAndUpdate(
      { key: 'platform_settings' },
      { $set: req.body },
      { upsert: true, new: true }
    );
    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'SETTINGS_UPDATE',
      resourceType: 'Setting',
      resourceId: String(settings._id)
    });
    res.json({ success: true, settings });
  }),

  // Audit Logs
  listAuditLogs: asyncHandler(async (req: Request, res: Response) => {
    const pagination = getPagination(req, 25, 100);
    const filter: Record<string, unknown> = {};
    if (req.query.resourceType && String(req.query.resourceType) !== 'all') {
      filter.resourceType = req.query.resourceType;
    }

    const [items, total] = await Promise.all([
      AuditLogModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      AuditLogModel.countDocuments(filter)
    ]);

    res.json({ success: true, ...buildPaginatedResponse(items, total, pagination) });
  }),

  // Career Applications status updates (can be viewed from Reports/Tickets/Settings if needed)
  updateCareerApplicationStatus: asyncHandler(async (req: Request, res: Response) => {
    const app = await CareerApplicationModel.findByIdAndUpdate(
      req.params.id,
      { $set: { status: req.body.status } },
      { new: true }
    );
    if (!app) throw new ApiError(404, 'Career application not found.');
    res.json({ success: true, application: app });
  }),

  // Admin accounts listing
  listAdmins: asyncHandler(async (_req: Request, res: Response) => {
    const admins = await UserModel.find({ role: { $in: ['Admin', 'SuperAdmin'] } })
      .select('-passwordHash -mfaSecret')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, items: admins });
  })
};
