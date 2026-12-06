import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ILessonProgress extends Document {
  student: Types.ObjectId;
  course: Types.ObjectId;
  lesson: Types.ObjectId;
  enrollment: Types.ObjectId;
  watchedSeconds: number;
  lastPositionSeconds: number;
  durationSeconds: number;
  isCompleted: boolean;
  completedAt?: Date;
  personalNotes?: string;
  lastWatchedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const lessonProgressSchema = new Schema<ILessonProgress>(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    lesson: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true, index: true },
    enrollment: { type: Schema.Types.ObjectId, ref: 'Enrollment', required: true },
    watchedSeconds: { type: Number, default: 0, min: 0 },
    lastPositionSeconds: { type: Number, default: 0, min: 0 },
    durationSeconds: { type: Number, default: 0, min: 0 },
    isCompleted: { type: Boolean, default: false, index: true },
    completedAt: { type: Date },
    personalNotes: { type: String, trim: true, maxlength: 10000 },
    lastWatchedAt: { type: Date, default: Date.now }
  },
  { timestamps: true, collection: 'lessonProgress' }
);

lessonProgressSchema.index({ student: 1, lesson: 1 }, { unique: true });
lessonProgressSchema.index({ student: 1, course: 1 });

export const LessonProgressModel = mongoose.model<ILessonProgress>(
  'LessonProgress',
  lessonProgressSchema
);
