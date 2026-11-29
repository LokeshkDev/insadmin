import { NextFunction, Request, Response, Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { GuidanceStep } from '../db/models/GuidanceStep';
import { Location } from '../db/models/Location';
import { verifyToken } from '../middleware/auth';
import { ensureVoiceClipsForScripts } from '../services/voiceSynthService';

const router = Router();

function isValidLocationId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

router.get(
  '/location/:locationId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const steps = await GuidanceStep.find({
        locationId: req.params.locationId,
      }).sort({ stepOrder: 1 });
      res.json(steps);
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
      const { locationId, stepOrder, narrationText, highlightTarget } =
        req.body ?? {};

      if (
        typeof locationId !== 'string' ||
        !locationId.trim() ||
        typeof stepOrder !== 'number' ||
        !Number.isFinite(stepOrder) ||
        typeof narrationText !== 'string' ||
        !narrationText.trim() ||
        !isValidLocationId(highlightTarget)
      ) {
        res.status(400).json({
          error:
            'locationId, numeric stepOrder, narrationText, and valid highlightTarget are required',
        });
        return;
      }

      const locationExists = await Location.exists({ _id: locationId });
      if (!locationExists) {
        res.status(404).json({ error: 'Location not found' });
        return;
      }

      const step = await GuidanceStep.create({
        _id: uuidv4(),
        locationId,
        stepOrder,
        narrationText: narrationText.trim(),
        highlightTarget,
      });

      if (step.narrationText) {
        ensureVoiceClipsForScripts([step.narrationText]).catch(() => undefined);
      }

      res.status(201).json(step);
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
      const { locationId, stepOrder, narrationText, highlightTarget } =
        req.body ?? {};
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

      if (stepOrder !== undefined) {
        if (typeof stepOrder !== 'number' || !Number.isFinite(stepOrder)) {
          res.status(400).json({ error: 'stepOrder must be a finite number' });
          return;
        }
        updates.stepOrder = stepOrder;
      }

      if (narrationText !== undefined) {
        if (typeof narrationText !== 'string' || !narrationText.trim()) {
          res
            .status(400)
            .json({ error: 'narrationText must be a non-empty string' });
          return;
        }
        updates.narrationText = narrationText.trim();
      }

      if (highlightTarget !== undefined) {
        if (!isValidLocationId(highlightTarget)) {
          res.status(400).json({
            error: 'highlightTarget must be a non-empty location ID',
          });
          return;
        }
        updates.highlightTarget = highlightTarget;
      }

      const updated = await GuidanceStep.findByIdAndUpdate(
        req.params.id,
        { $set: updates },
        { new: true, runValidators: true }
      );

      if (!updated) {
        res.status(404).json({ error: 'Guidance step not found' });
        return;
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
      const deleted = await GuidanceStep.findByIdAndDelete(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Guidance step not found' });
        return;
      }
      res.json({ message: 'Guidance step deleted', id: deleted._id });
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
      const { stepOrder } = req.body ?? {};
      if (typeof stepOrder !== 'number' || !Number.isFinite(stepOrder)) {
        res.status(400).json({ error: 'stepOrder must be a finite number' });
        return;
      }

      const step = await GuidanceStep.findByIdAndUpdate(
        req.params.id,
        { $set: { stepOrder } },
        { new: true, runValidators: true }
      );

      if (!step) {
        res.status(404).json({ error: 'Guidance step not found' });
        return;
      }

      res.json(step);
    } catch (error) {
      next(error);
    }
  }
);

export default router;
