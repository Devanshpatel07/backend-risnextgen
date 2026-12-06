import { Router } from 'express';
import { AdminCourseController } from '../controllers/adminCourse.controller.js';
import { validateBody } from '../middleware/validate.middleware.js';
import {
  createAnnouncementSchema,
  createAssignmentSchema,
  createBatchSchema,
  createLessonSchema,
  createLiveSessionSchema,
  createModuleSchema,
  createQuizSchema,
  createVideoAssetSchema,
  markAttendanceSchema,
  reorderIdsSchema,
  updateAnnouncementSchema,
  updateBatchSchema
} from '../validators/admin.validator.js';
import { updateCourseSchema } from '../validators/course.validator.js';
import { reviewSubmissionSchema } from '../validators/lms.validator.js';

const router = Router();

// Course list + Overview
router.get('/', AdminCourseController.listCoursesWithStats);
router.get('/:courseId', AdminCourseController.getCourseOverview);
router.patch('/:courseId', validateBody(updateCourseSchema), AdminCourseController.updateCourseOverview);

// Curriculum (Modules + Lessons + Ordering)
router.get('/:courseId/curriculum', AdminCourseController.getCourseCurriculum);
router.post('/:courseId/modules', validateBody(createModuleSchema), AdminCourseController.createModule);
router.patch('/:courseId/modules/reorder', validateBody(reorderIdsSchema), AdminCourseController.reorderModules);
router.patch('/:courseId/modules/:moduleId', AdminCourseController.updateModule);
router.delete('/:courseId/modules/:moduleId', AdminCourseController.deleteModule);

router.post('/:courseId/lessons', validateBody(createLessonSchema), AdminCourseController.createLesson);
router.patch('/:courseId/lessons/reorder', validateBody(reorderIdsSchema), AdminCourseController.reorderLessons);
router.patch('/:courseId/lessons/:lessonId', AdminCourseController.updateLesson);
router.delete('/:courseId/lessons/:lessonId', AdminCourseController.deleteLesson);

// Videos (YouTube / Upload / External)
router.get('/:courseId/videos', AdminCourseController.listCourseVideos);
router.post('/:courseId/videos', validateBody(createVideoAssetSchema), AdminCourseController.createCourseVideo);
router.patch('/:courseId/videos/:videoId', AdminCourseController.updateCourseVideo);
router.delete('/:courseId/videos/:videoId', AdminCourseController.deleteCourseVideo);

// Batches
router.get('/:courseId/batches', AdminCourseController.listCourseBatches);
router.post('/:courseId/batches', validateBody(createBatchSchema), AdminCourseController.createCourseBatch);
router.patch('/:courseId/batches/:batchId', validateBody(updateBatchSchema), AdminCourseController.updateCourseBatch);
router.delete('/:courseId/batches/:batchId', AdminCourseController.deleteCourseBatch);

// Students enrolled in course
router.get('/:courseId/students', AdminCourseController.listCourseStudents);
router.post('/:courseId/students', AdminCourseController.addCourseStudent);
router.delete('/:courseId/students/:enrollmentId', AdminCourseController.removeCourseStudent);

// Assignments & Submissions
router.get('/:courseId/assignments', AdminCourseController.listCourseAssignments);
router.post('/:courseId/assignments', validateBody(createAssignmentSchema), AdminCourseController.createCourseAssignment);
router.delete('/:courseId/assignments/:assignmentId', AdminCourseController.deleteCourseAssignment);
router.patch(
  '/:courseId/submissions/:submissionId/review',
  validateBody(reviewSubmissionSchema),
  AdminCourseController.reviewCourseSubmission
);

// Quizzes
router.get('/:courseId/quizzes', AdminCourseController.listCourseQuizzes);
router.post('/:courseId/quizzes', validateBody(createQuizSchema), AdminCourseController.createCourseQuiz);
router.delete('/:courseId/quizzes/:quizId', AdminCourseController.deleteCourseQuiz);

// Live Sessions & Attendance
router.get('/:courseId/sessions', AdminCourseController.listCourseSessions);
router.post('/:courseId/sessions', validateBody(createLiveSessionSchema), AdminCourseController.createCourseSession);
router.patch('/:courseId/sessions/:sessionId', AdminCourseController.updateCourseSession);
router.delete('/:courseId/sessions/:sessionId', AdminCourseController.deleteCourseSession);

router.get('/:courseId/sessions/:sessionId/attendance', AdminCourseController.getCourseSessionAttendance);
router.post(
  '/:courseId/sessions/:sessionId/attendance',
  validateBody(markAttendanceSchema),
  AdminCourseController.markCourseSessionAttendance
);

// Certificates
router.get('/:courseId/certificates', AdminCourseController.listCourseCertificates);
router.post('/:courseId/certificates/issue', AdminCourseController.issueCourseCertificate);
router.patch('/:courseId/certificates/:certId/revoke', AdminCourseController.revokeCourseCertificate);

// Course Announcements
router.get('/:courseId/announcements', AdminCourseController.listCourseAnnouncements);
router.post(
  '/:courseId/announcements',
  validateBody(createAnnouncementSchema),
  AdminCourseController.createCourseAnnouncement
);
router.patch(
  '/:courseId/announcements/:annId',
  validateBody(updateAnnouncementSchema),
  AdminCourseController.updateCourseAnnouncement
);
router.delete('/:courseId/announcements/:annId', AdminCourseController.deleteCourseAnnouncement);

export default router;
