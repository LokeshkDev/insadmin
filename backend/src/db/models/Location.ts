import mongoose, { Schema } from 'mongoose';
import { ILocation } from '../../types';

const locationSchema = new Schema<ILocation>(
  {
    _id: {
      type: String,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    shortIntro: {
      type: String,
      default: '',
      trim: true,
    },
    displayOrder: {
      type: Number,
      required: true,
    },
    mapX: {
      type: Number,
      required: false,
    },
    mapY: {
      type: Number,
      required: false,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

locationSchema.pre('save', function () {
  this.updatedAt = new Date();
});

export const Location = mongoose.model<ILocation>('Location', locationSchema);

export default Location;
