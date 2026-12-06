import mongoose, { Document, Schema, Types } from 'mongoose';

export type EnrollmentStatus = 'active' | 'pending' | 'completed' | 'cancelled' | 'suspended';

export interface IEnrollment extends Document {
  student: Types.ObjectId;
  course: Types.ObjectId;
  reservationId?: string;
  batchId: string;
  batchLabel: string;
  batchDate: string;
  paymentOption: 'emi' | 'full' | 'admin_granted';
  payment?: Types.ObjectId;
  status: EnrollmentStatus;
  progressPercent: number;
  completedLessonsCount: number;
  totalLearningSeconds: number;
  lastAccessedLesson?: Types.ObjectId;
  enrolledAt: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const enrollmentSchema = new Schema<IEnrollment>(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    reservationId: { type: String, unique: true, sparse: true, trim: true },
    batchId: { type: String, required: true, default: 'batch-1', trim: true },
    batchLabel: { type: String, required: true, default: 'Batch 1', trim: true },
    batchDate: { type: String, required: true, default: '21 November 2026', trim: true },
    paymentOption: {
      type: String,
      enum: ['emi', 'full', 'admin_granted'],
      default: 'emi'
    },
    payment: { type: Schema.Types.ObjectId, ref: 'Payment' },
    status: {
      type: String,
      enum: ['active', 'pending', 'completed', 'cancelled', 'suspended'],
      default: 'active',
      index: true
    },
    progressPercent: { type: Number, default: 0, min: 0, max: 100 },
    completedLessonsCount: { type: Number, default: 0, min: 0 },
    totalLearningSeconds: { type: Number, default: 0, min: 0 },
    lastAccessedLesson: { type: Schema.Types.ObjectId, ref: 'Lesson' },
    enrolledAt: { type: Date, default: Date.now },
    completedAt: { type: Date }
  },
  { timestamps: true, collection: 'enrollments' }
);

enrollmentSchema.index({ student: 1, course: 1 }, { unique: true });
enrollmentSchema.index({ batchId: 1, status: 1 });
enrollmentSchema.index({ status: 1, enrolledAt: -1 });

export const EnrollmentModel = mongoose.model<IEnrollment>('Enrollment', enrollmentSchema);
