import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ILiveSession extends Document {
  title: string;
  description?: string;
  course: Types.ObjectId;
  batchId: string;
  batchLabel: string;
  mentorName: string;
  scheduledAt: Date;
  durationMinutes: number;
  timingLabel: string;
  platform: 'Zoom' | 'Google Meet' | 'RIS Live Room';
  meetingUrl: string;
  meetingPasscode?: string;
  status: 'scheduled' | 'live' | 'completed' | 'cancelled';
  recordingAsset?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const liveSessionSchema = new Schema<ILiveSession>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1000 },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    batchId: { type: String, default: 'batch-1', trim: true },
    batchLabel: { type: String, default: 'Batch 1', trim: true },
    mentorName: { type: String, required: true, trim: true, default: 'RIS NextGen Lead Mentor' },
    scheduledAt: { type: Date, required: true, index: true },
    durationMinutes: { type: Number, default: 90, min: 15, max: 480 },
    timingLabel: { type: String, default: '6:00 PM IST', trim: true },
    platform: {
      type: String,
      enum: ['Zoom', 'Google Meet', 'RIS Live Room'],
      default: 'Zoom'
    },
    meetingUrl: { type: String, required: true, trim: true },
    meetingPasscode: { type: String, trim: true },
    status: {
      type: String,
      enum: ['scheduled', 'live', 'completed', 'cancelled'],
      default: 'scheduled',
      index: true
    },
    recordingAsset: { type: Schema.Types.ObjectId, ref: 'VideoAsset' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true, collection: 'liveSessions' }
);

liveSessionSchema.index({ course: 1, scheduledAt: 1 });
liveSessionSchema.index({ status: 1, scheduledAt: 1 });

export const LiveSessionModel = mongoose.model<ILiveSession>('LiveSession', liveSessionSchema);
