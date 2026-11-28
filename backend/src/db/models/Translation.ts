import mongoose, { Schema } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { ITranslation } from '../../types';

const translationSchema = new Schema<ITranslation>(
  {
    _id: {
      type: String,
      default: () => uuidv4(),
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
    },
    entityId: {
      type: String,
      required: true,
      trim: true,
    },
    field: {
      type: String,
      required: true,
      trim: true,
    },
    language: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    value: {
      type: String,
      required: true,
    },
  },
  {
    versionKey: false,
  }
);

translationSchema.index(
  { entityType: 1, entityId: 1, field: 1, language: 1 },
  { unique: true }
);

export const Translation = mongoose.model<ITranslation>(
  'Translation',
  translationSchema
);

export default Translation;
