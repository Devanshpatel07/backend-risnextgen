import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IQuestionOption {
  id: string;
  text: string;
}

export interface IQuestion extends Document {
  quiz: Types.ObjectId;
  prompt: string;
  options: IQuestionOption[];
  correctOptionId: string;
  explanation?: string;
  points: number;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const optionSchema = new Schema<IQuestionOption>(
  {
    id: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const questionSchema = new Schema<IQuestion>(
  {
    quiz: { type: Schema.Types.ObjectId, ref: 'Quiz', required: true, index: true },
    prompt: { type: String, required: true, trim: true, maxlength: 1500 },
    options: {
      type: [optionSchema],
      required: true,
      validate: {
        validator: (val: IQuestionOption[]) => Array.isArray(val) && val.length >= 2,
        message: 'A question must have at least 2 options'
      }
    },
    correctOptionId: { type: String, required: true, select: false, trim: true },
    explanation: { type: String, trim: true, maxlength: 1200 },
    points: { type: Number, default: 1, min: 1 },
    order: { type: Number, default: 1, min: 1 }
  },
  { timestamps: true, collection: 'questions' }
);

questionSchema.index({ quiz: 1, order: 1 });

export const QuestionModel = mongoose.model<IQuestion>('Question', questionSchema);
