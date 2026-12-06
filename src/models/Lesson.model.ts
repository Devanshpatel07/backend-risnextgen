import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ILessonResource {
  title: string;
  fileUrl: string;
  fileType: 'pdf' | 'code' | 'doc' | 'link';
  fileSizeLabel?: string;
}

export interface ILesson extends Document {
  course: Types.ObjectId;
  module: Types.ObjectId;
  title: string;
  description?: string;
  order: number;
  durationSeconds: number;
  durationLabel: string;
  lessonType: 'recorded' | 'reading' | 'lab';
  videoAsset?: Types.ObjectId;
  resources: ILessonResource[];
  notesContent?: string;
  speakerName?: string;
  recordedDateLabel?: string;
  isFreePreview: boolean;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const lessonResourceSchema = new Schema<ILessonResource>(
  {
    title: { type: String, required: true, trim: true },
    fileUrl: { type: String, required: true, trim: true },
    fileType: { type: String, enum: ['pdf', 'code', 'doc', 'link'], default: 'pdf' },
    fileSizeLabel: { type: String, trim: true }
  },
  { _id: false }
);

const lessonSchema = new Schema<ILesson>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    module: { type: Schema.Types.ObjectId, ref: 'Module', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000 },
    order: { type: Number, required: true, min: 1 },
    durationSeconds: { type: Number, default: 0, min: 0 },
    durationLabel: { type: String, default: '45 mins' },
    lessonType: { type: String, enum: ['recorded', 'reading', 'lab'], default: 'recorded' },
    videoAsset: { type: Schema.Types.ObjectId, ref: 'VideoAsset' },
    resources: { type: [lessonResourceSchema], default: [] },
    notesContent: { type: String, trim: true, maxlength: 8000 },
    speakerName: { type: String, trim: true },
    recordedDateLabel: { type: String, trim: true },
    isFreePreview: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: true }
  },
  { timestamps: true, collection: 'lessons' }
);

lessonSchema.index({ course: 1, module: 1, order: 1 }, { unique: true });

export const LessonModel = mongoose.model<ILesson>('Lesson', lessonSchema);
