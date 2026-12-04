import mongoose, { Schema } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { IImage } from '../../types';

/**
 * Normalizes and deduplicates an array of linked highlight phrases.
 * Accepts either an array, a JSON-encoded array string, or falls back
 * to a single `linkedPhrase` when `linkedPhrases` is omitted.
 */
export function normalizeLinkedPhrasesInput(
  rawPhrases: unknown,
  fallbackSinglePhrase?: unknown
): string[] | undefined {
  if (rawPhrases !== undefined) {
    let items: unknown = rawPhrases;
    if (typeof rawPhrases === 'string') {
      const trimmed = rawPhrases.trim();
      if (!trimmed) {
        items = [];
      } else if (trimmed.startsWith('[')) {
        try {
          items = JSON.parse(trimmed);
        } catch {
          items = [trimmed];
        }
      } else {
        items = [trimmed];
      }
    }
    if (!Array.isArray(items)) {
      return [];
    }
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of items) {
      if (typeof entry !== 'string') continue;
      const clean = entry.replace(/\s+/g, ' ').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  }

  if (fallbackSinglePhrase !== undefined) {
    const clean =
      typeof fallbackSinglePhrase === 'string'
        ? fallbackSinglePhrase.replace(/\s+/g, ' ').trim()
        : '';
    return clean ? [clean] : [];
  }

  return undefined;
}

export function resolveStoredLinkedPhrases(
  linkedPhrases?: unknown,
  linkedPhrase?: unknown
): string[] {
  const fromArray =
    Array.isArray(linkedPhrases) && linkedPhrases.length > 0
      ? normalizeLinkedPhrasesInput(linkedPhrases) ?? []
      : [];
  if (fromArray.length > 0) {
    return fromArray;
  }
  return normalizeLinkedPhrasesInput(undefined, linkedPhrase) ?? [];
}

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
    linkedPhrases: {
      type: [String],
      default: [],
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
