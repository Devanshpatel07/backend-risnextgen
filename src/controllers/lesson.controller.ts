import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { CourseModel } from '../models/Course.model.js';
import { ModuleModel } from '../models/Module.model.js';
import { LessonModel } from '../models/Lesson.model.js';
import { VideoAssetModel } from '../models/VideoAsset.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { LessonProgressModel } from '../models/LessonProgress.model.js';
import { CertificateService } from '../services/certificate.service.js';
import {
  LOCAL_RESOURCE_DIR,
  StorageService,
  ensureMediaDirectories
} from '../services/storage.service.js';
import { extractYouTubeVideoId } from '../utils/youtube.js';
import {
  createVideoPlaybackToken,
  verifyVideoPlaybackToken
} from '../services/token.service.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';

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

async function recalculateEnrollmentProgress(studentId: string, courseId: string) {
  const [totalLessons, completedProgress] = await Promise.all([
    LessonModel.countDocuments({ course: courseId, isPublished: true }),
    LessonProgressModel.find({ student: studentId, course: courseId }).lean()
  ]);

  const completedCount = completedProgress.filter((p) => p.isCompleted).length;
  const totalLearningSeconds = completedProgress.reduce(
    (sum, p) => sum + (p.watchedSeconds || 0),
    0
  );
  const progressPercent =
    totalLessons > 0 ? Math.min(100, Math.round((completedCount / totalLessons) * 100)) : 0;

  const updateFields: Record<string, unknown> = {
    completedLessonsCount: completedCount,
    totalLearningSeconds,
    progressPercent
  };
  if (progressPercent === 100) {
    updateFields.status = 'completed';
    updateFields.completedAt = new Date();
  }

  const enrollment = await EnrollmentModel.findOneAndUpdate(
    { student: studentId, course: courseId },
    { $set: updateFields },
    { new: true }
  );

  if (progressPercent === 100 && enrollment) {
    await CertificateService.issueCertificate({
      studentId,
      courseId,
      completionPercent: 100
    });
  }

  return enrollment;
}

