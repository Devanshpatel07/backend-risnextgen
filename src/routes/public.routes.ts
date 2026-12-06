import { Router } from 'express';
import { PublicController } from '../controllers/public.controller.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { careerApplicationSchema, contactInquirySchema } from '../validators/lms.validator.js';

const router = Router();

router.get('/overview', PublicController.getHomeOverview);
router.get('/categories', PublicController.listCategories);
router.get('/mentors', PublicController.listMentors);
router.post('/validate-email', PublicController.validateEmail);
router.post('/contact', validateBody(contactInquirySchema), PublicController.submitContactInquiry);
router.post(
  '/careers/apply',
  validateBody(careerApplicationSchema),
  PublicController.submitCareerApplication
);
router.get('/careers/applications', PublicController.listCareerApplications);

export default router;
