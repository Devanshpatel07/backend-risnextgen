import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IAttendance extends Document {
  liveSession: Types.ObjectId;
  course: Types.ObjectId;
  student: Types.ObjectId;
  status: 'present' | 'absent' | 'late' | 'excused';
  joinedAt?: Date;
  remarks?: string;
  markedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceSchema = new Schema<IAttendance>(
  {
    liveSession: { type: Schema.Types.ObjectId, ref: 'LiveSession', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: {
      type: String,
      enum: ['present', 'absent', 'late', 'excused'],
      default: 'present'
    },
    joinedAt: { type: Date },
    remarks: { type: String, trim: true, maxlength: 400 },
    markedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true, collection: 'attendance' }
);

attendanceSchema.index({ liveSession: 1, student: 1 }, { unique: true });
attendanceSchema.index({ course: 1, student: 1 });

export const AttendanceModel = mongoose.model<IAttendance>('Attendance', attendanceSchema);
