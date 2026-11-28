import mongoose, { Schema } from 'mongoose';
import { IContentVersion } from '../../types';

const contentVersionSchema = new Schema<IContentVersion>(
  {
    version: {
      type: String,
      required: true,
      unique: true,
    },
    publishedAt: {
      type: Date,
      default: Date.now,
    },
    checksum: {
      type: String,
      required: true,
    },
    packageFilename: {
      type: String,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: false,
      index: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const ContentVersion = mongoose.model<IContentVersion>(
  'ContentVersion',
  contentVersionSchema
);

export default ContentVersion;
