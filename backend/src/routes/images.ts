import { NextFunction, Request, Response, Router } from 'express';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { Image } from '../db/models/Image';
import { InfoPoint } from '../db/models/InfoPoint';
import { verifyToken } from '../middleware/auth';
import { upload } from '../middleware/upload';

const router = Router();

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
        autoCloseOnEnd,
        highlightX,
        highlightY,
        highlightW,
        highlightH,
        highlightLabel,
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
        autoCloseOnEnd: parsedAutoClose,
        highlightX: parseUnitFloat(highlightX),
        highlightY: parseUnitFloat(highlightY),
        highlightW: parseUnitFloat(highlightW),
        highlightH: parseUnitFloat(highlightH),
        highlightLabel: typeof highlightLabel === 'string' ? highlightLabel.trim() : '',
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
      autoCloseOnEnd,
      highlightX,
      highlightY,
      highlightW,
      highlightH,
      highlightLabel,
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

      await unlinkIfExists(image.localPath);
      await Image.deleteOne({ _id: image._id });

      res.json({ message: 'Image deleted', id: image._id });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
