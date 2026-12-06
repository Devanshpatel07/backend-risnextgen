import { Request, Response } from 'express';
import { CertificateModel } from '../models/Certificate.model.js';
import { CertificateService } from '../services/certificate.service.js';
import { NotificationModel } from '../models/Notification.model.js';
import { recordAuditLog } from '../middleware/audit.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const CertificateController = {
  getMyCertificates: asyncHandler(async (req: Request, res: Response) => {
    const items = await CertificateModel.find({
      student: req.user!.id,
      status: 'issued'
    })
      .populate('course', 'title slug categoryName duration mentorName')
      .sort({ issuedAt: -1 })
      .lean();
    res.json({ success: true, items });
  }),

  verifyCertificateByCode: asyncHandler(async (req: Request, res: Response) => {
    const certificate = await CertificateModel.findOne({
      certificateCode: String(req.params.code).trim()
    })
      .populate('course', 'title duration categoryName mentorName')
      .lean();

    if (!certificate) {
      throw new ApiError(404, 'Certificate credential code not found.');
    }

    res.json({ success: true, certificate });
  }),

  listAllCertificates: asyncHandler(async (_req: Request, res: Response) => {
    const items = await CertificateModel.find()
      .populate('student', 'fullName email studentCode')
      .populate('course', 'title')
      .sort({ issuedAt: -1 })
      .lean();
    res.json({ success: true, items });
  }),

  issueManualCertificate: asyncHandler(async (req: Request, res: Response) => {
    const { studentId, courseId, completionPercent } = req.body;
    if (!studentId || !courseId) {
      throw new ApiError(400, 'studentId and courseId are required.');
    }

    const certificate = await CertificateService.issueCertificate({
      studentId,
      courseId,
      issuedById: req.user!.id,
      completionPercent
    });

    await NotificationModel.create({
      recipient: studentId,
      title: `Certificate Issued: ${certificate.courseTitle}`,
      message: `Your verified credential ${certificate.certificateCode} is now ready in your LMS Certificates tab.`,
      type: 'certificate',
      actionUrl: '/learn/certificates'
    });

    await recordAuditLog({
      req,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CERTIFICATE_ISSUE',
      resourceType: 'Certificate',
      resourceId: String(certificate._id),
      details: { certificateCode: certificate.certificateCode }
    });

    res.status(201).json({ success: true, certificate });
  }),

  revokeCertificate: asyncHandler(async (req: Request, res: Response) => {
    const cert = await CertificateModel.findByIdAndUpdate(
      req.params.id,
      { $set: { status: 'revoked', revokedReason: req.body.reason || 'Revoked by admin' } },
      { new: true }
    );
    if (!cert) throw new ApiError(404, 'Certificate not found.');
    res.json({ success: true, certificate: cert });
  })
};
