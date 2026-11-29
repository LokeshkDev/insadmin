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

      const { infoPointId, caption, displayOrder, linkedSentenceIndex } =
        req.body ?? {};
      if (typeof infoPointId !== 'string' || !infoPointId.trim()) {
        await unlinkIfExists(req.file.path);
        res.status(400).json({ error: 'infoPointId is required' });
        return;
      }

      const infoPointExists = await InfoPoint.exists({ _id: infoPointId });
      if (!infoPointExists) {
        await unlinkIfExists(req.file.path);
        res.status(404).json({ error: 'InfoPoint not found' });
        return;
      }

      const parsedOrder =
        displayOrder !== undefined ? Number(displayOrder) : 0;
      const parsedLinkedSentence =
        linkedSentenceIndex !== undefined &&
        linkedSentenceIndex !== null &&
        String(linkedSentenceIndex).trim() !== '' &&
        Number.isFinite(Number(linkedSentenceIndex)) &&
        Number(linkedSentenceIndex) > 0
          ? Math.round(Number(linkedSentenceIndex))
          : null;
      const fileBuffer = await fs.promises.readFile(req.file.path);

      const image = await Image.create({
        _id: uuidv4(),
        infoPointId,
        filename: req.file.filename,
        originalName: req.file.originalname,
        localPath: req.file.path,
        caption: typeof caption === 'string' ? caption.trim() : '',
        displayOrder: Number.isFinite(parsedOrder) ? parsedOrder : 0,
        linkedSentenceIndex: parsedLinkedSentence,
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
    const { caption, displayOrder, linkedSentenceIndex } = req.body ?? {};
    const updates: Record<string, unknown> = {};

    if (caption !== undefined) {
      if (typeof caption !== 'string') {
        res.status(400).json({ error: 'caption must be a string' });
        return;
      }
      updates.caption = caption.trim();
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
      if (
        linkedSentenceIndex === null ||
        String(linkedSentenceIndex).trim() === ''
      ) {
        updates.linkedSentenceIndex = null;
      } else {
        const parsedIdx = Number(linkedSentenceIndex);
        if (!Number.isFinite(parsedIdx) || parsedIdx < 1) {
          res.status(400).json({
            error: 'linkedSentenceIndex must be a positive integer or null',
          });
          return;
        }
        updates.linkedSentenceIndex = Math.round(parsedIdx);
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
