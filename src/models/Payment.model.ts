import mongoose, { Document, Schema, Types } from 'mongoose';

export type PaymentStatus = 'pending' | 'paid' | 'captured' | 'failed' | 'refunded';

export interface IPayment extends Document {
  receiptCode: string;
  student?: Types.ObjectId;
  studentName: string;
  studentEmail: string;
  studentPhone: string;
  course: Types.ObjectId;
  courseTitle: string;
  batchId: string;
  batchLabel: string;
  batchDate: string;
  amount: number;
  currency: string;
  baseAmountInr?: number;
  countryCode?: string;
  countryName?: string;
  paymentMode: 'emi' | 'full' | 'manual' | 'razorpay';
  provider: 'razorpay' | 'reservation' | 'admin';
  gatewayName: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  status: PaymentStatus;
  paidAt?: Date;
  failureReason?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    receiptCode: { type: String, required: true, unique: true, trim: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    studentName: { type: String, required: true, trim: true },
    studentEmail: { type: String, required: true, lowercase: true, trim: true },
    studentPhone: { type: String, required: true, trim: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    courseTitle: { type: String, required: true, trim: true },
    batchId: { type: String, default: 'batch-1', trim: true },
    batchLabel: { type: String, default: 'Batch 1', trim: true },
    batchDate: { type: String, default: '21 November 2026', trim: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    baseAmountInr: { type: Number, min: 0 },
    countryCode: { type: String, trim: true, uppercase: true, maxlength: 8 },
    countryName: { type: String, trim: true, maxlength: 80 },
    paymentMode: {
      type: String,
      enum: ['emi', 'full', 'manual', 'razorpay'],
      default: 'emi'
    },
    provider: {
      type: String,
      enum: ['razorpay', 'reservation', 'admin'],
      default: 'razorpay'
    },
    gatewayName: { type: String, default: 'razorpay', trim: true },
    razorpayOrderId: { type: String, trim: true, sparse: true, index: true },
    razorpayPaymentId: { type: String, trim: true, sparse: true },
    razorpaySignature: { type: String, trim: true },
    status: {
      type: String,
      enum: ['pending', 'paid', 'captured', 'failed', 'refunded'],
      default: 'pending',
      index: true
    },
    paidAt: { type: Date },
    failureReason: { type: String, trim: true },
    notes: { type: String, trim: true }
  },
  { timestamps: true, collection: 'payments' }
);

paymentSchema.index({ student: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ batchId: 1, createdAt: -1 });

export const PaymentModel = mongoose.model<IPayment>('Payment', paymentSchema);
