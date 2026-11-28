import { NextFunction, Request, Response, Router } from 'express';
import { Location } from '../db/models/Location';
import { verifyToken } from '../middleware/auth';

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

router.put(
  '/:id',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { title, shortIntro, displayOrder } = req.body ?? {};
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
        if (typeof displayOrder !== 'number' || !Number.isFinite(displayOrder)) {
          res
            .status(400)
            .json({ error: 'displayOrder must be a finite number' });
          return;
        }
        updates.displayOrder = displayOrder;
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
);

export default router;
