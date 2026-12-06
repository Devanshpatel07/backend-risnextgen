import { Request, Response } from 'express';
import {
  AnnouncementModel,
  AssignmentModel,
  AttendanceModel,
  BatchModel,
  CategoryModel,
  CertificateModel,
  CourseModel,
  EnrollmentModel,
  LessonModel,
  LiveSessionModel,
  ModuleModel,
  NotificationModel,
  PaymentModel,
  QuestionModel,
  QuizAttemptModel,
  QuizModel,
  SubmissionModel,
  UserModel,
  VideoAssetModel
} from '../models/index.js';
import { CertificateService } from '../services/certificate.service.js';
import { StorageService } from '../services/storage.service.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { extractYouTubeVideoId } from '../utils/youtube.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

async function assertCourseExists(courseId: string) {
  const course = await CourseModel.findById(courseId);
  if (!course) throw new ApiError(404, 'Course not found.');
  return course;
}

async function recountCourseStructure(courseId: string) {
  const [modulesCount, lessonsCount] = await Promise.all([
    ModuleModel.countDocuments({ course: courseId, isPublished: true }),
    LessonModel.countDocuments({ course: courseId, isPublished: true })
  ]);
  await CourseModel.findByIdAndUpdate(courseId, {
    totalModulesCount: modulesCount,
    totalLessonsCount: lessonsCount
  });
}

async function syncBatchesToCourseDoc(courseId: string) {
  const batches = await BatchModel.find({ course: courseId }).sort({ createdAt: 1 }).lean();
  await CourseModel.findByIdAndUpdate(courseId, {
    $set: {
      batches: batches.map((b) => ({
        batchId: b.batchId,
        label: b.label,
        startDate: b.startDate,
        endDate: b.endDate,
        timing: b.timing,
        mode: b.mode,
        seatsLimit: b.seatsLimit,
        isOpen: b.isOpen
      }))
    }
  });
  return batches;
}

