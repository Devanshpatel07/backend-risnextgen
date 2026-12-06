import { Router } from 'express';
import authRoutes from './auth.routes.js';
import courseRoutes from './course.routes.js';
import studentRoutes from './student.routes.js';
import enrollmentRoutes from './enrollment.routes.js';
import lessonRoutes from './lesson.routes.js';
import assignmentRoutes from './assignment.routes.js';
import quizRoutes from './quiz.routes.js';
import certificateRoutes from './certificate.routes.js';
import liveSessionRoutes from './liveSession.routes.js';
import paymentRoutes from './payment.routes.js';
import communicationRoutes from './communication.routes.js';
import publicRoutes from './public.routes.js';
import adminRoutes from './admin.routes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({
    success: true,
    service: 'RIS NextGen LMS Backend API',
    timestamp: new Date().toISOString()
  });
});

router.use('/auth', authRoutes);
router.use('/courses', courseRoutes);
router.use('/students', studentRoutes);
router.use('/enrollments', enrollmentRoutes);
router.use('/lessons', lessonRoutes);
router.use('/assignments', assignmentRoutes);
router.use('/quizzes', quizRoutes);
router.use('/certificates', certificateRoutes);
router.use('/live-sessions', liveSessionRoutes);
router.use('/payments', paymentRoutes);
router.use('/communications', communicationRoutes);
router.use('/public', publicRoutes);
router.use('/admin', adminRoutes);

export default router;
