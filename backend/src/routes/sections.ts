import { NextFunction, Request, Response, Router } from 'express';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { Image } from '../db/models/Image';
import { InfoPoint } from '../db/models/InfoPoint';
import { Location } from '../db/models/Location';
import { Section } from '../db/models/Section';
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
  '/location/:locationId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sections = await Section.find({
        locationId: req.params.locationId,
      }).sort({ displayOrder: 1 });
      res.json(sections);
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { locationId, title, description, layoutType, displayOrder } = req.body ?? {};

      if (
        typeof locationId !== 'string' ||
        !locationId.trim() ||
        typeof title !== 'string' ||
        !title.trim()
      ) {
        res
          .status(400)
          .json({ error: 'locationId and title are required strings' });
        return;
      }

      if (
        displayOrder !== undefined &&
        (typeof displayOrder !== 'number' || !Number.isFinite(displayOrder))
      ) {
        res.status(400).json({ error: 'displayOrder must be a finite number' });
        return;
      }

      const locationExists = await Location.exists({ _id: locationId });
      if (!locationExists) {
        res.status(404).json({ error: 'Location not found' });
        return;
      }

      const section = await Section.create({
        _id: uuidv4(),
        locationId,
        title: title.trim(),
        description: typeof description === 'string' ? description.trim() : '',
        layoutType: layoutType === 'accordion' ? 'accordion' : 'standard',
        displayOrder: displayOrder ?? 0,
      });

      res.status(201).json(section);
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
      const { locationId, title, description, layoutType, displayOrder } = req.body ?? {};
      const updates: Record<string, unknown> = {};

      if (locationId !== undefined) {
        if (typeof locationId !== 'string' || !locationId.trim()) {
          res
            .status(400)
            .json({ error: 'locationId must be a non-empty string' });
          return;
        }
        const locationExists = await Location.exists({ _id: locationId });
        if (!locationExists) {
          res.status(404).json({ error: 'Target location not found' });
          return;
        }
        updates.locationId = locationId;
      }

      if (title !== undefined) {
        if (typeof title !== 'string' || !title.trim()) {
          res.status(400).json({ error: 'title must be a non-empty string' });
          return;
        }
        updates.title = title.trim();
      }

      if (description !== undefined) {
        updates.description =
          typeof description === 'string' ? description.trim() : '';
      }

      if (layoutType !== undefined) {
        if (layoutType !== 'standard' && layoutType !== 'accordion') {
          res
            .status(400)
            .json({ error: 'layoutType must be "standard" or "accordion"' });
          return;
        }
        updates.layoutType = layoutType;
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

      const section = await Section.findByIdAndUpdate(
        req.params.id,
        { $set: updates },
        { new: true, runValidators: true }
      );

      if (!section) {
        res.status(404).json({ error: 'Section not found' });
        return;
      }

      res.json(section);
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
      const section = await Section.findById(req.params.id);
      if (!section) {
        res.status(404).json({ error: 'Section not found' });
        return;
      }

      const infoPoints = await InfoPoint.find({ sectionId: section._id }).lean();
      const infoPointIds = infoPoints.map((ip) => ip._id);

      if (infoPointIds.length > 0) {
        const images = await Image.find({
          infoPointId: { $in: infoPointIds },
        }).lean();

        await Promise.all(images.map((img) => unlinkIfExists(img.localPath)));
        await Image.deleteMany({ infoPointId: { $in: infoPointIds } });
        await InfoPoint.deleteMany({ sectionId: section._id });
      }

      if (section.coverImage?.localPath) {
        await unlinkIfExists(section.coverImage.localPath);
      }

      await Section.deleteOne({ _id: section._id });

      res.json({
        message: 'Section and associated content deleted',
        id: section._id,
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/:id/image',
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

      const section = await Section.findById(req.params.id);
      if (!section) {
        await unlinkIfExists(req.file.path);
        res.status(404).json({ error: 'Section not found' });
        return;
      }

      const prevPath = section.coverImage?.localPath;
      const fileBuffer = await fs.promises.readFile(req.file.path);

      section.coverImage = {
        filename: req.file.filename,
        localPath: req.file.path,
        mimeType: req.file.mimetype || 'image/jpeg',
        data: fileBuffer,
        updatedAt: new Date(),
      };
      await section.save();

      if (prevPath && prevPath !== req.file.path) {
        await unlinkIfExists(prevPath);
      }

      const responseDoc = section.toObject();
      if (responseDoc.coverImage) {
        delete responseDoc.coverImage.data;
      }
      res.json(responseDoc);
    } catch (error) {
      if (req.file?.path) {
        await unlinkIfExists(req.file.path);
      }
      next(error);
    }
  }
);

router.post(
  '/:id/image-from-existing',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const section = await Section.findById(req.params.id);
      if (!section) {
        res.status(404).json({ error: 'Section not found' });
        return;
      }

      const { sourceImageId, sourceFilename } = req.body ?? {};
      const fname = typeof sourceFilename === 'string' ? sourceFilename.trim() : '';
      const srcImg = sourceImageId
        ? await Image.findById(sourceImageId).select('+data +mimeType').lean()
        : fname
          ? await Image.findOne({ filename: fname }).select('+data +mimeType').lean()
          : null;

      let filename = srcImg?.filename || fname;
      let localPath = srcImg?.localPath || '';
      let mimeType = srcImg?.mimeType || 'image/jpeg';
      let dataBuf = srcImg?.data;

      if (!srcImg && fname) {
        const srcSec = await Section.findOne({ 'coverImage.filename': fname })
          .select('+coverImage.data +coverImage.mimeType')
          .lean();
        if (srcSec?.coverImage?.filename) {
          filename = srcSec.coverImage.filename;
          localPath = srcSec.coverImage.localPath;
          mimeType = srcSec.coverImage.mimeType || 'image/jpeg';
          dataBuf = srcSec.coverImage.data;
        }
      }

      if (!filename || !localPath) {
        res.status(404).json({ error: 'Selected existing image not found' });
        return;
      }

      section.coverImage = {
        filename,
        localPath,
        mimeType,
        data: dataBuf as Buffer,
        updatedAt: new Date(),
      };
      await section.save();

      const responseDoc = section.toObject();
      if (responseDoc.coverImage) {
        delete responseDoc.coverImage.data;
      }
      res.json(responseDoc);
    } catch (error) {
      next(error);
    }
  }
);

router.delete(
  '/:id/image',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const section = await Section.findById(req.params.id);
      if (!section) {
        res.status(404).json({ error: 'Section not found' });
        return;
      }

      if (section.coverImage?.localPath) {
        await unlinkIfExists(section.coverImage.localPath);
      }
      section.coverImage = null;
      await section.save();
      res.json(section);
    } catch (error) {
      next(error);
    }
  }
);

router.put(
  '/:id/reorder',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { displayOrder } = req.body ?? {};
      if (typeof displayOrder !== 'number' || !Number.isFinite(displayOrder)) {
        res.status(400).json({ error: 'displayOrder must be a finite number' });
        return;
      }

      const section = await Section.findByIdAndUpdate(
        req.params.id,
        { $set: { displayOrder } },
        { new: true, runValidators: true }
      );

      if (!section) {
        res.status(404).json({ error: 'Section not found' });
        return;
      }

      res.json(section);
    } catch (error) {
      next(error);
    }
  }
);

export default router;
