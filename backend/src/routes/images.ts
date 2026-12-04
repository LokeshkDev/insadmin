import { NextFunction, Request, Response, Router } from 'express';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import {
  Image,
  normalizeLinkedPhrasesInput,
} from '../db/models/Image';
import { InfoPoint } from '../db/models/InfoPoint';
import { Section } from '../db/models/Section';
import { verifyToken } from '../middleware/auth';
import { upload } from '../middleware/upload';
import { IImageHighlightMark } from '../types';

const router = Router();

function parseUnitClamp(v: unknown): number | null {
  if (v === undefined || v === null || v === '' || v === 'null') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1) return null;
  return Number(n.toFixed(4));
}

function parseArrowAngle(v: unknown): number | null {
  if (v === undefined || v === null || v === '' || v === 'null') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return ((Math.round(n) % 360) + 360) % 360;
}

function parseHighlightMarksInput(raw: unknown): IImageHighlightMark[] | undefined {
  if (raw === undefined) {
    return undefined;
  }
  let list: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return [];
    }
    try {
      list = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  if (!Array.isArray(list)) {
    return [];
  }
  const normalized: IImageHighlightMark[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const x = parseUnitClamp(obj.x);
    const y = parseUnitClamp(obj.y);
    const w = parseUnitClamp(obj.w);
    const h = parseUnitClamp(obj.h);
    if (x === null || y === null || w === null || h === null || w <= 0 || h <= 0) {
      continue;
    }
    const arrowAngle = parseArrowAngle(obj.arrowAngle);
    normalized.push({
      x,
      y,
      w: Math.min(1 - x, w),
      h: Math.min(1 - y, h),
      label: typeof obj.label === 'string' ? obj.label.trim() : '',
      ...(arrowAngle !== null ? { arrowAngle } : {}),
    });
  }
  return normalized;
}

function resolveImageHighlightFields(src: {
  highlightMarks?: IImageHighlightMark[];
  highlightX?: number | null;
  highlightY?: number | null;
  highlightW?: number | null;
  highlightH?: number | null;
  highlightLabel?: string;
}): {
  marks: IImageHighlightMark[];
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  label: string;
} {
  if (Array.isArray(src.highlightMarks) && src.highlightMarks.length > 0) {
    const first = src.highlightMarks[0];
    return {
      marks: src.highlightMarks,
      x: first.x,
      y: first.y,
      w: first.w,
      h: first.h,
      label: first.label || '',
    };
  }
  const x = parseUnitClamp(src.highlightX);
  const y = parseUnitClamp(src.highlightY);
  const w = parseUnitClamp(src.highlightW);
  const h = parseUnitClamp(src.highlightH);
  const label = typeof src.highlightLabel === 'string' ? src.highlightLabel.trim() : '';
  if (x !== null && y !== null && w !== null && h !== null && w > 0 && h > 0) {
    return {
      marks: [{ x, y, w, h, label }],
      x,
      y,
      w,
      h,
      label,
    };
  }
  return { marks: [], x: null, y: null, w: null, h: null, label };
}

async function unlinkIfExists(filepath: string): Promise<void> {
  try {
    await fs.promises.unlink(filepath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      console.error(`Failed to remove file ${filepath}:`, err);
    }
  }
}

