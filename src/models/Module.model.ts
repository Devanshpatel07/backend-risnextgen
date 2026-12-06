import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IModule extends Document {
  course: Types.ObjectId;
  title: string;
  description?: string;
  order: number;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const moduleSchema = new Schema<IModule>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, trim: true, maxlength: 1000 },
    order: { type: Number, required: true, min: 1 },
    isPublished: { type: Boolean, default: true }
  },
  { timestamps: true, collection: 'modules' }
);

moduleSchema.index({ course: 1, order: 1 }, { unique: true });

export const ModuleModel = mongoose.model<IModule>('Module', moduleSchema);
