import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { LessonController } from '../controllers/lesson.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { progressUpdateSchema } from '../validators/lms.validator.js';
import {
  createLessonSchema,
  createModuleSchema,
  createVideoAssetSchema
} from '../validators/admin.validator.js';
import {
  LOCAL_RESOURCE_DIR,
  LOCAL_VIDEO_DIR,
  ensureMediaDirectories
} from '../services/storage.service.js';
import { ApiError } from '../utils/ApiError.js';

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureMediaDirectories();
      cb(null, LOCAL_VIDEO_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.mp4').toLowerCase() || '.mp4';
      const base = path
        .basename(file.originalname || 'recording', ext)
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .slice(0, 48);
      cb(null, `${Date.now()}-${base}${ext}`);
    }
  }),
  limits: { fileSize: 250 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = new Set([
      'video/mp4',
      'video/webm',
      'video/quicktime',
      'video/x-m4v',
      'video/ogg'
    ]);
    if (!allowed.has(file.mimetype)) {
      cb(new ApiError(400, 'Unsupported video format. Upload MP4, WebM, MOV, M4V, or OGG.'));
      return;
    }
    cb(null, true);
  }
});

const resourceUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureMediaDirectories();
      cb(null, LOCAL_RESOURCE_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '.pdf').toLowerCase() || '.pdf';
      const base = path
        .basename(file.originalname || 'resource', ext)
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .slice(0, 48);
      cb(null, `${Date.now()}-${base}${ext}`);
    }
  }),
  limits: { fileSize: 25 * 1024 * 1024 }
});

const router = Router();

// Protected Video Stream endpoint (validates short-lived HMAC signed token)
router.get('/stream/:videoAssetId', LessonController.streamProtectedVideo);

// Student learning workspace & resource downloads
router.get('/resource-file/:filename', LessonController.serveResourceFile);
router.get('/:lessonId/resource/:index', requireAuth, LessonController.downloadLessonResource);
router.get('/course-workspace/:idOrSlug', requireAuth, LessonController.getCoursePlayerWorkspace);
router.get('/my-recordings', requireAuth, LessonController.getMyRecordings);
router.post('/:lessonId/playback-token', requireAuth, LessonController.authorizeVideoPlayback);
router.put(
  '/:lessonId/progress',
  requireAuth,
  validateBody(progressUpdateSchema),
  LessonController.saveLessonProgress
);

// Admin Modules, Lessons & Video Assets CRUD + Uploads
router.get(
  '/admin/modules',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LessonController.listModules
);
router.post(
  '/admin/modules',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(createModuleSchema),
  LessonController.createModule
);
router.patch(
  '/admin/modules/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LessonController.updateModule
);
router.delete(
  '/admin/modules/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LessonController.deleteModule
);

router.get(
  '/admin/lessons',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LessonController.listLessons
);
router.post(
  '/admin/lessons',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(createLessonSchema),
  LessonController.createLesson
);
router.post(
  '/admin/upload-resource',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  resourceUpload.single('file'),
  LessonController.uploadResourceFile
);
router.patch(
  '/admin/lessons/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LessonController.updateLesson
);
router.delete(
  '/admin/lessons/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LessonController.deleteLesson
);

router.get(
  '/admin/videos',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LessonController.listVideoAssets
);
router.post(
  '/admin/upload-video',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  videoUpload.single('video'),
  LessonController.uploadVideoFile
);
router.post(
  '/admin/videos',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(createVideoAssetSchema),
  LessonController.createVideoAsset
);
router.patch(
  '/admin/videos/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LessonController.updateVideoAsset
);
router.delete(
  '/admin/videos/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LessonController.deleteVideoAsset
);

export default router;
