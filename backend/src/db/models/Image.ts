import mongoose, { Schema } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { IImage } from '../../types';

const imageSchema = new Schema<IImage>(
  {
    _id: {
      type: String,
      default: () => uuidv4(),
    },
    infoPointId: {
      type: String,
      required: true,
      ref: 'InfoPoint',
      index: true,
    },
    filename: {
      type: String,
      required: true,
    },
    originalName: {
      type: String,
      default: '',
    },
    localPath: {
      type: String,
      required: true,
    },
    caption: {
      type: String,
      default: '',
      trim: true,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    linkedSentenceIndex: {
      type: Number,
      required: false,
      default: null,
    },
    linkedEndSentenceIndex: {
      type: Number,
      required: false,
      default: null,
    },
    mimeType: {
      type: String,
      default: 'image/jpeg',
    },
    data: {
      type: Buffer,
      select: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

export const Image = mongoose.model<IImage>('Image', imageSchema);

export default Image;
