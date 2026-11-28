import { NextFunction, Request, Response, Router } from 'express';
import { verifyToken } from '../middleware/auth';
import { buildPackage } from '../services/packageService';

const router = Router();

router.post(
  '/',
  verifyToken,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const notes =
        typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

      const { version, checksum } = await buildPackage(notes);

      res.json({
        success: true,
        version,
        checksum,
        downloadUrl: `/api/sync/package/${encodeURIComponent(version)}`,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
