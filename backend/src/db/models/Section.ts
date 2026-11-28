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
    displayOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const Section = mongoose.model<ISection>('Section', sectionSchema);

export default Section;
