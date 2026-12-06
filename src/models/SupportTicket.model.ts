import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ITicketMessage {
  senderRole: 'Student' | 'Admin' | 'SuperAdmin' | 'Guest';
  senderName: string;
  body: string;
  createdAt: Date;
}

export interface ISupportTicket extends Document {
  ticketCode: string;
  user?: Types.ObjectId;
  requesterName: string;
  requesterEmail: string;
  requesterPhone?: string;
  subject: string;
  category:
    | 'technical'
    | 'billing'
    | 'course'
    | 'live_session'
    | 'admission_callback'
    | 'general';
  course?: Types.ObjectId;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  messages: ITicketMessage[];
  assignedAdmin?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ticketMessageSchema = new Schema<ITicketMessage>(
  {
    senderRole: {
      type: String,
      enum: ['Student', 'Admin', 'SuperAdmin', 'Guest'],
      default: 'Student'
    },
    senderName: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true, maxlength: 4000 },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const supportTicketSchema = new Schema<ISupportTicket>(
  {
    ticketCode: { type: String, required: true, unique: true, trim: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    requesterName: { type: String, required: true, trim: true },
    requesterEmail: { type: String, required: true, lowercase: true, trim: true },
    requesterPhone: { type: String, trim: true },
    subject: { type: String, required: true, trim: true, maxlength: 220 },
    category: {
      type: String,
      enum: ['technical', 'billing', 'course', 'live_session', 'admission_callback', 'general'],
      default: 'general',
      index: true
    },
    course: { type: Schema.Types.ObjectId, ref: 'Course' },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium'
    },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'resolved', 'closed'],
      default: 'open',
      index: true
    },
    messages: { type: [ticketMessageSchema], default: [] },
    assignedAdmin: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true, collection: 'supportTickets' }
);

supportTicketSchema.index({ status: 1, priority: -1, createdAt: -1 });
supportTicketSchema.index({ user: 1, createdAt: -1 });

export const SupportTicketModel = mongoose.model<ISupportTicket>(
  'SupportTicket',
  supportTicketSchema
);
