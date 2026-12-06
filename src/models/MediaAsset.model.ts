import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IMediaAsset extends Document {
  filename: string;
  mimeType: string;
  size: number;
  data: Buffer;
  uploadedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const mediaAssetSchema = new Schema<IMediaAsset>(
  {
    filename: { type: String, required: true, trim: true, maxlength: 240 },
    mimeType: { type: String, required: true, trim: true },
    size: { type: Number, required: true, min: 1 },
    data: { type: Buffer, required: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true, collection: 'mediaAssets' }
);

export const MediaAssetModel = mongoose.model<IMediaAsset>('MediaAsset', mediaAssetSchema);
