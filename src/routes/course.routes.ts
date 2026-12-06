import { Router } from 'express';
import multer from 'multer';
import { CourseController } from '../controllers/course.controller.js';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { createCourseSchema, updateCourseSchema } from '../validators/course.validator.js';
import { ApiError } from '../utils/ApiError.js';

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif'
]);

const uploadCourseImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      cb(new ApiError(400, 'Only JPG, PNG, WebP, or GIF image files are supported.'));
      return;
    }
    cb(null, true);
  }
});

const router = Router();

router.get('/media/:id', CourseController.serveMediaAsset);
router.post(
  '/upload-image',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  uploadCourseImage.single('image'),
  CourseController.uploadCourseImage
);

router.get('/', optionalAuth, CourseController.listCourses);
router.get('/:idOrSlug', optionalAuth, CourseController.getCourseBySlugOrId);
router.post(
  '/',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(createCourseSchema),
  CourseController.createCourse
);
router.patch(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(updateCourseSchema),
  CourseController.updateCourse
);
router.delete(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  CourseController.deleteCourse
);

export default router;
