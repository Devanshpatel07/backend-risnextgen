import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IBatchOption {
  batchId: string;
  label: string;
  startDate: string;
  endDate?: string;
  timing: string;
  mode?: string;
  seatsLimit: number;
  isOpen: boolean;
}

export interface ICourse extends Document {
  title: string;
  slug: string;
  subtitle?: string;
  description: string;
  category: Types.ObjectId;
  categoryName: string;
  mentorName: string;
  mentorRole?: string;
  mentorPedigree?: string;
  mentorAvatar?: string;
  thumbnailUrl: string;
  duration: string;
  difficultyLevel: 'Beginner' | 'Intermediate' | 'Advanced' | 'All Levels';
  mode: string;
  liveTiming: string;
  scheduleType: string;
  price: number;
  oldPrice?: number;
  badge?: string;
  skills: string[];
  highlights: string[];
  outcomes: string[];
  isFeatured: boolean;
  isPublished: boolean;
  registrationOpen: boolean;
  registrationStatus: string;
  sequenceOrder: number;
  batches: IBatchOption[];
  totalModulesCount: number;
  totalLessonsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const batchSchema = new Schema<IBatchOption>(
  {
    batchId: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    startDate: { type: String, required: true, trim: true },
    endDate: { type: String, trim: true },
    timing: { type: String, default: '6:00 PM IST (Online Live)' },
    mode: { type: String, default: 'Online' },
    seatsLimit: { type: Number, default: 40, min: 1 },
    isOpen: { type: Boolean, default: true }
  },
  { _id: false }
);

const courseSchema = new Schema<ICourse>(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    subtitle: { type: String, trim: true, maxlength: 240 },
    description: { type: String, required: true, trim: true, maxlength: 2500 },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    categoryName: { type: String, required: true, trim: true, index: true },
    mentorName: { type: String, required: true, trim: true },
    mentorRole: { type: String, trim: true },
    mentorPedigree: { type: String, trim: true },
    mentorAvatar: { type: String, trim: true },
    thumbnailUrl: { type: String, required: true, trim: true },
    duration: { type: String, required: true, trim: true },
    difficultyLevel: {
      type: String,
      enum: ['Beginner', 'Intermediate', 'Advanced', 'All Levels'],
      default: 'Intermediate'
    },
    mode: { type: String, default: '100% Online Live (6:00 PM IST)' },
    liveTiming: { type: String, default: 'Live Sessions at 6:00 PM IST' },
    scheduleType: { type: String, default: 'Weekday Evening & Weekend Labs' },
    price: { type: Number, required: true, min: 0 },
    oldPrice: { type: Number, min: 0 },
    badge: { type: String, trim: true },
    skills: { type: [String], default: [] },
    highlights: { type: [String], default: [] },
    outcomes: { type: [String], default: [] },
    isFeatured: { type: Boolean, default: false, index: true },
    isPublished: { type: Boolean, default: true, index: true },
    registrationOpen: { type: Boolean, default: true },
    registrationStatus: { type: String, default: 'Registration Open' },
    sequenceOrder: { type: Number, default: 100 },
    batches: { type: [batchSchema], default: [] },
    totalModulesCount: { type: Number, default: 0 },
    totalLessonsCount: { type: Number, default: 0 }
  },
  { timestamps: true, collection: 'courses' }
);

courseSchema.index({ isPublished: 1, sequenceOrder: 1 });
courseSchema.index({ category: 1, isPublished: 1 });
courseSchema.index({ title: 'text', description: 'text', skills: 'text', categoryName: 'text' });

export const CourseModel = mongoose.model<ICourse>('Course', courseSchema);
