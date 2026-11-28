import mongoose, { Schema } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { IGuidanceStep, LOCATION_IDS } from '../../types';

const guidanceStepSchema = new Schema<IGuidanceStep>(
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
    stepOrder: {
      type: Number,
      required: true,
    },
    narrationText: {
      type: String,
      required: true,
      trim: true,
    },
    highlightTarget: {
      type: String,
      required: true,
      enum: LOCATION_IDS,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const GuidanceStep = mongoose.model<IGuidanceStep>(
  'GuidanceStep',
  guidanceStepSchema
);

export default GuidanceStep;