router.get(
  '/all',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [images, sections] = await Promise.all([
        Image.find().sort({ createdAt: -1 }).lean(),
        Section.find({ 'coverImage.filename': { $exists: true, $ne: null } }).lean(),
      ]);

      const seen = new Set<string>();
      const library: Array<{
        _id: string;
        filename: string;
        caption: string;
        sourceType: 'image' | 'section';
        highlightX?: number | null;
        highlightY?: number | null;
        highlightW?: number | null;
        highlightH?: number | null;
        highlightLabel?: string;
        highlightMarks?: IImageHighlightMark[];
      }> = [];

      for (const img of images) {
        if (!img.filename || seen.has(img.filename)) {
          continue;
        }
        seen.add(img.filename);
        const hl = resolveImageHighlightFields(img);
        library.push({
          _id: img._id,
          filename: img.filename,
          caption: img.caption || img.originalName || 'Exhibit Image',
          sourceType: 'image',
          highlightX: hl.x,
          highlightY: hl.y,
          highlightW: hl.w,
          highlightH: hl.h,
          highlightLabel: hl.label,
          highlightMarks: hl.marks,
        });
      }

      for (const sec of sections) {
        const fname = sec.coverImage?.filename;
        if (!fname || seen.has(fname)) {
          continue;
        }
        seen.add(fname);
        library.push({
          _id: sec._id,
          filename: fname,
          caption: `${sec.title} (Section Cover)`,
          sourceType: 'section',
        });
      }

      res.json(library);
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/attach-existing',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        infoPointId,
        sourceImageId,
        sourceFilename,
        caption,
        linkedSentenceIndex,
        linkedEndSentenceIndex,
        linkedPhrase,
        linkedPhrases,
        linkedEndPhrase,
        linkedPhraseEndMode,
        linkedCharStart,
        linkedCharEnd,
        autoCloseOnEnd,
        highlightX,
        highlightY,
        highlightW,
        highlightH,
        highlightLabel,
        highlightMarks,
      } = req.body ?? {};

      const cleanInfoPointId =
        typeof infoPointId === 'string' ? infoPointId.trim() : '';
      if (!cleanInfoPointId) {
        res.status(400).json({ error: 'infoPointId is required' });
        return;
      }

      const infoPointExists = await InfoPoint.exists({ _id: cleanInfoPointId });
      if (!infoPointExists) {
        res.status(404).json({ error: 'InfoPoint not found' });
        return;
      }

      const fname = typeof sourceFilename === 'string' ? sourceFilename.trim() : '';
      const srcImg = sourceImageId
        ? await Image.findById(sourceImageId).select('+data +mimeType').lean()
        : fname
          ? await Image.findOne({ filename: fname }).select('+data +mimeType').lean()
          : null;

      let filename = srcImg?.filename || fname;
      let originalName = srcImg?.originalName || fname;
      let localPath = srcImg?.localPath || '';
      let mimeType = srcImg?.mimeType || 'image/jpeg';
      let dataBuf = srcImg?.data;

      if (!srcImg && fname) {
        const secDoc = await Section.findOne({ 'coverImage.filename': fname })
          .select('+coverImage.data +coverImage.mimeType')
          .lean();
        if (secDoc?.coverImage?.filename) {
          filename = secDoc.coverImage.filename;
          originalName = secDoc.coverImage.filename;
          localPath = secDoc.coverImage.localPath;
          mimeType = secDoc.coverImage.mimeType || 'image/jpeg';
          dataBuf = secDoc.coverImage.data;
        }
      }

      if (!filename || !localPath) {
        res.status(404).json({ error: 'Source existing image not found' });
        return;
      }

      const parsedStart =
        typeof linkedSentenceIndex === 'number' && linkedSentenceIndex > 0
          ? Math.round(linkedSentenceIndex)
          : linkedSentenceIndex && Number.isFinite(Number(linkedSentenceIndex)) && Number(linkedSentenceIndex) > 0
            ? Math.round(Number(linkedSentenceIndex))
            : null;
      const parsedEnd =
        parsedStart &&
        linkedEndSentenceIndex &&
        Number.isFinite(Number(linkedEndSentenceIndex)) &&
        Number(linkedEndSentenceIndex) >= parsedStart
          ? Math.round(Number(linkedEndSentenceIndex))
          : null;
      const parsedAutoClose =
        autoCloseOnEnd === undefined || autoCloseOnEnd === null
          ? true
          : !(autoCloseOnEnd === false || autoCloseOnEnd === 'false' || autoCloseOnEnd === '0');

      const parseOptionalUnit = (v: unknown): number | null => {
        if (v === undefined || v === null || v === '' || v === 'null') return null;
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 1) return null;
        return Number(n.toFixed(4));
      };
      const parseOptionalChar = (v: unknown): number | null => {
        if (v === undefined || v === null || v === '' || v === 'null') return null;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
      };

      const parsedMarks = parseHighlightMarksInput(highlightMarks);
      const resolvedHl =
        parsedMarks !== undefined
          ? resolveImageHighlightFields({ highlightMarks: parsedMarks })
          : resolveImageHighlightFields({
              // Never inherit previous phrase's boxes/arrows when reusing a photo for a new highlight.
              highlightMarks: undefined,
              highlightX: parseOptionalUnit(highlightX),
              highlightY: parseOptionalUnit(highlightY),
              highlightW: parseOptionalUnit(highlightW),
              highlightH: parseOptionalUnit(highlightH),
              highlightLabel: typeof highlightLabel === 'string' ? highlightLabel.trim() : '',
            });

      const existingCount = await Image.countDocuments({ infoPointId: cleanInfoPointId });
      const attachPhrases =
        normalizeLinkedPhrasesInput(linkedPhrases, linkedPhrase) ?? [];
      const created = await Image.create({
        _id: uuidv4(),
        infoPointId: cleanInfoPointId,
        filename,
        originalName,
        localPath,
        caption:
          typeof caption === 'string' && caption.trim()
            ? caption.trim()
            : srcImg?.caption || originalName || 'Exhibit Image',
        displayOrder: existingCount + 1,
        linkedSentenceIndex: parsedStart,
        linkedEndSentenceIndex: parsedEnd,
        linkedPhrase: attachPhrases[0] || '',
        linkedPhrases: attachPhrases,
        linkedEndPhrase: typeof linkedEndPhrase === 'string' ? linkedEndPhrase.trim() : '',
        linkedPhraseEndMode:
          typeof linkedPhraseEndMode === 'string' && linkedPhraseEndMode.trim()
            ? linkedPhraseEndMode.trim()
            : parsedAutoClose
              ? 'sentence'
              : 'manual',
        linkedCharStart: parseOptionalChar(linkedCharStart),
        linkedCharEnd: parseOptionalChar(linkedCharEnd),
        autoCloseOnEnd: parsedAutoClose,
        highlightX: resolvedHl.x,
        highlightY: resolvedHl.y,
        highlightW: resolvedHl.w,
        highlightH: resolvedHl.h,
        highlightLabel: resolvedHl.label,
        highlightMarks: resolvedHl.marks,
        mimeType,
        data: dataBuf,
      });

      const responseDoc = created.toObject();
      delete responseDoc.data;
      res.status(201).json(responseDoc);
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/info-point/:infoPointId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const images = await Image.find({
        infoPointId: req.params.infoPointId,
      }).sort({ displayOrder: 1 });
      res.json(images);
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/upload',
  verifyToken,
  upload,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        res
          .status(400)
          .json({ error: 'Image file is required under field "image"' });
        return;
      }

      const {
        infoPointId,
        caption,
        displayOrder,
        linkedSentenceIndex,
        linkedEndSentenceIndex,
        linkedPhrase,
        linkedPhrases,
        linkedEndPhrase,
        linkedPhraseEndMode,
        linkedCharStart,
        linkedCharEnd,
        autoCloseOnEnd,
        highlightX,
        highlightY,
        highlightW,
        highlightH,
        highlightLabel,
        highlightMarks,
      } = req.body ?? {};
      const cleanInfoPointId =
        typeof infoPointId === 'string' ? infoPointId.trim() : '';
      if (!cleanInfoPointId) {
        await unlinkIfExists(req.file.path);
        res.status(400).json({ error: 'infoPointId is required' });
        return;
      }

      const infoPointExists = await InfoPoint.exists({ _id: cleanInfoPointId });
      if (!infoPointExists) {
        await unlinkIfExists(req.file.path);
        res.status(404).json({ error: 'InfoPoint not found' });
        return;
      }

      const parsedOrder =
        displayOrder !== undefined ? Number(displayOrder) : 0;
      const rawLinkedStr =
        linkedSentenceIndex !== undefined && linkedSentenceIndex !== null
          ? String(linkedSentenceIndex).trim()
          : '';
      const parsedLinkedSentence =
        rawLinkedStr !== '' &&
        rawLinkedStr !== 'null' &&
        Number.isFinite(Number(rawLinkedStr)) &&
        Number(rawLinkedStr) > 0
          ? Math.round(Number(rawLinkedStr))
          : null;
      const rawEndStr =
        linkedEndSentenceIndex !== undefined && linkedEndSentenceIndex !== null
          ? String(linkedEndSentenceIndex).trim()
          : '';
      const parsedEndSentence =
        parsedLinkedSentence !== null &&
        rawEndStr !== '' &&
        rawEndStr !== 'null' &&
        Number.isFinite(Number(rawEndStr)) &&
        Number(rawEndStr) >= parsedLinkedSentence
          ? Math.round(Number(rawEndStr))
          : null;
      const parseUnitFloat = (val: unknown): number | null => {
        if (val === undefined || val === null || val === '' || val === 'null') {
          return null;
        }
        const num = Number(val);
        if (!Number.isFinite(num) || num < 0 || num > 1) {
          return null;
        }
        return Number(num.toFixed(4));
      };
      const parsedAutoClose =
        autoCloseOnEnd === undefined || autoCloseOnEnd === null
          ? true
          : !(autoCloseOnEnd === false || autoCloseOnEnd === 'false' || autoCloseOnEnd === '0');
      const fileBuffer = await fs.promises.readFile(req.file.path);

      const parseCharOffset = (val: unknown): number | null => {
        if (val === undefined || val === null || val === '' || val === 'null') {
          return null;
        }
        const n = Number(val);
        return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
      };
      const uploadMarks = parseHighlightMarksInput(highlightMarks);
      const uploadResolvedHl =
        uploadMarks !== undefined
          ? resolveImageHighlightFields({ highlightMarks: uploadMarks })
          : resolveImageHighlightFields({
              highlightX: parseUnitFloat(highlightX),
              highlightY: parseUnitFloat(highlightY),
              highlightW: parseUnitFloat(highlightW),
              highlightH: parseUnitFloat(highlightH),
              highlightLabel: typeof highlightLabel === 'string' ? highlightLabel.trim() : '',
            });

      const uploadPhrases =
        normalizeLinkedPhrasesInput(linkedPhrases, linkedPhrase) ?? [];
      const image = await Image.create({
        _id: uuidv4(),
        infoPointId: cleanInfoPointId,
        filename: req.file.filename,
        originalName: req.file.originalname,
        localPath: req.file.path,
        caption: typeof caption === 'string' ? caption.trim() : '',
        displayOrder: Number.isFinite(parsedOrder) ? parsedOrder : 0,
        linkedSentenceIndex: parsedLinkedSentence,
        linkedEndSentenceIndex: parsedEndSentence,
        linkedPhrase: uploadPhrases[0] || '',
        linkedPhrases: uploadPhrases,
        linkedEndPhrase: typeof linkedEndPhrase === 'string' ? linkedEndPhrase.trim() : '',
        linkedPhraseEndMode:
          typeof linkedPhraseEndMode === 'string' && linkedPhraseEndMode.trim()
            ? linkedPhraseEndMode.trim()
            : parsedAutoClose
              ? 'sentence'
              : 'manual',
        linkedCharStart: parseCharOffset(linkedCharStart),
        linkedCharEnd: parseCharOffset(linkedCharEnd),
        autoCloseOnEnd: parsedAutoClose,
        highlightX: uploadResolvedHl.x,
        highlightY: uploadResolvedHl.y,
        highlightW: uploadResolvedHl.w,
        highlightH: uploadResolvedHl.h,
        highlightLabel: uploadResolvedHl.label,
        highlightMarks: uploadResolvedHl.marks,
        mimeType: req.file.mimetype || 'image/jpeg',
        data: fileBuffer,
      });

      const responseDoc = image.toObject();
      delete responseDoc.data;
      res.status(201).json(responseDoc);
    } catch (error) {
      if (req.file?.path) {
        await unlinkIfExists(req.file.path);
      }
      next(error);
    }
  }
);

