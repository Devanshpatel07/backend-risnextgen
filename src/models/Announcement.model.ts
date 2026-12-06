import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IAnnouncement extends Document {
  title: string;
  content: string;
  audience: 'all' | 'course' | 'admins';
  course?: Types.ObjectId;
  priority: 'info' | 'important' | 'urgent';
  isPinned: boolean;
  isPublished: boolean;
  publishedAt: Date;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const announcementSchema = new Schema<IAnnouncement>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    content: { type: String, required: true, trim: true, maxlength: 4000 },
    audience: {
      type: String,
      enum: ['all', 'course', 'admins'],
      default: 'all',
      index: true
    },
    course: { type: Schema.Types.ObjectId, ref: 'Course', index: true },
    priority: { type: String, enum: ['info', 'important', 'urgent'], default: 'info' },
    isPinned: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: true, index: true },
    publishedAt: { type: Date, default: Date.now },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true, collection: 'announcements' }
);

announcementSchema.index({ isPublished: 1, isPinned: -1, publishedAt: -1 });

export const AnnouncementModel = mongoose.model<IAnnouncement>(
  'Announcement',
  announcementSchema
);
