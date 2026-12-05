import { NextFunction, Request, Response, Router } from 'express';
import {
  getAppAdminConfig,
  resetAppAdminPin,
  sanitizeAdminPin,
  setAppAdminPin,
} from '../db/models/AppConfig';
import { verifyToken } from '../middleware/auth';

const router = Router();

router.get(
  '/',
  verifyToken,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const cfg = await getAppAdminConfig();
      res.json(cfg);
    } catch (error) {
      next(error);
    }
  }
);

router.put(
  '/pin',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const clean = sanitizeAdminPin(req.body?.adminPin);
      if (!clean) {
        res.status(400).json({ error: 'Offline Admin PIN must be 4 to 12 digits.' });
        return;
      }
      const cfg = await setAppAdminPin(clean);
      res.json(cfg);
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/pin/reset',
  verifyToken,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const cfg = await resetAppAdminPin();
      res.json(cfg);
    } catch (error) {
      next(error);
    }
  }
);

export default router;
