import mongoose, { Schema } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { IInfoPoint } from '../../types';

const infoPointSchema = new Schema<IInfoPoint>(
  {
    _id: {
      type: String,
      default: () => uuidv4(),
    },
    sectionId: {
      type: String,
      required: true,
      ref: 'Section',
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    body: {
      type: String,
      default: '',
    },
    bodyHtml: {
      type: String,
      default: '',
    },
    ttsText: {
      type: String,
      default: '',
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

export const InfoPoint = mongoose.model<IInfoPoint>(
  'InfoPoint',
  infoPointSchema
);

export default InfoPoint;
