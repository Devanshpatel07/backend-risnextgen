import { Request, Response } from 'express';
import { CourseModel } from '../models/Course.model.js';
import { CategoryModel } from '../models/Category.model.js';
import { BatchModel } from '../models/Batch.model.js';
import { ModuleModel } from '../models/Module.model.js';
import { LessonModel } from '../models/Lesson.model.js';
import { MediaAssetModel } from '../models/MediaAsset.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { AssignmentModel } from '../models/Assignment.model.js';
import { QuizModel } from '../models/Quiz.model.js';
import { LiveSessionModel } from '../models/LiveSession.model.js';
import { AnnouncementModel } from '../models/Announcement.model.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildPaginatedResponse, getPagination } from '../utils/pagination.js';

function toSlug(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const DEFAULT_BATCHES = [
  { batchId: 'batch-1', label: 'Batch 1', startDate: '21 November 2026', timing: '6:00 PM IST (Online Live)', seatsLimit: 40, isOpen: true },
  { batchId: 'batch-2', label: 'Batch 2', startDate: '15 December 2026', timing: '6:00 PM IST (Online Live)', seatsLimit: 40, isOpen: true },
  { batchId: 'batch-3', label: 'Batch 3', startDate: '15 January 2027', timing: '6:00 PM IST (Online Live)', seatsLimit: 40, isOpen: true }
];

export const CourseController = {
  listCourses: asyncHandler(async (req: Request, res: Response) => {
    const pagination = getPagination(req, 20, 100);
    const { category, search, featured, level, includeUnpublished } = req.query;

    const filter: Record<string, unknown> = {};
    const isAdmin = req.user && (req.user.role === 'Admin' || req.user.role === 'SuperAdmin');
    if (!(includeUnpublished === 'true' && isAdmin)) {
      filter.isPublished = true;
    }

    if (category && String(category).toLowerCase() !== 'all') {
      filter.categoryName = new RegExp(`^${String(category)}$`, 'i');
    }
    if (featured === 'true') {
      filter.isFeatured = true;
    }
    if (level && String(level).toLowerCase() !== 'all') {
      filter.difficultyLevel = String(level);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$or = [
        { title: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
        { categoryName: { $regex: q, $options: 'i' } },
        { mentorName: { $regex: q, $options: 'i' } },
        { skills: { $regex: q, $options: 'i' } }
      ];
    }

    const sortOption: Record<string, 1 | -1> =
      req.query.sort === 'featured'
        ? { isFeatured: -1, sequenceOrder: 1 }
        : req.query.sort === 'price_asc'
          ? { price: 1 }
          : req.query.sort === 'price_desc'
            ? { price: -1 }
            : { sequenceOrder: 1, createdAt: 1 };

    const [items, total] = await Promise.all([
      CourseModel.find(filter)
        .sort(sortOption)
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      CourseModel.countDocuments(filter)
    ]);

    const courseIds = items.map((c) => c._id);
    const batches = await BatchModel.find({ course: { $in: courseIds }, isOpen: true })
      .sort({ createdAt: 1 })
      .lean();
    const batchMap = new Map<string, any[]>();
    for (const b of batches) {
      const k = String(b.course);
      batchMap.set(k, [...(batchMap.get(k) || []), b]);
    }
    const hydrated = items.map((c) => {
      const list = batchMap.get(String(c._id));
      return list && list.length > 0 ? { ...c, batches: list } : c;
    });

    res.json({
      success: true,
      ...buildPaginatedResponse(hydrated, total, pagination)
    });
  }),

  getCourseBySlugOrId: asyncHandler(async (req: Request, res: Response) => {
    const idOrSlug = String(req.params.idOrSlug);
    const isObjectId = /^[a-f\d]{24}$/i.test(idOrSlug);
    const course = await CourseModel.findOne(
      isObjectId ? { _id: idOrSlug } : { slug: idOrSlug.toLowerCase() }
    )
      .populate('category', 'name slug')
      .lean();

    if (!course) {
      throw new ApiError(404, 'Course not found.');
    }

    const isAdmin = req.user && (req.user.role === 'Admin' || req.user.role === 'SuperAdmin');
    if (!course.isPublished && !isAdmin) {
      throw new ApiError(404, 'Course not found.');
    }

    const [modules, lessons, batches] = await Promise.all([
      ModuleModel.find({ course: course._id, isPublished: true }).sort({ order: 1 }).lean(),
      LessonModel.find({ course: course._id, isPublished: true })
        .select('title description module order durationSeconds durationLabel lessonType isFreePreview speakerName')
        .sort({ order: 1 })
        .lean(),
      BatchModel.find({ course: course._id, isOpen: true }).sort({ createdAt: 1 }).lean()
    ]);

    const modulesWithLessons = modules.map((mod) => ({
      ...mod,
      lessons: lessons.filter((l) => String(l.module) === String(mod._id))
    }));

    const courseWithBatches = batches.length > 0 ? { ...course, batches } : course;

    res.json({
      success: true,
      course: courseWithBatches,
      curriculum: modulesWithLessons
    });
  }),

  createCourse: asyncHandler(async (req: Request, res: Response) => {
    const body = req.body;
    const categoryDoc = await CategoryModel.findById(body.category).lean();
    if (!categoryDoc) {
      throw new ApiError(400, 'Selected category does not exist.');
    }

    const slug = body.slug ? toSlug(body.slug) : toSlug(body.title);
    const existingSlug = await CourseModel.findOne({ slug }).lean();
    const finalSlug = existingSlug ? `${slug}-${Date.now().toString().slice(-4)}` : slug;

    const seedBatches = body.batches && body.batches.length > 0 ? body.batches : DEFAULT_BATCHES;
    const course = await CourseModel.create({
      ...body,
      slug: finalSlug,
      categoryName: categoryDoc.name,
      batches: seedBatches
    });

    await BatchModel.insertMany(
      seedBatches.map((b: any) => ({
        course: course._id,
        batchId: b.batchId,
        label: b.label,
        startDate: b.startDate,
        endDate: b.endDate,
        timing: b.timing || '6:00 PM IST (Online Live)',
        mode: b.mode || 'Online',
        seatsLimit: b.seatsLimit || 40,
        isOpen: b.isOpen !== false
      }))
    );

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'COURSE_CREATE',
      resourceType: 'Course',
      resourceId: String(course._id),
      details: { title: course.title }
    });

    res.status(201).json({ success: true, course });
  }),

  updateCourse: asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const updatePayload: Record<string, unknown> = { ...req.body };

    if (req.body.category) {
      const categoryDoc = await CategoryModel.findById(req.body.category).lean();
      if (!categoryDoc) throw new ApiError(400, 'Selected category not found.');
      updatePayload.categoryName = categoryDoc.name;
    }

    const course = await CourseModel.findByIdAndUpdate(
      id,
      { $set: updatePayload },
      { new: true, runValidators: true }
    ).lean();

    if (!course) throw new ApiError(404, 'Course not found.');

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'COURSE_UPDATE',
      resourceType: 'Course',
      resourceId: String(course._id),
      details: { updatedFields: Object.keys(updatePayload) }
    });

    res.json({ success: true, course });
  }),

  uploadCourseImage: asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new ApiError(400, 'Please select an image file (.jpg, .png, .webp, .gif) to upload.');
    }

    const asset = await MediaAssetModel.create({
      filename: req.file.originalname || 'course-thumbnail',
      mimeType: req.file.mimetype,
      size: req.file.size,
      data: req.file.buffer,
      uploadedBy: req.user!.id
    });

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'COURSE_IMAGE_UPLOAD',
      resourceType: 'MediaAsset',
      resourceId: String(asset._id),
      details: { filename: asset.filename, mimeType: asset.mimeType, size: asset.size }
    });

    res.status(201).json({
      success: true,
      mediaId: String(asset._id),
      imageUrl: `/api/courses/media/${asset._id}`,
      filename: asset.filename,
      mimeType: asset.mimeType,
      size: asset.size
    });
  }),

  serveMediaAsset: asyncHandler(async (req: Request, res: Response) => {
    const mediaId = String(req.params.id || '');
    if (!/^[a-f\d]{24}$/i.test(mediaId)) {
      throw new ApiError(404, 'Image asset not found.');
    }

    const asset = await MediaAssetModel.findById(mediaId).lean();
    if (!asset) {
      throw new ApiError(404, 'Image asset not found.');
    }

    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.isBuffer(asset.data) ? asset.data : Buffer.from((asset.data as any).buffer || asset.data));
  }),

  deleteCourse: asyncHandler(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const course = await CourseModel.findByIdAndDelete(id).lean();
    if (!course) throw new ApiError(404, 'Course not found.');

    await Promise.all([
      ModuleModel.deleteMany({ course: id }),
      LessonModel.deleteMany({ course: id }),
      BatchModel.deleteMany({ course: id }),
      AssignmentModel.deleteMany({ course: id }),
      QuizModel.deleteMany({ course: id }),
      LiveSessionModel.deleteMany({ course: id }),
      AnnouncementModel.deleteMany({ course: id }),
      EnrollmentModel.deleteMany({ course: id })
    ]);

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'COURSE_DELETE',
      resourceType: 'Course',
      resourceId: id,
      details: { title: course.title }
    });

    res.json({ success: true, message: 'Course and associated modules deleted.' });
  })
};
