import mongoose, { Document, Schema, Types } from 'mongoose';

export type VideoSourceType = 'youtube' | 'upload' | 'external';

export interface IVideoAsset extends Document {
  title: string;
  course: Types.ObjectId;
  module?: Types.ObjectId;
  lesson?: Types.ObjectId;
  sourceType: VideoSourceType;
  provider: 'local_stream' | 'youtube' | 's3' | 'cloudinary' | 'mux';
  youtubeVideoId?: string;
  storageKey?: string;
  privateSourceUrl?: string;
  thumbnailUrl?: string;
  durationSeconds: number;
  durationLabel: string;
  mimeType: string;
  speakerName?: string;
  recordedDateLabel?: string;
  watermarkEnabled: boolean;
  allowedDomains: string[];
  uploadedBy?: Types.ObjectId;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const videoAssetSchema = new Schema<IVideoAsset>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    module: { type: Schema.Types.ObjectId, ref: 'Module' },
    lesson: { type: Schema.Types.ObjectId, ref: 'Lesson' },
    sourceType: {
      type: String,
      enum: ['youtube', 'upload', 'external'],
      default: 'external',
      index: true
    },
    provider: {
      type: String,
      enum: ['local_stream', 'youtube', 's3', 'cloudinary', 'mux'],
      default: 'local_stream'
    },
    youtubeVideoId: { type: String, select: false, trim: true },
    storageKey: { type: String, select: false, trim: true },
    privateSourceUrl: { type: String, select: false, trim: true },
    thumbnailUrl: { type: String, trim: true },
    durationSeconds: { type: Number, default: 0, min: 0 },
    durationLabel: { type: String, default: '45 mins', trim: true },
    mimeType: { type: String, default: 'video/mp4', trim: true },
    speakerName: { type: String, trim: true },
    recordedDateLabel: { type: String, trim: true },
    watermarkEnabled: { type: Boolean, default: true },
    allowedDomains: {
      type: [String],
      default: [
        'localhost',
        '127.0.0.1',
        'frontend-risnextgen.vercel.app',
        'ris-next-gen.vercel.app',
        'risnextgen.com'
      ]
    },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    isActive: { type: Boolean, default: true, index: true }
  },
  { timestamps: true, collection: 'videoAssets' }
);

videoAssetSchema.index({ course: 1, isActive: 1 });

export const VideoAssetModel = mongoose.model<IVideoAsset>('VideoAsset', videoAssetSchema);
