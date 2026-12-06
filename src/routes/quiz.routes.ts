import { Router } from 'express';
import { QuizController } from '../controllers/quiz.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { submitQuizAttemptSchema } from '../validators/lms.validator.js';
import { createQuizSchema } from '../validators/admin.validator.js';

const router = Router();

router.get('/', requireAuth, QuizController.listQuizzes);
router.get('/:id', requireAuth, QuizController.getQuizDetail);
router.post(
  '/',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  validateBody(createQuizSchema),
  QuizController.createQuiz
);
router.delete(
  '/:id',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  QuizController.deleteQuiz
);
router.post(
  '/:id/attempt',
  requireAuth,
  validateBody(submitQuizAttemptSchema),
  QuizController.submitQuizAttempt
);

export default router;
