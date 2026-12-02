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
    linkedPhrase: {
      type: String,
      default: '',
      trim: true,
    },
    linkedEndPhrase: {
      type: String,
      default: '',
      trim: true,
    },
    linkedPhraseEndMode: {
      type: String,
      default: 'sentence',
      trim: true,
    },
    linkedCharStart: {
      type: Number,
      required: false,
      default: null,
    },
    linkedCharEnd: {
      type: Number,
      required: false,
      default: null,
    },
    autoCloseOnEnd: {
      type: Boolean,
      default: true,
    },
    highlightX: {
      type: Number,
      required: false,
      default: null,
    },
    highlightY: {
      type: Number,
      required: false,
      default: null,
    },
    highlightW: {
      type: Number,
      required: false,
      default: null,
    },
    highlightH: {
      type: Number,
      required: false,
      default: null,
    },
    highlightLabel: {
      type: String,
      default: '',
      trim: true,
    },
    highlightMarks: {
      type: [
        {
          _id: false,
          x: { type: Number, required: true },
          y: { type: Number, required: true },
          w: { type: Number, required: true },
          h: { type: Number, required: true },
          label: { type: String, default: '', trim: true },
          arrowAngle: { type: Number, required: false, default: null },
        },
      ],
      default: [],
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