export const AdminCourseController = {
  // List all courses with enrolled counts and total INR revenue
  listCoursesWithStats: asyncHandler(async (req: Request, res: Response) => {
    const { search, status, category } = req.query;
    const filter: Record<string, unknown> = {};
    if (status === 'published') filter.isPublished = true;
    if (status === 'draft') filter.isPublished = false;
    if (category && String(category) !== 'all') filter.category = String(category);
    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$or = [
        { title: { $regex: q, $options: 'i' } },
        { categoryName: { $regex: q, $options: 'i' } },
        { mentorName: { $regex: q, $options: 'i' } }
      ];
    }

    const courses = await CourseModel.find(filter).sort({ sequenceOrder: 1, createdAt: -1 }).lean();
    const courseIds = courses.map((c) => c._id);

    const [enrollAgg, revAgg, batches] = await Promise.all([
      EnrollmentModel.aggregate([
        { $match: { course: { $in: courseIds }, status: { $in: ['active', 'completed'] } } },
        { $group: { _id: '$course', count: { $sum: 1 }, avgProgress: { $avg: '$progressPercent' } } }
      ]),
      PaymentModel.aggregate([
        { $match: { course: { $in: courseIds }, status: { $in: ['paid', 'captured'] } } },
        { $group: { _id: '$course', revenue: { $sum: { $ifNull: ['$baseAmountInr', '$amount'] } } } }
      ]),
      BatchModel.find({ course: { $in: courseIds } }).lean()
    ]);

    const enrollMap = new Map(
      enrollAgg.map((e) => [String(e._id), { count: e.count, avgProgress: Math.round(e.avgProgress || 0) }])
    );
    const revMap = new Map(revAgg.map((r) => [String(r._id), r.revenue || 0]));
    const batchCountMap = new Map<string, number>();
    for (const b of batches) {
      const k = String(b.course);
      batchCountMap.set(k, (batchCountMap.get(k) || 0) + 1);
    }

    const items = courses.map((c) => ({
      ...c,
      enrolledCount: enrollMap.get(String(c._id))?.count || 0,
      avgProgress: enrollMap.get(String(c._id))?.avgProgress || 0,
      revenue: revMap.get(String(c._id)) || 0,
      batchesCount: batchCountMap.get(String(c._id)) || c.batches?.length || 0
    }));

    res.json({ success: true, items });
  }),

  getCourseOverview: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    const course = await CourseModel.findById(courseId).populate('category', 'name slug').lean();
    if (!course) throw new ApiError(404, 'Course not found.');

    const [enrolledCount, revAgg, batchesCount, assignmentsCount, quizzesCount, liveCount, certsCount] =
      await Promise.all([
        EnrollmentModel.countDocuments({ course: courseId, status: { $in: ['active', 'completed'] } }),
        PaymentModel.aggregate([
          { $match: { course: course._id, status: { $in: ['paid', 'captured'] } } },
          { $group: { _id: null, revenue: { $sum: { $ifNull: ['$baseAmountInr', '$amount'] } } } }
        ]),
        BatchModel.countDocuments({ course: courseId }),
        AssignmentModel.countDocuments({ course: courseId }),
        QuizModel.countDocuments({ course: courseId }),
        LiveSessionModel.countDocuments({ course: courseId }),
        CertificateModel.countDocuments({ course: courseId, status: 'issued' })
      ]);

    res.json({
      success: true,
      course,
      stats: {
        enrolledCount,
        revenue: revAgg[0]?.revenue || 0,
        batchesCount,
        assignmentsCount,
        quizzesCount,
        liveCount,
        certsCount
      }
    });
  }),

  updateCourseOverview: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    const updatePayload: Record<string, unknown> = { ...req.body };

    if (req.body.category) {
      const cat = await CategoryModel.findById(req.body.category).lean();
      if (!cat) throw new ApiError(400, 'Selected category not found.');
      updatePayload.categoryName = cat.name;
    }

    const updated = await CourseModel.findByIdAndUpdate(
      courseId,
      { $set: updatePayload },
      { new: true, runValidators: true }
    ).lean();
    if (!updated) throw new ApiError(404, 'Course not found.');

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'COURSE_UPDATE',
      resourceType: 'Course',
      resourceId: courseId,
      details: { updatedFields: Object.keys(updatePayload) }
    });

    res.json({ success: true, course: updated });
  }),

  // --- CURRICULUM (MODULES & LESSONS + DRAG REORDER) ---
  getCourseCurriculum: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const [modules, lessons, videos] = await Promise.all([
      ModuleModel.find({ course: courseId }).sort({ order: 1 }).lean(),
      LessonModel.find({ course: courseId })
        .populate('videoAsset', 'title sourceType durationLabel isActive')
        .sort({ order: 1 })
        .lean(),
      VideoAssetModel.find({ course: courseId }).sort({ createdAt: -1 }).lean()
    ]);

    const tree = modules.map((mod) => ({
      ...mod,
      lessons: lessons.filter((l) => String(l.module) === String(mod._id))
    }));

    res.json({ success: true, modules: tree, videos });
  }),

  createModule: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const maxOrderDoc = await ModuleModel.findOne({ course: courseId })
      .sort({ order: -1 })
      .select('order')
      .lean();
    const order = req.body.order || (maxOrderDoc ? maxOrderDoc.order + 1 : 1);

    const mod = await ModuleModel.create({
      ...req.body,
      course: courseId,
      order
    });
    await recountCourseStructure(courseId);
    res.status(201).json({ success: true, module: mod });
  }),

  updateModule: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, moduleId } = req.params;
    const mod = await ModuleModel.findOneAndUpdate(
      { _id: moduleId, course: courseId },
      { $set: req.body },
      { new: true }
    );
    if (!mod) throw new ApiError(404, 'Module not found in this course.');
    await recountCourseStructure(String(courseId));
    res.json({ success: true, module: mod });
  }),

  reorderModules: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    const ids: string[] = req.body.ids;

    // Two-pass shift prevents unique compound index (course, order) collisions during drag-and-drop
    await Promise.all(
      ids.map((id, idx) =>
        ModuleModel.updateOne({ _id: id, course: courseId }, { $set: { order: 10000 + idx } })
      )
    );
    await Promise.all(
      ids.map((id, idx) =>
        ModuleModel.updateOne({ _id: id, course: courseId }, { $set: { order: idx + 1 } })
      )
    );
    res.json({ success: true, message: 'Modules reordered.' });
  }),

  deleteModule: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, moduleId } = req.params;
    const removed = await ModuleModel.findOneAndDelete({ _id: moduleId, course: courseId }).lean();
    if (!removed) throw new ApiError(404, 'Module not found.');
    await LessonModel.deleteMany({ module: moduleId, course: courseId });
    await recountCourseStructure(String(courseId));
    res.json({ success: true, message: 'Module and child lessons deleted.' });
  }),

  createLesson: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const mod = await ModuleModel.findOne({ _id: req.body.module, course: courseId }).lean();
    if (!mod) throw new ApiError(400, 'Selected module does not belong to this course.');

    const maxLesson = await LessonModel.findOne({ course: courseId, module: mod._id })
      .sort({ order: -1 })
      .select('order')
      .lean();
    const order = req.body.order || (maxLesson ? maxLesson.order + 1 : 1);

    const lessonPayload = {
      ...req.body,
      course: courseId,
      module: mod._id,
      order,
      ...(req.body.videoAsset ? { lessonType: 'recorded' } : {})
    };
    const lesson = await LessonModel.create(lessonPayload);
    await recountCourseStructure(courseId);
    res.status(201).json({ success: true, lesson });
  }),

  updateLesson: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, lessonId } = req.params;
    const lessonUpdate = {
      ...req.body,
      ...(req.body.videoAsset ? { lessonType: 'recorded' } : {})
    };
    const lesson = await LessonModel.findOneAndUpdate(
      { _id: lessonId, course: courseId },
      { $set: lessonUpdate },
      { new: true }
    );
    if (!lesson) throw new ApiError(404, 'Lesson not found in this course.');
    await recountCourseStructure(String(courseId));
    res.json({ success: true, lesson });
  }),

  reorderLessons: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    const ids: string[] = req.body.ids;
    const targetModuleId: string | undefined = req.body.moduleId;

    await Promise.all(
      ids.map((id, idx) =>
        LessonModel.updateOne(
          { _id: id, course: courseId },
          {
            $set: {
              order: 10000 + idx,
              ...(targetModuleId ? { module: targetModuleId } : {})
            }
          }
        )
      )
    );
    await Promise.all(
      ids.map((id, idx) =>
        LessonModel.updateOne({ _id: id, course: courseId }, { $set: { order: idx + 1 } })
      )
    );
    res.json({ success: true, message: 'Lessons reordered.' });
  }),

  deleteLesson: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, lessonId } = req.params;
    const removed = await LessonModel.findOneAndDelete({ _id: lessonId, course: courseId }).lean();
    if (!removed) throw new ApiError(404, 'Lesson not found.');
    await recountCourseStructure(String(courseId));
    res.json({ success: true, message: 'Lesson deleted.' });
  }),

  // --- VIDEOS (YOUTUBE / UPLOAD / EXTERNAL PER LESSON) ---
  listCourseVideos: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const [videos, lessons] = await Promise.all([
      VideoAssetModel.find({ course: courseId }).sort({ createdAt: -1 }).lean(),
      LessonModel.find({ course: courseId })
        .populate('module', 'title order')
        .populate('videoAsset', 'title sourceType durationLabel isActive')
        .sort({ order: 1 })
        .lean()
    ]);

    res.json({ success: true, videos, lessons });
  }),

  createCourseVideo: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const { sourceType, youtubeUrl, storageKey, privateSourceUrl, lesson: lessonId } = req.body;
    const detectedYtFromExternal =
      sourceType !== 'upload' && !storageKey
        ? extractYouTubeVideoId(youtubeUrl || privateSourceUrl || '')
        : null;
    let resolvedType = detectedYtFromExternal
      ? 'youtube'
      : sourceType || (storageKey ? 'upload' : 'external');
    let youtubeVideoId: string | undefined;
    let finalPrivateUrl = privateSourceUrl?.trim();

    if (resolvedType === 'youtube') {
      const id = detectedYtFromExternal || extractYouTubeVideoId(youtubeUrl || privateSourceUrl || '');
      if (!id) throw new ApiError(400, 'Invalid YouTube URL.');
      youtubeVideoId = id;
      finalPrivateUrl = `https://www.youtube.com/embed/${id}`;
    } else if (resolvedType === 'upload' && storageKey) {
      finalPrivateUrl = finalPrivateUrl || `local://${storageKey}`;
    } else if (!finalPrivateUrl && !storageKey) {
      throw new ApiError(400, 'Please provide a video source URL or upload a file.');
    }

    const asset = await VideoAssetModel.create({
      ...req.body,
      course: courseId,
      sourceType: resolvedType,
      provider: resolvedType === 'youtube' ? 'youtube' : req.body.provider || 'local_stream',
      youtubeVideoId,
      privateSourceUrl: finalPrivateUrl,
      uploadedBy: req.user!.id
    });

    if (lessonId) {
      await LessonModel.updateOne(
        { _id: lessonId, course: courseId },
        { $set: { videoAsset: asset._id, lessonType: 'recorded' } }
      );
    }

    const safe = await VideoAssetModel.findById(asset._id).lean();
    res.status(201).json({ success: true, videoAsset: safe });
  }),

  updateCourseVideo: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, videoId } = req.params;
    const update: Record<string, unknown> = { ...req.body };

    const detectedYtOnUpdate =
      req.body.sourceType !== 'upload' && !req.body.storageKey
        ? extractYouTubeVideoId(req.body.youtubeUrl || req.body.privateSourceUrl || '')
        : null;
    if (req.body.sourceType === 'youtube' || req.body.youtubeUrl || detectedYtOnUpdate) {
      const id =
        detectedYtOnUpdate ||
        extractYouTubeVideoId(req.body.youtubeUrl || req.body.privateSourceUrl || '');
      if (!id) throw new ApiError(400, 'Invalid YouTube URL.');
      update.sourceType = 'youtube';
      update.provider = 'youtube';
      update.youtubeVideoId = id;
      update.privateSourceUrl = `https://www.youtube.com/embed/${id}`;
    } else if (req.body.storageKey) {
      update.sourceType = 'upload';
      update.provider = 'local_stream';
      update.privateSourceUrl = req.body.privateSourceUrl || `local://${req.body.storageKey}`;
    }

    const updated = await VideoAssetModel.findOneAndUpdate(
      { _id: videoId, course: courseId },
      { $set: update },
      { new: true }
    ).lean();
    if (!updated) throw new ApiError(404, 'Video asset not found in this course.');

    if (req.body.lesson) {
      await LessonModel.updateOne(
        { _id: req.body.lesson, course: courseId },
        { $set: { videoAsset: updated._id, lessonType: 'recorded' } }
      );
    }

    res.json({ success: true, videoAsset: updated });
  }),

  deleteCourseVideo: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, videoId } = req.params;
    const removed = await VideoAssetModel.findOneAndDelete({ _id: videoId, course: courseId })
      .select('+storageKey')
      .lean();
    if (!removed) throw new ApiError(404, 'Video asset not found.');
    StorageService.deleteLocalMedia(removed.storageKey);
    await LessonModel.updateMany(
      { course: courseId, videoAsset: videoId },
      { $unset: { videoAsset: '' } }
    );
    res.json({ success: true, message: 'Video asset removed and unlinked.' });
  }),

  // --- BATCHES (TIED TO COURSE & POPULATED INTO ENROLL MODAL) ---
  listCourseBatches: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const [batches, enrollmentCounts] = await Promise.all([
      BatchModel.find({ course: courseId }).sort({ createdAt: 1 }).lean(),
      EnrollmentModel.aggregate([
        { $match: { course: (await CourseModel.findById(courseId).select('_id').lean())!._id, status: { $in: ['active', 'completed'] } } },
        { $group: { _id: '$batchId', count: { $sum: 1 } } }
      ])
    ]);
    const countMap = new Map(enrollmentCounts.map((e) => [e._id, e.count]));
    const enriched = batches.map((b) => ({
      ...b,
      enrolledCount: countMap.get(b.batchId) ?? b.enrolledCount ?? 0
    }));

    res.json({ success: true, items: enriched });
  }),

  createCourseBatch: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const existingCount = await BatchModel.countDocuments({ course: courseId });
    const batchId =
      req.body.batchId ||
      `batch-${existingCount + 1}-${Date.now().toString().slice(-3)}`;

    const batch = await BatchModel.create({
      ...req.body,
      course: courseId,
      batchId
    });
    await syncBatchesToCourseDoc(courseId);
    res.status(201).json({ success: true, batch });
  }),

  updateCourseBatch: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, batchId } = req.params;
    const isObjId = /^[a-f\d]{24}$/i.test(String(batchId));
    const updated = await BatchModel.findOneAndUpdate(
      isObjId ? { _id: batchId, course: courseId } : { batchId, course: courseId },
      { $set: req.body },
      { new: true }
    );
    if (!updated) throw new ApiError(404, 'Batch not found.');
    await syncBatchesToCourseDoc(String(courseId));
    res.json({ success: true, batch: updated });
  }),

  deleteCourseBatch: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, batchId } = req.params;
    const isObjId = /^[a-f\d]{24}$/i.test(String(batchId));
    const removed = await BatchModel.findOneAndDelete(
      isObjId ? { _id: batchId, course: courseId } : { batchId, course: courseId }
    ).lean();
    if (!removed) throw new ApiError(404, 'Batch not found.');
    await syncBatchesToCourseDoc(String(courseId));
    res.json({ success: true, message: 'Batch removed.' });
  }),

  // --- STUDENTS ENROLLED IN THIS COURSE ---
  listCourseStudents: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const filter: Record<string, unknown> = { course: courseId, status: { $ne: 'cancelled' } };
    if (req.query.batchId && String(req.query.batchId) !== 'all') {
      filter.batchId = String(req.query.batchId);
    }

    const enrollments = await EnrollmentModel.find(filter)
      .populate('student', 'fullName email phone studentCode status emailVerified')
      .populate('payment', 'receiptCode amount status paymentMode paidAt')
      .sort({ enrolledAt: -1 })
      .lean();

    const [allStudents, batches] = await Promise.all([
      UserModel.find({ role: 'Student' }).select('fullName email studentCode').sort({ fullName: 1 }).lean(),
      BatchModel.find({ course: courseId }).sort({ createdAt: 1 }).lean()
    ]);

    res.json({ success: true, items: enrollments, availableStudents: allStudents, batches });
  }),

  addCourseStudent: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    const course = await assertCourseExists(courseId);
    const { studentId, batchId } = req.body;

    const student = await UserModel.findOne({ _id: studentId, role: 'Student' }).lean();
    if (!student) throw new ApiError(404, 'Student account not found.');

    const batchDoc = await BatchModel.findOne({ course: courseId, batchId }).lean();
    const courseBatch = course.batches?.find((b) => b.batchId === batchId);
    const label = batchDoc?.label || courseBatch?.label || 'Batch 1';
    const date = batchDoc?.startDate || courseBatch?.startDate || '21 November 2026';

    const enrollment = await EnrollmentModel.findOneAndUpdate(
      { student: student._id, course: courseId },
      {
        $set: {
          batchId: batchId || 'batch-1',
          batchLabel: label,
          batchDate: date,
          paymentOption: 'admin_granted',
          status: 'active'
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
      title: `Enrolled: ${course.title}`,
      message: `Admin added you to ${label} (${date}). Start learning in your Student LMS.`,
      type: 'enrollment',
      actionUrl: `/learn/courses/${course.slug}`
    });

    res.status(201).json({ success: true, enrollment });
  }),

  removeCourseStudent: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, enrollmentId } = req.params;
    const removed = await EnrollmentModel.findOneAndDelete({
      _id: enrollmentId,
      course: courseId
    }).lean();
    if (!removed) throw new ApiError(404, 'Course enrollment not found.');
    res.json({ success: true, message: 'Student removed from course.' });
  }),

  // --- ASSIGNMENTS & SUBMISSIONS (SCOPED BY COURSE) ---
  listCourseAssignments: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const [assignments, submissions] = await Promise.all([
      AssignmentModel.find({ course: courseId }).sort({ dueDate: 1 }).lean(),
      SubmissionModel.find({ course: courseId })
        .populate('assignment', 'title maxScore')
        .populate('student', 'fullName email studentCode')
        .sort({ submittedAt: -1 })
        .lean()
    ]);

    res.json({ success: true, assignments, submissions });
  }),

  createCourseAssignment: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);
    const assignment = await AssignmentModel.create({
      ...req.body,
      course: courseId,
      dueDate: new Date(req.body.dueDate),
      createdBy: req.user!.id
    });
    res.status(201).json({ success: true, assignment });
  }),

  deleteCourseAssignment: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, assignmentId } = req.params;
    const removed = await AssignmentModel.findOneAndDelete({
      _id: assignmentId,
      course: courseId
    }).lean();
    if (!removed) throw new ApiError(404, 'Assignment not found in this course.');
    await SubmissionModel.deleteMany({ assignment: assignmentId });
    res.json({ success: true, message: 'Assignment deleted.' });
  }),

  reviewCourseSubmission: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, submissionId } = req.params;
    const submission = await SubmissionModel.findOne({
      _id: submissionId,
      course: courseId
    }).populate('assignment', 'title maxScore');
    if (!submission) throw new ApiError(404, 'Submission not found in this course.');

    submission.score = req.body.score;
    submission.feedback = req.body.feedback;
    submission.status = req.body.status || 'graded';
    submission.gradedBy = req.user!.id as any;
    submission.gradedAt = new Date();
    await submission.save();

    await NotificationModel.create({
      recipient: submission.student,
      title: `Assignment Graded: ${(submission.assignment as any)?.title || 'Assignment'}`,
      message: `Score: ${req.body.score}/${(submission.assignment as any)?.maxScore || 100}. Feedback: ${req.body.feedback}`,
      type: 'assignment',
      actionUrl: '/learn/assignments'
    });

    res.json({ success: true, submission });
  }),

  // --- QUIZZES & ATTEMPTS (SCOPED BY COURSE) ---
  listCourseQuizzes: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const [quizzes, attempts] = await Promise.all([
      QuizModel.find({ course: courseId }).sort({ createdAt: -1 }).lean(),
      QuizAttemptModel.find({ course: courseId })
        .populate('student', 'fullName email studentCode')
        .populate('quiz', 'title passingPercentage')
        .sort({ submittedAt: -1 })
        .limit(50)
        .lean()
    ]);

    res.json({ success: true, quizzes, attempts });
  }),

  createCourseQuiz: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);
    const { questions, ...quizData } = req.body;
    const quiz = await QuizModel.create({
      ...quizData,
      course: courseId,
      questionsCount: Array.isArray(questions) ? questions.length : 0,
      createdBy: req.user!.id
    });

    if (Array.isArray(questions) && questions.length > 0) {
      await QuestionModel.insertMany(
        questions.map((q: any, idx: number) => ({
          ...q,
          quiz: quiz._id,
          order: q.order || idx + 1
        }))
      );
    }

    res.status(201).json({ success: true, quiz });
  }),

  deleteCourseQuiz: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, quizId } = req.params;
    const removed = await QuizModel.findOneAndDelete({ _id: quizId, course: courseId }).lean();
    if (!removed) throw new ApiError(404, 'Quiz not found.');
    await Promise.all([
      QuestionModel.deleteMany({ quiz: quizId }),
      QuizAttemptModel.deleteMany({ quiz: quizId })
    ]);
    res.json({ success: true, message: 'Quiz deleted.' });
  }),

  // --- LIVE SESSIONS & ATTENDANCE (SCOPED BY COURSE) ---
  listCourseSessions: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);
    const items = await LiveSessionModel.find({ course: courseId }).sort({ scheduledAt: 1 }).lean();
    res.json({ success: true, items });
  }),

  createCourseSession: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);
    const session = await LiveSessionModel.create({
      ...req.body,
      course: courseId,
      scheduledAt: new Date(req.body.scheduledAt),
      createdBy: req.user!.id
    });

    const enrollments = await EnrollmentModel.find({
      course: courseId,
      status: { $in: ['active', 'completed'] }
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

    res.status(201).json({ success: true, liveSession: session });
  }),

  updateCourseSession: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, sessionId } = req.params;
    const update = { ...req.body };
    if (update.scheduledAt) update.scheduledAt = new Date(update.scheduledAt);
    const updated = await LiveSessionModel.findOneAndUpdate(
      { _id: sessionId, course: courseId },
      { $set: update },
      { new: true }
    );
    if (!updated) throw new ApiError(404, 'Live session not found.');
    res.json({ success: true, liveSession: updated });
  }),

  deleteCourseSession: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, sessionId } = req.params;
    const removed = await LiveSessionModel.findOneAndDelete({
      _id: sessionId,
      course: courseId
    }).lean();
    if (!removed) throw new ApiError(404, 'Live session not found.');
    await AttendanceModel.deleteMany({ liveSession: sessionId });
    res.json({ success: true, message: 'Live session deleted.' });
  }),

  getCourseSessionAttendance: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, sessionId } = req.params;
    const session = await LiveSessionModel.findOne({ _id: sessionId, course: courseId }).lean();
    if (!session) throw new ApiError(404, 'Live session not found.');

    const [enrollments, attendanceDocs, history] = await Promise.all([
      EnrollmentModel.find({ course: courseId, status: { $in: ['active', 'completed'] } })
        .populate('student', 'fullName email studentCode')
        .lean(),
      AttendanceModel.find({ liveSession: sessionId }).lean(),
      AttendanceModel.find({ course: courseId })
        .populate('student', 'fullName email')
        .populate('liveSession', 'title scheduledAt')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean()
    ]);

    const attMap = new Map(attendanceDocs.map((a) => [String(a.student), a]));
    const roster = enrollments.map((e) => {
      const stu = e.student as any;
      return {
        student: stu,
        batchLabel: e.batchLabel,
        status: attMap.get(String(stu?._id))?.status || 'absent',
        remarks: attMap.get(String(stu?._id))?.remarks || ''
      };
    });

    res.json({ success: true, session, roster, history });
  }),

  markCourseSessionAttendance: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, sessionId } = req.params;
    const session = await LiveSessionModel.findOne({ _id: sessionId, course: courseId }).lean();
    if (!session) throw new ApiError(404, 'Live session not found.');

    const records = req.body.records || [];
    await Promise.all(
      records.map((rec: any) =>
        AttendanceModel.findOneAndUpdate(
          { liveSession: session._id, student: rec.studentId },
          {
            $set: {
              course: courseId,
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
    res.json({ success: true, message: 'Attendance saved.' });
  }),

  // --- CERTIFICATES (SCOPED BY COURSE) ---
  listCourseCertificates: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);

    const [certs, enrollments] = await Promise.all([
      CertificateModel.find({ course: courseId })
        .populate('student', 'fullName email studentCode')
        .sort({ issuedAt: -1 })
        .lean(),
      EnrollmentModel.find({ course: courseId, status: { $in: ['active', 'completed'] } })
        .populate('student', 'fullName email studentCode')
        .lean()
    ]);

    res.json({ success: true, items: certs, enrollments });
  }),

  issueCourseCertificate: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    const cert = await CertificateService.issueCertificate({
      studentId: req.body.studentId,
      courseId,
      completionPercent: req.body.completionPercent ?? 100,
      issuedById: req.user!.id
    });
    res.status(201).json({ success: true, certificate: cert });
  }),

  revokeCourseCertificate: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, certId } = req.params;
    const cert = await CertificateModel.findOneAndUpdate(
      { _id: certId, course: courseId },
      { $set: { status: 'revoked', revokedReason: req.body.reason || 'Revoked by admin' } },
      { new: true }
    );
    if (!cert) throw new ApiError(404, 'Certificate not found in this course.');
    res.json({ success: true, certificate: cert });
  }),

  // --- COURSE-SCOPED ANNOUNCEMENTS ---
  listCourseAnnouncements: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    await assertCourseExists(courseId);
    const items = await AnnouncementModel.find({ course: courseId })
      .sort({ isPinned: -1, publishedAt: -1 })
      .lean();
    res.json({ success: true, items });
  }),

  createCourseAnnouncement: asyncHandler(async (req: Request, res: Response) => {
    const courseId = String(req.params.courseId);
    const course = await assertCourseExists(courseId);

    const announcement = await AnnouncementModel.create({
      ...req.body,
      audience: 'course',
      course: courseId,
      publishedAt: new Date(),
      createdBy: req.user!.id
    });

    if (announcement.isPublished) {
      const enr = await EnrollmentModel.find({
        course: courseId,
        status: { $in: ['active', 'completed'] }
      })
        .select('student')
        .lean();
      if (enr.length > 0) {
        await NotificationModel.insertMany(
          enr.map((e) => ({
            recipient: e.student,
            title: `${course.title}: ${announcement.title}`,
            message: announcement.content.slice(0, 180),
            type: 'announcement',
            actionUrl: '/learn/notifications?tab=announcements'
          }))
        );
      }
    }

    res.status(201).json({ success: true, announcement });
  }),

  updateCourseAnnouncement: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, annId } = req.params;
    const updated = await AnnouncementModel.findOneAndUpdate(
      { _id: annId, course: courseId },
      { $set: req.body },
      { new: true }
    );
    if (!updated) throw new ApiError(404, 'Announcement not found in this course.');
    res.json({ success: true, announcement: updated });
  }),

  deleteCourseAnnouncement: asyncHandler(async (req: Request, res: Response) => {
    const { courseId, annId } = req.params;
    const removed = await AnnouncementModel.findOneAndDelete({
      _id: annId,
      course: courseId
    }).lean();
    if (!removed) throw new ApiError(404, 'Announcement not found.');
    res.json({ success: true, message: 'Announcement deleted.' });
  })
};
