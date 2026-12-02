import mongoose, { Schema } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { ISection } from '../../types';

const sectionSchema = new Schema<ISection>(
  {
    _id: {
      type: String,
      default: () => uuidv4(),
    },
    locationId: {
      type: String,
      required: true,
      ref: 'Location',
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    layoutType: {
      type: String,
      enum: ['standard', 'accordion'],
      default: 'standard',
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    coverImage: {
      type: {
        filename: { type: String, required: true },
        localPath: { type: String, required: true },
        mimeType: { type: String, default: 'image/jpeg' },
        data: { type: Buffer, select: false },
        updatedAt: { type: Date, default: Date.now },
      },
      required: false,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const Section = mongoose.model<ISection>('Section', sectionSchema);

export default Section;
