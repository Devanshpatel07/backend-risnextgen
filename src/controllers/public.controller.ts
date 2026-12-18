import { Request, Response } from 'express';
import { CategoryModel } from '../models/Category.model.js';
import { SettingModel } from '../models/Setting.model.js';
import { CourseModel } from '../models/Course.model.js';
import { BatchModel } from '../models/Batch.model.js';
import { SupportTicketModel } from '../models/SupportTicket.model.js';
import { CareerApplicationModel } from '../models/CareerApplication.model.js';
import { EmailService } from '../services/email.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  assertDeliverableEmail,
  normalizeInternationalPhone
} from '../utils/emailValidation.js';

export const PublicController = {
  getHomeOverview: asyncHandler(async (_req: Request, res: Response) => {
    let settings = await SettingModel.findOne({ key: 'platform_settings' }).lean();
    if (!settings) {
      await SettingModel.create({ key: 'platform_settings' });
      settings = await SettingModel.findOne({ key: 'platform_settings' }).lean();
    }

    const [categories, featuredCourses] = await Promise.all([
      CategoryModel.find({ isActive: true }).sort({ displayOrder: 1 }).lean(),
      CourseModel.find({ isPublished: true, isFeatured: true })
        .sort({ sequenceOrder: 1 })
        .limit(6)
        .lean()
    ]);

    const courseIds = featuredCourses.map((c) => c._id);
    const batches = await BatchModel.find({ course: { $in: courseIds }, isOpen: true })
      .sort({ createdAt: 1 })
      .lean();
    const batchMap = new Map<string, any[]>();
    for (const b of batches) {
      const key = String(b.course);
      batchMap.set(key, [...(batchMap.get(key) || []), b]);
    }

    const hydratedCourses = featuredCourses.map((c) => {
      const courseBatches = batchMap.get(String(c._id));
      return courseBatches && courseBatches.length > 0 ? { ...c, batches: courseBatches } : c;
    });

    const mentors = (settings?.publicMentors || []).map((m, idx) => ({
      _id: `mentor-${idx + 1}`,
      isActive: true,
      ...m
    }));

    res.json({
      success: true,
      settings,
      categories,
      featuredCourses: hydratedCourses,
      mentors
    });
  }),

  listCategories: asyncHandler(async (_req: Request, res: Response) => {
    const items = await CategoryModel.find({ isActive: true }).sort({ displayOrder: 1 }).lean();
    res.json({ success: true, items });
  }),

  listMentors: asyncHandler(async (_req: Request, res: Response) => {
    const settings = await SettingModel.findOne({ key: 'platform_settings' }).lean();
    const items = (settings?.publicMentors || []).map((m, idx) => ({
      _id: `mentor-${idx + 1}`,
      isActive: true,
      ...m
    }));
    res.json({ success: true, items });
  }),

  validateEmail: asyncHandler(async (req: Request, res: Response) => {
    const result = await assertDeliverableEmail(String(req.body?.email || ''));
    res.json({
      success: true,
      valid: true,
      email: result.normalizedEmail,
      domain: result.domain,
      isGoogleMail: result.isGoogleMail,
      mxVerified: result.mxVerified
    });
  }),

  submitContactInquiry: asyncHandler(async (req: Request, res: Response) => {
    const { fullName, email, phone, courseId, inquiryType, experience, preferredChannel, message } =
      req.body;

    const emailCheck = await assertDeliverableEmail(email);
    const normalizedPhone = normalizeInternationalPhone(phone) || phone;

    const ticket = await SupportTicketModel.create({
      ticketCode: `INQ-${Date.now().toString().slice(-6)}`,
      requesterName: fullName,
      requesterEmail: emailCheck.normalizedEmail,
      requesterPhone: normalizedPhone,
      subject: `${inquiryType} Callback Inquiry`,
      category: 'admission_callback',
      course: courseId || undefined,
      priority: 'high',
      status: 'open',
      messages: [
        {
          senderRole: 'Guest',
          senderName: fullName,
          body: `Channel: ${preferredChannel} | Status: ${experience || 'N/A'}\n${message || 'Callback requested.'}`
        }
      ]
    });

    await EmailService.sendContactNotification({
      fullName,
      email,
      phone,
      inquiryType,
      message
    });

    res.status(201).json({
      success: true,
      ticketCode: ticket.ticketCode,
      message: 'Inquiry received and logged in our admissions desk.'
    });
  }),

  submitCareerApplication: asyncHandler(async (req: Request, res: Response) => {
    const emailCheck = await assertDeliverableEmail(req.body.email);
    const normalizedPhone = normalizeInternationalPhone(req.body.phone) || req.body.phone;
    const count = await CareerApplicationModel.countDocuments();
    const applicationCode = `APP-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;

    const application = await CareerApplicationModel.create({
      applicationCode,
      ...req.body,
      email: emailCheck.normalizedEmail,
      phone: normalizedPhone,
      status: 'Under Review'
    });

    await EmailService.sendCareerApplicationNotification({
      applicationCode: application.applicationCode,
      fullName: application.fullName,
      email: application.email,
      phone: application.phone,
      opportunity: application.opportunity,
      expertise: application.expertise,
      experience: application.experience,
      resumeName: application.resumeName,
      introduction: application.introduction
    });

    res.status(201).json({
      success: true,
      applicationId: application.applicationCode,
      application
    });
  }),

  listCareerApplications: asyncHandler(async (_req: Request, res: Response) => {
    const items = await CareerApplicationModel.find()
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    res.json({ success: true, items });
  })
};