async function handleUpdateImage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const {
      caption,
      displayOrder,
      linkedSentenceIndex,
      linkedEndSentenceIndex,
      linkedPhrase,
      linkedPhrases,
      linkedEndPhrase,
      linkedPhraseEndMode,
      linkedCharStart,
      linkedCharEnd,
      autoCloseOnEnd,
      highlightX,
      highlightY,
      highlightW,
      highlightH,
      highlightLabel,
      highlightMarks,
    } = req.body ?? {};
    const updates: Record<string, unknown> = {};

    if (caption !== undefined) {
      if (caption === null) {
        updates.caption = '';
      } else if (typeof caption !== 'string') {
        res.status(400).json({ error: 'caption must be a string' });
        return;
      } else {
        updates.caption = caption.trim();
      }
    }

    if (displayOrder !== undefined) {
      const parsedOrder = Number(displayOrder);
      if (!Number.isFinite(parsedOrder)) {
        res.status(400).json({ error: 'displayOrder must be a finite number' });
        return;
      }
      updates.displayOrder = parsedOrder;
    }

    if (linkedSentenceIndex !== undefined) {
      const rawLinked =
        linkedSentenceIndex === null ? '' : String(linkedSentenceIndex).trim();
      if (rawLinked === '' || rawLinked === 'null' || rawLinked === '0') {
        updates.linkedSentenceIndex = null;
      } else {
        const parsedIdx = Number(rawLinked);
        if (!Number.isFinite(parsedIdx) || parsedIdx < 1) {
          res.status(400).json({
            error: 'linkedSentenceIndex must be a positive integer or null',
          });
          return;
        }
        updates.linkedSentenceIndex = Math.round(parsedIdx);
      }
    }

    if (linkedEndSentenceIndex !== undefined) {
      const rawEnd =
        linkedEndSentenceIndex === null
          ? ''
          : String(linkedEndSentenceIndex).trim();
      if (rawEnd === '' || rawEnd === 'null' || rawEnd === '0') {
        updates.linkedEndSentenceIndex = null;
      } else {
        const parsedEnd = Number(rawEnd);
        if (!Number.isFinite(parsedEnd) || parsedEnd < 1) {
          res.status(400).json({
            error: 'linkedEndSentenceIndex must be a positive integer or null',
          });
          return;
        }
        updates.linkedEndSentenceIndex = Math.round(parsedEnd);
      }
    }

    if (autoCloseOnEnd !== undefined) {
      updates.autoCloseOnEnd = !(
        autoCloseOnEnd === false ||
        autoCloseOnEnd === 'false' ||
        autoCloseOnEnd === '0'
      );
    }

    const updatedPhrases = normalizeLinkedPhrasesInput(
      linkedPhrases,
      linkedPhrase
    );
    if (updatedPhrases !== undefined) {
      updates.linkedPhrases = updatedPhrases;
      updates.linkedPhrase = updatedPhrases[0] || '';
    }
    if (linkedEndPhrase !== undefined) {
      updates.linkedEndPhrase = typeof linkedEndPhrase === 'string' ? linkedEndPhrase.trim() : '';
    }
    if (linkedPhraseEndMode !== undefined) {
      updates.linkedPhraseEndMode =
        typeof linkedPhraseEndMode === 'string' && linkedPhraseEndMode.trim()
          ? linkedPhraseEndMode.trim()
          : 'sentence';
    }
    for (const [k, v] of [
      ['linkedCharStart', linkedCharStart],
      ['linkedCharEnd', linkedCharEnd],
    ] as const) {
      if (v !== undefined) {
        if (v === null || v === '' || v === 'null') {
          updates[k] = null;
        } else {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0) {
            updates[k] = Math.round(n);
          }
        }
      }
    }

    for (const [key, raw] of [
      ['highlightX', highlightX],
      ['highlightY', highlightY],
      ['highlightW', highlightW],
      ['highlightH', highlightH],
    ] as const) {
      if (raw !== undefined) {
        if (raw === null || raw === '' || raw === 'null') {
          updates[key] = null;
        } else {
          const n = Number(raw);
          if (!Number.isFinite(n) || n < 0 || n > 1) {
            res.status(400).json({ error: `${key} must be between 0 and 1 or null` });
            return;
          }
          updates[key] = Number(n.toFixed(4));
        }
      }
    }

    if (highlightLabel !== undefined) {
      updates.highlightLabel =
        typeof highlightLabel === 'string' ? highlightLabel.trim() : '';
    }

    const parsedUpdateMarks = parseHighlightMarksInput(highlightMarks);
    if (parsedUpdateMarks !== undefined) {
      updates.highlightMarks = parsedUpdateMarks;
      if (parsedUpdateMarks.length > 0) {
        updates.highlightX = parsedUpdateMarks[0].x;
        updates.highlightY = parsedUpdateMarks[0].y;
        updates.highlightW = parsedUpdateMarks[0].w;
        updates.highlightH = parsedUpdateMarks[0].h;
        updates.highlightLabel = parsedUpdateMarks[0].label || '';
      } else {
        updates.highlightX = null;
        updates.highlightY = null;
        updates.highlightW = null;
        updates.highlightH = null;
        updates.highlightLabel = '';
      }
    } else if (
      highlightX !== undefined ||
      highlightY !== undefined ||
      highlightW !== undefined ||
      highlightH !== undefined ||
      highlightLabel !== undefined
    ) {
      if (updates.highlightX === null || updates.highlightW === null) {
        updates.highlightMarks = [];
      } else if (
        typeof updates.highlightX === 'number' &&
        typeof updates.highlightY === 'number' &&
        typeof updates.highlightW === 'number' &&
        typeof updates.highlightH === 'number'
      ) {
        updates.highlightMarks = [
          {
            x: updates.highlightX,
            y: updates.highlightY,
            w: updates.highlightW,
            h: updates.highlightH,
            label:
              typeof updates.highlightLabel === 'string'
                ? updates.highlightLabel
                : '',
          },
        ];
      }
    }

    const updated = await Image.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!updated) {
      res.status(404).json({ error: 'Image not found' });
      return;
    }

    res.json(updated);
  } catch (error) {
    next(error);
  }
}

