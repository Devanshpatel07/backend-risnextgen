import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ICertificate extends Document {
  certificateCode: string;
  student: Types.ObjectId;
  course: Types.ObjectId;
  enrollment?: Types.ObjectId;
  recipientName: string;
  courseTitle: string;
  completionPercent: number;
  issuedAt: Date;
  status: 'issued' | 'revoked';
  issuedBy?: Types.ObjectId;
  revokedReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const certificateSchema = new Schema<ICertificate>(
  {
    certificateCode: { type: String, required: true, unique: true, trim: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    enrollment: { type: Schema.Types.ObjectId, ref: 'Enrollment' },
    recipientName: { type: String, required: true, trim: true },
    courseTitle: { type: String, required: true, trim: true },
    completionPercent: { type: Number, default: 100, min: 0, max: 100 },
    issuedAt: { type: Date, default: Date.now },
    status: { type: String, enum: ['issued', 'revoked'], default: 'issued', index: true },
    issuedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    revokedReason: { type: String, trim: true }
  },
  { timestamps: true, collection: 'certificates' }
);

certificateSchema.index({ student: 1, course: 1 }, { unique: true });

export const CertificateModel = mongoose.model<ICertificate>('Certificate', certificateSchema);
