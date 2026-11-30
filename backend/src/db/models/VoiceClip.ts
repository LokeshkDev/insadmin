import mongoose, { Schema } from 'mongoose';

export interface IVoiceClip {
  _id: string;
  text: string;
  voice: string;
  mimeType: string;
  data: Buffer;
  createdAt: Date;
}

const voiceClipSchema = new Schema<IVoiceClip>(
  {
    _id: {
      type: String,
      required: true,
    },
    text: {
      type: String,
      required: true,
    },
    voice: {
      type: String,
      required: true,
      default: 'en-IN-PrabhatNeural',
    },
    mimeType: {
      type: String,
      required: true,
      default: 'audio/mpeg',
    },
    data: {
      type: Buffer,
      required: true,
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

export const VoiceClip = mongoose.model<IVoiceClip>('VoiceClip', voiceClipSchema);

export default VoiceClip;
