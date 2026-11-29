import { NextFunction, Request, Response, Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { GuidanceStep } from '../db/models/GuidanceStep';
import { Image } from '../db/models/Image';
import { InfoPoint } from '../db/models/InfoPoint';
import { Location } from '../db/models/Location';
import { Section } from '../db/models/Section';
import { verifyToken } from '../middleware/auth';
import { LOCATION_IDS } from '../types';

const router = Router();

router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const locations = await Location.find().sort({ displayOrder: 1 });
    res.json(locations);
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const location = await Location.findById(req.params.id);
    if (!location) {
      res.status(404).json({ error: 'Location not found' });
      return;
    }
    res.json(location);
  } catch (error) {
    next(error);
  }
});

router.post(
  '/',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { _id, title, shortIntro, displayOrder, mapX, mapY } =
        req.body ?? {};
      if (typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'title is required' });
        return;
      }

      const existingCount = await Location.countDocuments();
      const parsedOrder =
        displayOrder !== undefined && Number.isFinite(Number(displayOrder))
          ? Number(displayOrder)
          : existingCount + 1;

      const generatedId =
        typeof _id === 'string' && _id.trim()
          ? _id.trim()
          : `loc_${uuidv4().slice(0, 8)}`;

      const created = await Location.create({
        _id: generatedId,
        title: title.trim(),
        shortIntro: typeof shortIntro === 'string' ? shortIntro.trim() : '',
        displayOrder: parsedOrder,
        mapX:
          mapX !== undefined && mapX !== null && Number.isFinite(Number(mapX))
            ? Number(mapX)
            : undefined,
        mapY:
          mapY !== undefined && mapY !== null && Number.isFinite(Number(mapY))
            ? Number(mapY)
            : undefined,
      });

      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  }
);

async function handleUpdateLocation(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { title, shortIntro, displayOrder, mapX, mapY } = req.body ?? {};
    const updates: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'title must be a non-empty string' });
        return;
      }
      updates.title = title.trim();
    }

    if (shortIntro !== undefined) {
      if (typeof shortIntro !== 'string') {
        res.status(400).json({ error: 'shortIntro must be a string' });
        return;
      }
      updates.shortIntro = shortIntro.trim();
    }

    if (displayOrder !== undefined) {
      const parsedOrder = Number(displayOrder);
      if (!Number.isFinite(parsedOrder)) {
        res.status(400).json({ error: 'displayOrder must be a finite number' });
        return;
      }
      updates.displayOrder = parsedOrder;
    }

    if (mapX !== undefined) {
      if (mapX === null || mapX === '') {
        updates.mapX = null;
      } else if (Number.isFinite(Number(mapX))) {
        updates.mapX = Number(mapX);
      }
    }

    if (mapY !== undefined) {
      if (mapY === null || mapY === '') {
        updates.mapY = null;
      } else if (Number.isFinite(Number(mapY))) {
        updates.mapY = Number(mapY);
      }
    }

    const updated = await Location.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!updated) {
      res.status(404).json({ error: 'Location not found' });
      return;
    }

    res.json(updated);
  } catch (error) {
    next(error);
  }
}

router.put('/:id', verifyToken, handleUpdateLocation);
router.patch('/:id', verifyToken, handleUpdateLocation);

router.delete(
  '/:id',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetId = req.params.id;
      if ((LOCATION_IDS as readonly string[]).includes(targetId)) {
        res.status(400).json({
          error: 'Built-in aircraft stations cannot be deleted.',
        });
        return;
      }

      const loc = await Location.findById(targetId);
      if (!loc) {
        res.status(404).json({ error: 'Location not found' });
        return;
      }

      const sections = await Section.find({ locationId: targetId }).lean();
      const secIds = sections.map((s) => s._id);
      if (secIds.length > 0) {
        const points = await InfoPoint.find({
          sectionId: { $in: secIds },
        }).lean();
        const ipIds = points.map((p) => p._id);
        if (ipIds.length > 0) {
          await Image.deleteMany({ infoPointId: { $in: ipIds } });
          await InfoPoint.deleteMany({ _id: { $in: ipIds } });
        }
        await Section.deleteMany({ _id: { $in: secIds } });
      }
      await GuidanceStep.deleteMany({ locationId: targetId });
      await Location.deleteOne({ _id: targetId });

      res.json({ message: 'Location deleted', id: targetId });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
