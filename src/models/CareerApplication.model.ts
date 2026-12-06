import mongoose, { Document, Schema } from 'mongoose';

export interface ICareerApplication extends Document {
  applicationCode: string;
  opportunity: 'Tutor' | 'Technical Mentor' | 'Career Guidance Expert';
  fullName: string;
  email: string;
  phone: string;
  expertise: string;
  experience: string;
  linkedin: string;
  resumeName: string;
  introduction: string;
  status: 'Submitted' | 'Under Review' | 'Interview Scheduled' | 'Accepted' | 'Archived';
  createdAt: Date;
  updatedAt: Date;
}

const careerApplicationSchema = new Schema<ICareerApplication>(
  {
    applicationCode: { type: String, required: true, unique: true, trim: true },
    opportunity: {
      type: String,
      enum: ['Tutor', 'Technical Mentor', 'Career Guidance Expert'],
      required: true,
      index: true
    },
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    expertise: { type: String, required: true, trim: true },
    experience: { type: String, required: true, trim: true },
    linkedin: { type: String, required: true, trim: true },
    resumeName: { type: String, required: true, trim: true },
    introduction: { type: String, required: true, trim: true, maxlength: 4000 },
    status: {
      type: String,
      enum: ['Submitted', 'Under Review', 'Interview Scheduled', 'Accepted', 'Archived'],
      default: 'Under Review',
      index: true
    }
  },
  { timestamps: true, collection: 'careerApplications' }
);

careerApplicationSchema.index({ createdAt: -1 });

export const CareerApplicationModel = mongoose.model<ICareerApplication>(
  'CareerApplication',
  careerApplicationSchema
);
