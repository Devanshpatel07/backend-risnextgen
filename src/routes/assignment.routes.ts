import { Router } from 'express';
import { AssignmentController } from '../controllers/assignment.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { reviewSubmissionSchema, submitAssignmentSchema } from '../validators/lms.validator.js';
import { createAssignmentSchema } from '../validators/admin.validator.js';

const router = Router();

router.get('/', requireAuth, AssignmentController.listAssignments);
router.post(
  '/',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(createAssignmentSchema),
  AssignmentController.createAssignment
);
router.patch(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  AssignmentController.updateAssignment
);
router.delete(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  AssignmentController.deleteAssignment
);

router.post(
  '/:id/submit',
  requireAuth,
  validateBody(submitAssignmentSchema),
  AssignmentController.submitAssignment
);
router.get(
  '/submissions/all',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  AssignmentController.listSubmissions
);
router.patch(
  '/submissions/:submissionId/review',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(reviewSubmissionSchema),
  AssignmentController.reviewSubmission
);

export default router;
