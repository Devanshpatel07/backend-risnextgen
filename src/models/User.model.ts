import mongoose, { Document, Schema } from 'mongoose';

export type UserRole = 'Student' | 'Admin' | 'SuperAdmin';
export type UserStatus = 'active' | 'suspended' | 'pending';

export interface IUser extends Document {
  fullName: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  studentCode?: string;
  avatarUrl?: string;
  headline?: string;
  bio?: string;
  location?: string;
  expertise?: string;
  emailVerified: boolean;
  emailVerificationTokenHash?: string;
  emailVerificationExpires?: Date;
  emailVerificationOtpHash?: string;
  emailVerificationOtpExpires?: Date;
  passwordResetTokenHash?: string;
  passwordResetExpires?: Date;
  mfaEnabled: boolean;
  mfaSecret?: string;
  mfaEmailOtpHash?: string;
  mfaEmailOtpExpires?: Date;
  lastLoginAt?: Date;
  suspendedReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    },
    phone: { type: String, trim: true, maxlength: 30 },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ['Student', 'Admin', 'SuperAdmin'],
      default: 'Student',
      index: true
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'pending'],
      default: 'active',
      index: true
    },
    studentCode: { type: String, unique: true, sparse: true, trim: true },
    avatarUrl: { type: String, trim: true },
    headline: { type: String, trim: true, maxlength: 160 },
    bio: { type: String, trim: true, maxlength: 1000 },
    location: { type: String, trim: true, default: 'Remote / Online' },
    expertise: { type: String, trim: true },
    emailVerified: { type: Boolean, default: false },
    emailVerificationTokenHash: { type: String, select: false },
    emailVerificationExpires: { type: Date, select: false },
    emailVerificationOtpHash: { type: String, select: false },
    emailVerificationOtpExpires: { type: Date, select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    mfaEnabled: { type: Boolean, default: false },
    mfaSecret: { type: String, select: false },
    mfaEmailOtpHash: { type: String, select: false },
    mfaEmailOtpExpires: { type: Date, select: false },
    lastLoginAt: { type: Date },
    suspendedReason: { type: String, trim: true, maxlength: 300 }
  },
  { timestamps: true, collection: 'users' }
);

userSchema.index({ role: 1, status: 1 });
userSchema.index({ createdAt: -1 });

export const UserModel = mongoose.model<IUser>('User', userSchema);