export const LessonController = {
  // Student/Admin: Fetch full learning workspace for an enrolled course
  getCoursePlayerWorkspace: asyncHandler(async (req: Request, res: Response) => {
    const idOrSlug = String(req.params.idOrSlug);
    const isObjId = /^[a-f\d]{24}$/i.test(idOrSlug);
    const course = await CourseModel.findOne(
      isObjId ? { _id: idOrSlug } : { slug: idOrSlug.toLowerCase() }
    ).lean();

    if (!course) throw new ApiError(404, 'Course not found.');

    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    const enrollment = await EnrollmentModel.findOne({
      student: req.user!.id,
      course: course._id,
      status: { $in: ['active', 'completed'] }
    }).lean();

    if (!enrollment && !isAdmin) {
      throw new ApiError(403, 'You must be enrolled in this course to access lessons.');
    }

    const [modules, lessons, progressDocs] = await Promise.all([
      ModuleModel.find({ course: course._id, isPublished: true }).sort({ order: 1 }).lean(),
      LessonModel.find({ course: course._id, isPublished: true })
        .populate(
          'videoAsset',
          'title sourceType durationSeconds durationLabel thumbnailUrl speakerName recordedDateLabel watermarkEnabled'
        )
        .sort({ order: 1 })
        .lean(),
      LessonProgressModel.find({ student: req.user!.id, course: course._id }).lean()
    ]);

    const progressMap = new Map(progressDocs.map((p) => [String(p.lesson), p]));

    const enrichedLessons = lessons.map((lesson) => {
      const prog = progressMap.get(String(lesson._id));
      return {
        ...lesson,
        progress: prog
          ? {
              lastPositionSeconds: prog.lastPositionSeconds,
              watchedSeconds: prog.watchedSeconds,
              isCompleted: prog.isCompleted,
              personalNotes: prog.personalNotes || ''
            }
          : {
              lastPositionSeconds: 0,
              watchedSeconds: 0,
              isCompleted: false,
              personalNotes: ''
            }
      };
    });

    const structuredModules = modules.map((mod) => ({
      ...mod,
      lessons: enrichedLessons.filter((l) => String(l.module) === String(mod._id))
    }));

    res.json({
      success: true,
      course,
      enrollment: enrollment || {
        progressPercent: 100,
        completedLessonsCount: lessons.length,
        totalLearningSeconds: 0,
        lastAccessedLesson: lessons[0]?._id
      },
      modules: structuredModules,
      flatLessons: enrichedLessons
    });
  }),

  // Student: Get all recorded sessions across enrolled courses
  getMyRecordings: asyncHandler(async (req: Request, res: Response) => {
    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    const filter: Record<string, unknown> = isAdmin
      ? {}
      : { student: req.user!.id, status: { $in: ['active', 'completed'] } };

    const enrollments = await EnrollmentModel.find(filter).select('course').lean();
    const courseIds = enrollments.map((e) => e.course);

    const lessons = await LessonModel.find({
      ...(isAdmin ? {} : { course: { $in: courseIds } }),
      lessonType: 'recorded',
      videoAsset: { $exists: true, $ne: null }
    })
      .populate('course', 'title slug categoryName')
      .populate('module', 'title')
      .populate('videoAsset', 'title durationSeconds durationLabel thumbnailUrl speakerName recordedDateLabel')
      .sort({ createdAt: -1 })
      .lean();

    const progressList = await LessonProgressModel.find({ student: req.user!.id }).lean();
    const progMap = new Map(progressList.map((p) => [String(p.lesson), p]));

    const recordings = lessons.map((l) => ({
      ...l,
      progress: progMap.get(String(l._id)) || null
    }));

    res.json({ success: true, items: recordings });
  }),

  // Security: Issue short-lived playback payload after backend enrollment verification
  authorizeVideoPlayback: asyncHandler(async (req: Request, res: Response) => {
    const { lessonId } = req.params;
    const lesson = await LessonModel.findById(lessonId).lean();
    if (!lesson) throw new ApiError(404, 'Lesson not found.');

    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    if (!lesson.isFreePreview && !isAdmin) {
      const enrollment = await EnrollmentModel.findOne({
        student: req.user!.id,
        course: lesson.course,
        status: { $in: ['active', 'completed'] }
      }).lean();

      if (!enrollment) {
        throw new ApiError(403, 'Access denied. Active course enrollment required for playback.');
      }
    }

    if (!lesson.videoAsset) {
      throw new ApiError(404, 'No video recording is linked to this lesson yet.');
    }

    const videoAsset = await VideoAssetModel.findById(lesson.videoAsset)
      .select('+youtubeVideoId +privateSourceUrl +storageKey')
      .lean();
    if (!videoAsset || !videoAsset.isActive) {
      throw new ApiError(404, 'This lesson video is currently unavailable.');
    }

    const progress = await LessonProgressModel.findOne({
      student: req.user!.id,
      lesson: lesson._id
    }).lean();

    await EnrollmentModel.updateOne(
      { student: req.user!.id, course: lesson.course },
      { $set: { lastAccessedLesson: lesson._id } }
    );

    const watermarkText = `${req.user!.email} • ${req.user!.studentCode || req.user!.role}`;
    const resumePositionSeconds = progress?.lastPositionSeconds || 0;

    const detectedYtId =
      videoAsset.youtubeVideoId || extractYouTubeVideoId(videoAsset.privateSourceUrl || '');
    if (videoAsset.sourceType === 'youtube' || detectedYtId) {
      if (!detectedYtId) {
        throw new ApiError(404, 'Invalid YouTube video configuration for this lesson.');
      }
      res.json({
        success: true,
        sourceType: 'youtube',
        youtubeVideoId: detectedYtId,
        durationSeconds: videoAsset.durationSeconds || lesson.durationSeconds || 0,
        resumePositionSeconds,
        watermarkText
      });
      return;
    }

    const ttlSeconds = 300; // 5-minute expiring token
    const token = createVideoPlaybackToken(
      {
        sub: req.user!.id,
        lessonId: String(lesson._id),
        videoAssetId: String(videoAsset._id),
        courseId: String(lesson.course)
      },
      ttlSeconds
    );

    res.json({
      success: true,
      sourceType: videoAsset.sourceType || (videoAsset.storageKey ? 'upload' : 'external'),
      playbackUrl: `/api/lessons/stream/${videoAsset._id}?token=${encodeURIComponent(token)}`,
      expiresInSeconds: ttlSeconds,
      resumePositionSeconds,
      watermarkText
    });
  }),

  // Protected stream endpoint validating HMAC token + domain rules (never exposes raw source URL)
  streamProtectedVideo: asyncHandler(async (req: Request, res: Response) => {
    const { videoAssetId } = req.params;
    const token = String(req.query.token || '');
    const payload = verifyVideoPlaybackToken(token);

    if (!payload || payload.videoAssetId !== videoAssetId) {
      throw new ApiError(403, 'Playback token invalid or expired. Please refresh lesson.');
    }

    const asset = await VideoAssetModel.findById(videoAssetId)
      .select('+privateSourceUrl +storageKey')
      .lean();
    if (!asset || !asset.isActive) {
      throw new ApiError(404, 'Video asset unavailable.');
    }

    // Domain validation when Origin/Referer header is present (supports Vercel previews & custom frontend origins)
    const originHeader = String(req.headers.origin || req.headers.referer || '');
    if (originHeader && asset.allowedDomains && asset.allowedDomains.length > 0) {
      let requestHost = '';
      try {
        requestHost = new URL(originHeader).hostname.toLowerCase();
      } catch {
        requestHost = '';
      }

      const hostMatch =
        requestHost.endsWith('.vercel.app') ||
        requestHost === 'localhost' ||
        requestHost === '127.0.0.1' ||
        asset.allowedDomains.some((d) => originHeader.includes(d) || requestHost.endsWith(d)) ||
        env.allowedOrigins.some((ao) => originHeader.startsWith(ao)) ||
        (env.frontendUrl && originHeader.startsWith(env.frontendUrl));

      if (!hostMatch && env.isProd) {
        throw new ApiError(403, 'Domain playback restriction prevented video load.');
      }
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length');

    // Check local media file first with Range header support
    if (asset.storageKey) {
      const localPath = StorageService.resolveLocalMediaPath(asset.storageKey);
      if (localPath) {
        const stat = fs.statSync(localPath);
        const fileSize = stat.size;
        const range = req.headers.range;
        if (range) {
          const parts = range.replace(/bytes=/, '').split('-');
          const start = Math.max(0, parseInt(parts[0], 10) || 0);
          const requestedEnd = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 2 * 1024 * 1024, fileSize - 1);
          const end = Math.min(fileSize - 1, Math.max(start, requestedEnd));
          res.status(206).set({
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(end - start + 1),
            'Content-Type': asset.mimeType || 'video/mp4'
          });
          fs.createReadStream(localPath, { start, end }).pipe(res);
          return;
        }
        res.status(200).set({
          'Accept-Ranges': 'bytes',
          'Content-Length': String(fileSize),
          'Content-Type': asset.mimeType || 'video/mp4'
        });
        fs.createReadStream(localPath).pipe(res);
        return;
      }
    }

    if (!asset.privateSourceUrl || asset.privateSourceUrl.startsWith('local://')) {
      throw new ApiError(
        404,
        'Uploaded video file is unavailable on server storage. Re-upload or link a YouTube/CDN URL.'
      );
    }

    // Stream remote signed or private media via backend pipe so permanent source URL stays hidden
    const signedUrl = StorageService.signProviderStream(asset.privateSourceUrl);
    const upstreamHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (compatible; RISNextGenLMS/2.0)',
      Accept: 'video/*,application/octet-stream,*/*'
    };
    if (req.headers.range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range).trim());
      if (match) {
        const start = parseInt(match[1], 10) || 0;
        // Bound open-ended range requests to 2MB chunks so serverless/proxy hops never time out
        const end = match[2] ? parseInt(match[2], 10) : start + 2 * 1024 * 1024 - 1;
        upstreamHeaders['Range'] = `bytes=${start}-${end}`;
      } else {
        upstreamHeaders['Range'] = String(req.headers.range);
      }
    }

    let upstream: globalThis.Response;
    try {
      upstream = await fetch(signedUrl, { headers: upstreamHeaders, redirect: 'follow' });
    } catch {
      throw new ApiError(502, 'Unable to reach remote video media server.');
    }
    if (!upstream.ok && upstream.status !== 206) {
      throw new ApiError(502, 'Unable to stream video recording from upstream storage.');
    }

    res.status(upstream.status);
    ['content-type', 'content-length', 'content-range', 'accept-ranges'].forEach((h) => {
      const val = upstream.headers.get(h);
      if (val) res.setHeader(h, val);
    });
    if (!upstream.headers.get('accept-ranges')) {
      res.setHeader('Accept-Ranges', 'bytes');
    }

    if (upstream.body) {
      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done || req.destroyed) break;
          res.write(Buffer.from(value));
        }
      } catch {
        // Ignore aborted socket read
      } finally {
        if (!res.writableEnded) res.end();
      }
    } else {
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.end(buf);
    }
  }),

  // Student: Save watch position, active learning seconds, completion status & notes
  saveLessonProgress: asyncHandler(async (req: Request, res: Response) => {
    const { lessonId } = req.params;
    const { lastPositionSeconds, watchedDeltaSeconds, isCompleted, personalNotes } = req.body;

    const lesson = await LessonModel.findById(lessonId).lean();
    if (!lesson) throw new ApiError(404, 'Lesson not found.');

    const enrollment = await EnrollmentModel.findOne({
      student: req.user!.id,
      course: lesson.course,
      status: { $in: ['active', 'completed'] }
    });
    if (!enrollment && req.user!.role === 'Student') {
      throw new ApiError(403, 'Course enrollment required.');
    }

    let progress = await LessonProgressModel.findOne({
      student: req.user!.id,
      lesson: lesson._id
    });

    if (!progress) {
      progress = new LessonProgressModel({
        student: req.user!.id,
        course: lesson.course,
        lesson: lesson._id,
        enrollment: enrollment?._id || lesson.course,
        durationSeconds: lesson.durationSeconds
      });
    }

    if (lastPositionSeconds !== undefined) {
      progress.lastPositionSeconds = Math.max(0, lastPositionSeconds);
    }
    if (watchedDeltaSeconds !== undefined && watchedDeltaSeconds > 0) {
      progress.watchedSeconds = (progress.watchedSeconds || 0) + watchedDeltaSeconds;
    }
    if (personalNotes !== undefined) {
      progress.personalNotes = personalNotes;
    }
    if (isCompleted !== undefined) {
      progress.isCompleted = isCompleted;
      progress.completedAt = isCompleted ? new Date() : undefined;
    }
    progress.lastWatchedAt = new Date();
    await progress.save();

    const updatedEnrollment = await recalculateEnrollmentProgress(
      req.user!.id,
      String(lesson.course)
    );

    res.json({
      success: true,
      progress,
      enrollmentProgressPercent: updatedEnrollment?.progressPercent ?? 0
    });
  }),

  // Admin CRUD for Modules
  listModules: asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.courseId) filter.course = req.query.courseId;
    const items = await ModuleModel.find(filter)
      .populate('course', 'title slug')
      .sort({ course: 1, order: 1 })
      .lean();
    res.json({ success: true, items });
  }),

  createModule: asyncHandler(async (req: Request, res: Response) => {
    const mod = await ModuleModel.create(req.body);
    await recountCourseStructure(String(mod.course));
    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'MODULE_CREATE',
      resourceType: 'Module',
      resourceId: String(mod._id)
    });
    res.status(201).json({ success: true, module: mod });
  }),

  updateModule: asyncHandler(async (req: Request, res: Response) => {
    const mod = await ModuleModel.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true }
    );
    if (!mod) throw new ApiError(404, 'Module not found.');
    await recountCourseStructure(String(mod.course));
    res.json({ success: true, module: mod });
  }),

  deleteModule: asyncHandler(async (req: Request, res: Response) => {
    const mod = await ModuleModel.findByIdAndDelete(req.params.id).lean();
    if (!mod) throw new ApiError(404, 'Module not found.');
    await LessonModel.deleteMany({ module: req.params.id });
    await recountCourseStructure(String(mod.course));
    res.json({ success: true, message: 'Module deleted.' });
  }),

  // Admin CRUD for Lessons
  listLessons: asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.courseId) filter.course = req.query.courseId;
    if (req.query.moduleId) filter.module = req.query.moduleId;
    const items = await LessonModel.find(filter)
      .populate('course', 'title')
      .populate('module', 'title order')
      .populate('videoAsset', 'title durationLabel')
      .sort({ order: 1 })
      .lean();
    res.json({ success: true, items });
  }),

  createLesson: asyncHandler(async (req: Request, res: Response) => {
    const lesson = await LessonModel.create(req.body);
    await recountCourseStructure(String(lesson.course));
    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'LESSON_CREATE',
      resourceType: 'Lesson',
      resourceId: String(lesson._id)
    });
    res.status(201).json({ success: true, lesson });
  }),

  updateLesson: asyncHandler(async (req: Request, res: Response) => {
    const lesson = await LessonModel.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true }
    );
    if (!lesson) throw new ApiError(404, 'Lesson not found.');
    await recountCourseStructure(String(lesson.course));
    res.json({ success: true, lesson });
  }),

  deleteLesson: asyncHandler(async (req: Request, res: Response) => {
    const lesson = await LessonModel.findByIdAndDelete(req.params.id).lean();
    if (!lesson) throw new ApiError(404, 'Lesson not found.');
    await recountCourseStructure(String(lesson.course));
    res.json({ success: true, message: 'Lesson deleted.' });
  }),

  // Admin CRUD for VideoAssets
  listVideoAssets: asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.courseId) filter.course = req.query.courseId;
    const items = await VideoAssetModel.find(filter)
      .populate('course', 'title')
      .populate('module', 'title')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, items });
  }),

  uploadVideoFile: asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new ApiError(400, 'Please select a video file (.mp4, .webm, .mov, .m4v, .ogg) to upload.');
    }
    const storageKey = `videos/${req.file.filename}`;
    res.status(201).json({
      success: true,
      storageKey,
      privateSourceUrl: `local://${storageKey}`,
      filename: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size
    });
  }),

  uploadResourceFile: asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new ApiError(400, 'Please select a resource file (.pdf, .doc, .docx, .zip, .txt) to upload.');
    }
    const sizeKb = req.file.size / 1024;
    const fileSizeLabel =
      sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(sizeKb))} KB`;
    res.status(201).json({
      success: true,
      filename: req.file.originalname,
      fileUrl: `/api/lessons/resource-file/${encodeURIComponent(req.file.filename)}`,
      fileSizeLabel
    });
  }),

  serveResourceFile: asyncHandler(async (req: Request, res: Response) => {
    ensureMediaDirectories();
    const safeName = path.basename(String(req.params.filename || ''));
    const fullPath = path.join(LOCAL_RESOURCE_DIR, safeName);
    if (!fullPath.startsWith(LOCAL_RESOURCE_DIR) || !fs.existsSync(fullPath)) {
      throw new ApiError(404, 'Resource file not found.');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.sendFile(fullPath);
  }),

  downloadLessonResource: asyncHandler(async (req: Request, res: Response) => {
    const lessonId = String(req.params.lessonId || '');
    const idx = Number(req.params.index);
    const lesson = await LessonModel.findById(lessonId).populate('course', 'title slug').lean();
    if (!lesson) throw new ApiError(404, 'Lesson not found.');

    const isAdmin = req.user!.role === 'Admin' || req.user!.role === 'SuperAdmin';
    if (!lesson.isFreePreview && !isAdmin) {
      const enrollment = await EnrollmentModel.findOne({
        student: req.user!.id,
        course: (lesson.course as any)._id || lesson.course,
        status: { $in: ['active', 'completed'] }
      }).lean();
      if (!enrollment) {
        throw new ApiError(403, 'Active course enrollment required to access lesson resources.');
      }
    }

    const resource = Array.isArray(lesson.resources) ? lesson.resources[idx] : undefined;
    if (!resource) {
      throw new ApiError(404, 'Requested resource not found on this lesson.');
    }

    if (resource.fileUrl.startsWith('/api/lessons/resource-file/')) {
      const safeName = path.basename(decodeURIComponent(resource.fileUrl.split('/').pop() || ''));
      const fullPath = path.join(LOCAL_RESOURCE_DIR, safeName);
      if (fullPath.startsWith(LOCAL_RESOURCE_DIR) && fs.existsSync(fullPath)) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Disposition', `attachment; filename="${resource.title || safeName}"`);
        res.sendFile(fullPath);
        return;
      }
    }

    if (resource.fileUrl.startsWith('http://') || resource.fileUrl.startsWith('https://')) {
      res.redirect(resource.fileUrl);
      return;
    }

    // Seeded or placeholder handout: generate clean valid PDF study guide on the fly
    const courseTitle = (lesson.course as any)?.title || 'RIS NextGen Cohort';
    const pdfBuffer = StorageService.buildFallbackStudyGuidePdf(
      lesson.title,
      courseTitle,
      lesson.notesContent || 'Session slides & lab reference.'
    );
    const filename = (resource.title || 'study-guide.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename.endsWith('.pdf') ? filename : `${filename}.pdf`}"`);
    res.send(pdfBuffer);
  }),

  createVideoAsset: asyncHandler(async (req: Request, res: Response) => {
    const { sourceType, youtubeUrl, storageKey, privateSourceUrl } = req.body;
    let resolvedType = sourceType || (storageKey ? 'upload' : 'external');
    let youtubeVideoId: string | undefined;
    let finalPrivateUrl = privateSourceUrl?.trim();

    if (resolvedType === 'youtube') {
      const rawYt = youtubeUrl || privateSourceUrl || '';
      const id = extractYouTubeVideoId(rawYt);
      if (!id) {
        throw new ApiError(400, 'Please enter a valid YouTube video URL.');
      }
      youtubeVideoId = id;
      finalPrivateUrl = `https://www.youtube-nocookie.com/embed/${id}`;
    } else if (!storageKey && !finalPrivateUrl) {
      throw new ApiError(400, 'Please upload a video file or provide a media stream URL.');
    } else if (storageKey) {
      resolvedType = 'upload';
      finalPrivateUrl = finalPrivateUrl || `local://${storageKey}`;
    }

    const asset = await VideoAssetModel.create({
      ...req.body,
      sourceType: resolvedType,
      provider: resolvedType === 'youtube' ? 'youtube' : req.body.provider || 'local_stream',
      youtubeVideoId,
      privateSourceUrl: finalPrivateUrl,
      uploadedBy: req.user!.id
    });
    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'VIDEO_ASSET_CREATE',
      resourceType: 'VideoAsset',
      resourceId: String(asset._id)
    });
    const safeAsset = await VideoAssetModel.findById(asset._id).lean();
    res.status(201).json({ success: true, videoAsset: safeAsset });
  }),

  updateVideoAsset: asyncHandler(async (req: Request, res: Response) => {
    const asset = await VideoAssetModel.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true }
    ).lean();
    if (!asset) throw new ApiError(404, 'Video asset not found.');
    res.json({ success: true, videoAsset: asset });
  }),

  deleteVideoAsset: asyncHandler(async (req: Request, res: Response) => {
    const removed = await VideoAssetModel.findByIdAndDelete(req.params.id)
      .select('+storageKey')
      .lean();
    if (!removed) throw new ApiError(404, 'Video asset not found.');
    StorageService.deleteLocalMedia(removed.storageKey);
    res.json({ success: true, message: 'Video asset removed.' });
  })
};
