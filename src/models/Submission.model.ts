import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ISubmission extends Document {
  assignment: Types.ObjectId;
  course: Types.ObjectId;
  student: Types.ObjectId;
  submissionText?: string;
  repoOrLinkUrl?: string;
  attachmentName?: string;
  attachmentUrl?: string;
  status: 'submitted' | 'under_review' | 'graded' | 'resubmit_requested';
  score?: number;
  feedback?: string;
  gradedBy?: Types.ObjectId;
  submittedAt: Date;
  gradedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const submissionSchema = new Schema<ISubmission>(
  {
    assignment: { type: Schema.Types.ObjectId, ref: 'Assignment', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    submissionText: { type: String, trim: true, maxlength: 8000 },
    repoOrLinkUrl: { type: String, trim: true, maxlength: 500 },
    attachmentName: { type: String, trim: true },
    attachmentUrl: { type: String, trim: true },
    status: {
      type: String,
      enum: ['submitted', 'under_review', 'graded', 'resubmit_requested'],
      default: 'submitted',
      index: true
    },
    score: { type: Number, min: 0 },
    feedback: { type: String, trim: true, maxlength: 3000 },
    gradedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    submittedAt: { type: Date, default: Date.now },
    gradedAt: { type: Date }
  },
  { timestamps: true, collection: 'submissions' }
);

submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });
submissionSchema.index({ course: 1, status: 1 });

export const SubmissionModel = mongoose.model<ISubmission>('Submission', submissionSchema);
