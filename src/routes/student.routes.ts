import { Router } from 'express';
import { StudentController } from '../controllers/student.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/dashboard', requireAuth, StudentController.getDashboardOverview);
router.get(
  '/',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  StudentController.listStudents
);
router.get(
  '/:id/detail',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  StudentController.getStudentDetail
);
router.post(
  '/:id/notify',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  StudentController.notifyStudent
);
router.patch(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  StudentController.updateStudent
);
router.patch(
  '/:id/suspend',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  StudentController.toggleSuspendStudent
);

export default router;
