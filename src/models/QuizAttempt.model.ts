import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IQuizAnswerRecord {
  question: Types.ObjectId;
  selectedOptionId: string;
  isCorrect: boolean;
  pointsAwarded: number;
}

export interface IQuizAttempt extends Document {
  quiz: Types.ObjectId;
  course: Types.ObjectId;
  student: Types.ObjectId;
  answers: IQuizAnswerRecord[];
  score: number;
  totalPoints: number;
  percentage: number;
  passed: boolean;
  durationSeconds: number;
  submittedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const quizAnswerSchema = new Schema<IQuizAnswerRecord>(
  {
    question: { type: Schema.Types.ObjectId, ref: 'Question', required: true },
    selectedOptionId: { type: String, required: true },
    isCorrect: { type: Boolean, required: true },
    pointsAwarded: { type: Number, default: 0 }
  },
  { _id: false }
);

const quizAttemptSchema = new Schema<IQuizAttempt>(
  {
    quiz: { type: Schema.Types.ObjectId, ref: 'Quiz', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    answers: { type: [quizAnswerSchema], default: [] },
    score: { type: Number, required: true, min: 0 },
    totalPoints: { type: Number, required: true, min: 0 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    passed: { type: Boolean, required: true },
    durationSeconds: { type: Number, default: 0, min: 0 },
    submittedAt: { type: Date, default: Date.now }
  },
  { timestamps: true, collection: 'quizAttempts' }
);

quizAttemptSchema.index({ quiz: 1, student: 1, createdAt: -1 });
quizAttemptSchema.index({ student: 1, course: 1 });

export const QuizAttemptModel = mongoose.model<IQuizAttempt>('QuizAttempt', quizAttemptSchema);
