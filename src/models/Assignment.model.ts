import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IAssignment extends Document {
  course: Types.ObjectId;
  module?: Types.ObjectId;
  title: string;
  description: string;
  instructions?: string;
  maxScore: number;
  dueDate: Date;
  attachmentUrl?: string;
  isPublished: boolean;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const assignmentSchema = new Schema<IAssignment>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    module: { type: Schema.Types.ObjectId, ref: 'Module' },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    instructions: { type: String, trim: true, maxlength: 4000 },
    maxScore: { type: Number, default: 100, min: 1 },
    dueDate: { type: Date, required: true, index: true },
    attachmentUrl: { type: String, trim: true },
    isPublished: { type: Boolean, default: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true, collection: 'assignments' }
);

assignmentSchema.index({ course: 1, dueDate: 1 });

export const AssignmentModel = mongoose.model<IAssignment>('Assignment', assignmentSchema);
