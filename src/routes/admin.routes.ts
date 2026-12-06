import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller.js';
import adminCourseRoutes from './adminCourse.routes.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';

const router = Router();

router.use(requireAuth, requireRoles('Admin', 'SuperAdmin'));

router.get('/analytics', AdminController.getDashboardAnalytics);
router.get('/reports', AdminController.getReports);

// Inline categories helper for course creation dropdown
router.get('/categories', AdminController.listCategories);
router.post('/categories', AdminController.createCategory);

// Course-scoped workspace APIs
router.use('/courses', adminCourseRoutes);

router.get('/settings', AdminController.getSettings);
router.put('/settings', AdminController.updateSettings);

router.get('/audit-logs', AdminController.listAuditLogs);
router.patch('/careers/:id/status', AdminController.updateCareerApplicationStatus);
router.get('/admins', AdminController.listAdmins);

export default router;
