import mongoose, { Document, Schema, Types } from 'mongoose';

export type NotificationType =
  | 'enrollment'
  | 'payment'
  | 'live_class'
  | 'assignment'
  | 'quiz'
  | 'certificate'
  | 'announcement'
  | 'support'
  | 'system';

export interface INotification extends Document {
  recipient: Types.ObjectId;
  title: string;
  message: string;
  type: NotificationType;
  actionUrl?: string;
  isRead: boolean;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    type: {
      type: String,
      enum: [
        'enrollment',
        'payment',
        'live_class',
        'assignment',
        'quiz',
        'certificate',
        'announcement',
        'support',
        'system'
      ],
      default: 'system'
    },
    actionUrl: { type: String, trim: true },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date }
  },
  { timestamps: true, collection: 'notifications' }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

export const NotificationModel = mongoose.model<INotification>(
  'Notification',
  notificationSchema
);