router.post(
  '/:id/replace-file',
  verifyToken,
  upload,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        res
          .status(400)
          .json({ error: 'Image file is required under field "image"' });
        return;
      }

      const existing = await Image.findById(req.params.id);
      if (!existing) {
        await unlinkIfExists(req.file.path);
        res.status(404).json({ error: 'Image not found' });
        return;
      }

      const fileBuffer = await fs.promises.readFile(req.file.path);
      const oldPath = existing.localPath;
      const oldFilename = existing.filename;

      existing.filename = req.file.filename;
      existing.originalName = req.file.originalname;
      existing.localPath = req.file.path;
      existing.mimeType = req.file.mimetype || 'image/jpeg';
      existing.data = fileBuffer;
      if (typeof req.body?.caption === 'string' && req.body.caption.trim()) {
        existing.caption = req.body.caption.trim();
      }
      await existing.save();

      if (oldFilename && oldFilename !== existing.filename) {
        const [otherImages, otherSections] = await Promise.all([
          Image.countDocuments({ filename: oldFilename }),
          Section.countDocuments({ 'coverImage.filename': oldFilename }),
        ]);
        if (otherImages === 0 && otherSections === 0 && oldPath) {
          await unlinkIfExists(oldPath);
        }
      }

      const responseDoc = existing.toObject();
      delete responseDoc.data;
      res.json(responseDoc);
    } catch (error) {
      if (req.file?.path) {
        await unlinkIfExists(req.file.path);
      }
      next(error);
    }
  }
);

router.put('/:id', verifyToken, handleUpdateImage);
router.patch('/:id', verifyToken, handleUpdateImage);

router.delete(
  '/:id',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const image = await Image.findById(req.params.id);
      if (!image) {
        res.status(404).json({ error: 'Image not found' });
        return;
      }

      await Image.deleteOne({ _id: image._id });

      if (image.filename) {
        const [otherImages, otherSections] = await Promise.all([
          Image.countDocuments({ filename: image.filename }),
          Section.countDocuments({ 'coverImage.filename': image.filename }),
        ]);
        if (otherImages === 0 && otherSections === 0) {
          await unlinkIfExists(image.localPath);
        }
      }

      res.json({ message: 'Image deleted', id: image._id });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
