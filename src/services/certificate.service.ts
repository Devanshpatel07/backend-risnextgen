import crypto from 'crypto';
import { CertificateModel } from '../models/Certificate.model.js';
import { EnrollmentModel } from '../models/Enrollment.model.js';
import { UserModel } from '../models/User.model.js';
import { CourseModel } from '../models/Course.model.js';

export const CertificateService = {
  generateCertificateCode(): string {
    const year = new Date().getFullYear();
    const random = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `RIS-CERT-${year}-${random}`;
  },

  async issueCertificate(params: {
    studentId: string;
    courseId: string;
    issuedById?: string;
    completionPercent?: number;
  }) {
    const existing = await CertificateModel.findOne({
      student: params.studentId,
      course: params.courseId
    });
    if (existing) {
      if (existing.status === 'revoked') {
        existing.status = 'issued';
        existing.revokedReason = undefined;
        existing.issuedAt = new Date();
        await existing.save();
      }
      return existing;
    }

    const [student, course, enrollment] = await Promise.all([
      UserModel.findById(params.studentId).lean(),
      CourseModel.findById(params.courseId).lean(),
      EnrollmentModel.findOne({ student: params.studentId, course: params.courseId }).lean()
    ]);

    if (!student || !course) {
      throw new Error('Student or course not found for certificate issuance.');
    }

    return CertificateModel.create({
      certificateCode: this.generateCertificateCode(),
      student: student._id,
      course: course._id,
      enrollment: enrollment?._id,
      recipientName: student.fullName,
      courseTitle: course.title,
      completionPercent: params.completionPercent ?? enrollment?.progressPercent ?? 100,
      issuedAt: new Date(),
      status: 'issued',
      issuedBy: params.issuedById
    });
  }
};
