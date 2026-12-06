import { Router } from 'express';
import { LiveSessionController } from '../controllers/liveSession.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { createLiveSessionSchema, markAttendanceSchema } from '../validators/admin.validator.js';

const router = Router();

router.get('/', requireAuth, LiveSessionController.listLiveSessions);
router.post(
  '/',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(createLiveSessionSchema),
  LiveSessionController.createLiveSession
);
router.patch(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LiveSessionController.updateLiveSession
);
router.delete(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LiveSessionController.deleteLiveSession
);

router.get(
  '/attendance/all',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LiveSessionController.listAllAttendance
);
router.get(
  '/:sessionId/attendance',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  LiveSessionController.getSessionAttendance
);
router.post(
  '/attendance',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(markAttendanceSchema),
  LiveSessionController.markAttendance
);

export default router;
