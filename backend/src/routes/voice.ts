import { NextFunction, Request, Response, Router } from 'express';
import { VoiceClip } from '../db/models/VoiceClip';

const router = Router();

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hash = req.params.id.replace(/\.mp3$/i, '').trim();
    if (!hash) {
      res.status(400).json({ error: 'Voice clip ID is required' });
      return;
    }

    const clip = await VoiceClip.findById(hash)
      .select('+data +mimeType')
      .lean();

    if (!clip || !clip.data) {
      res.status(404).json({ error: 'Voice clip not found' });
      return;
    }

    const rawData = clip.data as unknown;
    const buffer = Buffer.isBuffer(rawData)
      ? rawData
      : Buffer.from(
          (rawData as { buffer?: Uint8Array }).buffer ||
            (rawData as Uint8Array)
        );

    res.setHeader('Content-Type', clip.mimeType || 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

export default router;
