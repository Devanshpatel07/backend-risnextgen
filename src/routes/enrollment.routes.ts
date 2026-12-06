import { Router } from 'express';
import { EnrollmentController } from '../controllers/enrollment.controller.js';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { enrollmentReservationSchema } from '../validators/lms.validator.js';

const router = Router();

router.post(
  '/reserve',
  optionalAuth,
  validateBody(enrollmentReservationSchema),
  EnrollmentController.reserveOrEnroll
);
router.get('/me', requireAuth, EnrollmentController.getMyEnrollments);
router.get(
  '/',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  EnrollmentController.listAllEnrollments
);
router.post(
  '/admin-grant',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  EnrollmentController.adminCreateEnrollment
);
router.patch(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  EnrollmentController.adminUpdateEnrollment
);
router.delete(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  EnrollmentController.adminDeleteEnrollment
);

export default router;
