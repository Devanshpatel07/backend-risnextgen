import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IQuiz extends Document {
  course: Types.ObjectId;
  module?: Types.ObjectId;
  title: string;
  description?: string;
  timeLimitMinutes: number;
  passingPercentage: number;
  maxAttempts: number;
  questionsCount: number;
  isPublished: boolean;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const quizSchema = new Schema<IQuiz>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    module: { type: Schema.Types.ObjectId, ref: 'Module' },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1500 },
    timeLimitMinutes: { type: Number, default: 20, min: 1 },
    passingPercentage: { type: Number, default: 60, min: 1, max: 100 },
    maxAttempts: { type: Number, default: 3, min: 1 },
    questionsCount: { type: Number, default: 0, min: 0 },
    isPublished: { type: Boolean, default: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true, collection: 'quizzes' }
);

quizSchema.index({ course: 1, isPublished: 1 });

export const QuizModel = mongoose.model<IQuiz>('Quiz', quizSchema);
