import { NextFunction, Request, Response, Router } from 'express';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { Image } from '../db/models/Image';
import { InfoPoint } from '../db/models/InfoPoint';
import { Section } from '../db/models/Section';
import { verifyToken } from '../middleware/auth';
import { ensureVoiceClipsForScripts } from '../services/voiceSynthService';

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
  '/section/:sectionId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const infoPoints = await InfoPoint.find({
        sectionId: req.params.sectionId,
      }).sort({ displayOrder: 1 });
      res.json(infoPoints);
    } catch (error) {
      next(error);
    }
  }
);

function sanitizeBodyHtml(raw: unknown): string {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .trim();
}

router.post(
  '/',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { sectionId, title, body, bodyHtml, ttsText, displayOrder } = req.body ?? {};

      if (
        typeof sectionId !== 'string' ||
        !sectionId.trim() ||
        typeof title !== 'string' ||
        !title.trim()
      ) {
        res
          .status(400)
          .json({ error: 'sectionId and title are required strings' });
        return;
      }

      if (
        displayOrder !== undefined &&
        (typeof displayOrder !== 'number' || !Number.isFinite(displayOrder))
      ) {
        res.status(400).json({ error: 'displayOrder must be a finite number' });
        return;
      }

      const targetSection = await Section.findById(sectionId)
        .select('layoutType')
        .lean();
      if (!targetSection) {
        res.status(404).json({ error: 'Section not found' });
        return;
      }

      const isAccordionSection = targetSection.layoutType === 'accordion';
      const infoPoint = await InfoPoint.create({
        _id: uuidv4(),
        sectionId,
        title: title.trim(),
        body: typeof body === 'string' ? body : '',
        bodyHtml: sanitizeBodyHtml(bodyHtml),
        ttsText: isAccordionSection
          ? ''
          : typeof ttsText === 'string'
            ? ttsText
            : '',
        displayOrder: displayOrder ?? 0,
      });

      const script = isAccordionSection ? '' : infoPoint.ttsText || infoPoint.body;
      if (script) {
        ensureVoiceClipsForScripts([script]).catch(() => undefined);
      }

      res.status(201).json(infoPoint);
    } catch (error) {
      next(error);
    }
  }
);

router.put(
  '/:id',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { sectionId, title, body, bodyHtml, ttsText, displayOrder } = req.body ?? {};
      const updates: Record<string, unknown> = {};

      if (sectionId !== undefined) {
        if (typeof sectionId !== 'string' || !sectionId.trim()) {
          res
            .status(400)
            .json({ error: 'sectionId must be a non-empty string' });
          return;
        }
        const sectionExists = await Section.exists({ _id: sectionId });
        if (!sectionExists) {
          res.status(404).json({ error: 'Target section not found' });
          return;
        }
        updates.sectionId = sectionId;
      }

      if (title !== undefined) {
        if (typeof title !== 'string' || !title.trim()) {
          res.status(400).json({ error: 'title must be a non-empty string' });
          return;
        }
        updates.title = title.trim();
      }

      if (body !== undefined) {
        if (typeof body !== 'string') {
          res.status(400).json({ error: 'body must be a string' });
          return;
        }
        updates.body = body;
      }

      if (bodyHtml !== undefined) {
        if (typeof bodyHtml !== 'string') {
          res.status(400).json({ error: 'bodyHtml must be a string' });
          return;
        }
        updates.bodyHtml = sanitizeBodyHtml(bodyHtml);
      }

      if (ttsText !== undefined) {
        if (typeof ttsText !== 'string') {
          res.status(400).json({ error: 'ttsText must be a string' });
          return;
        }
        updates.ttsText = ttsText;
      }

      if (displayOrder !== undefined) {
        if (typeof displayOrder !== 'number' || !Number.isFinite(displayOrder)) {
          res
            .status(400)
            .json({ error: 'displayOrder must be a finite number' });
          return;
        }
        updates.displayOrder = displayOrder;
      }

      const updated = await InfoPoint.findByIdAndUpdate(
        req.params.id,
        { $set: updates },
        { new: true, runValidators: true }
      );

      if (!updated) {
        res.status(404).json({ error: 'InfoPoint not found' });
        return;
      }

      const parentSection = await Section.findById(updated.sectionId)
        .select('layoutType')
        .lean();
      const script =
        parentSection?.layoutType === 'accordion'
          ? ''
          : updated.ttsText || updated.body;
      if (script) {
        ensureVoiceClipsForScripts([script]).catch(() => undefined);
      }

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

router.delete(
  '/:id',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const infoPoint = await InfoPoint.findById(req.params.id);
      if (!infoPoint) {
        res.status(404).json({ error: 'InfoPoint not found' });
        return;
      }

      const images = await Image.find({ infoPointId: infoPoint._id }).lean();
      await Promise.all(images.map((img) => unlinkIfExists(img.localPath)));
      await Image.deleteMany({ infoPointId: infoPoint._id });
      await InfoPoint.deleteOne({ _id: infoPoint._id });

      res.json({
        message: 'InfoPoint and associated images deleted',
        id: infoPoint._id,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
