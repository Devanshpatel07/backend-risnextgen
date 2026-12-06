import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IBatch extends Document {
  course: Types.ObjectId;
  batchId: string;
  label: string;
  startDate: string;
  endDate?: string;
  timing: string;
  mode: string;
  seatsLimit: number;
  enrolledCount: number;
  isOpen: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const batchSchema = new Schema<IBatch>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    batchId: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true, maxlength: 80 },
    startDate: { type: String, required: true, trim: true, maxlength: 80 },
    endDate: { type: String, trim: true, maxlength: 80 },
    timing: { type: String, default: '6:00 PM IST (Online Live)', trim: true },
    mode: { type: String, default: 'Online', trim: true },
    seatsLimit: { type: Number, default: 40, min: 1 },
    enrolledCount: { type: Number, default: 0, min: 0 },
    isOpen: { type: Boolean, default: true, index: true }
  },
  { timestamps: true, collection: 'batches' }
);

batchSchema.index({ course: 1, batchId: 1 }, { unique: true });

export const BatchModel = mongoose.model<IBatch>('Batch', batchSchema);
