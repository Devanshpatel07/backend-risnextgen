import { Router } from 'express';
import { CertificateController } from '../controllers/certificate.controller.js';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/me', requireAuth, CertificateController.getMyCertificates);
router.get('/verify/:code', CertificateController.verifyCertificateByCode);
router.get(
  '/',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  CertificateController.listAllCertificates
);
router.post(
  '/issue',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  CertificateController.issueManualCertificate
);
router.patch(
  '/:id/revoke',
  requireAuth,
  requireRoles('Admin', 'SuperAdmin'),
  CertificateController.revokeCertificate
);

export default router;
