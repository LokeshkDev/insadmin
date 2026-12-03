import { NextFunction, Request, Response, Router } from 'express';
import { GuidanceStep } from '../db/models/GuidanceStep';
import { InfoPoint } from '../db/models/InfoPoint';
import { Section } from '../db/models/Section';
import { VoiceClip } from '../db/models/VoiceClip';
import {
  VOICE_PROFILES,
  ensureVoiceClipsForScripts,
  resolveVoiceProfile,
  synthesizeSentenceMp3,
  voiceHashForSentence,
} from '../services/voiceSynthService';

const router = Router();

router.get('/profiles', (_req: Request, res: Response) => {
  res.json({
    profiles: Object.values(VOICE_PROFILES),
  });
});

router.get('/pack', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const voiceParam = typeof req.query.voice === 'string' ? req.query.voice : undefined;
    const profile = resolveVoiceProfile(voiceParam);

    const [sections, infoPoints, guidanceSteps] = await Promise.all([
      Section.find().select('_id layoutType').lean(),
      InfoPoint.find().select('sectionId ttsText body').lean(),
      GuidanceStep.find().select('narrationText').lean(),
    ]);
    const accordionSectionIds = new Set(
      sections
        .filter((s) => s.layoutType === 'accordion')
        .map((s) => String(s._id))
    );

    const scripts = [
      'Namaste. Welcome to the INS Rajali Naval Museum. I am Himesh, your audio guide.',
      'Namaste. Welcome to the INS Rajali Naval Museum. Tap any aircraft station to listen to its story.',
      'Welcome to TUPOLEV 142M WALKTHROUGH MUSEUM.',
      ...infoPoints
        .filter((ip) => !accordionSectionIds.has(String(ip.sectionId)))
        .map((ip) => ip.ttsText || ip.body || ''),
      ...guidanceSteps.map((g) => g.narrationText || ''),
    ].filter((s) => s.trim().length > 0);

    const clips = await ensureVoiceClipsForScripts(scripts, profile.id, {
      maxWaitMs: 20000,
    });
    res.json({
      voice: profile.id,
      displayName: profile.displayName,
      language: profile.language,
      clipCount: clips.length,
      clips,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/speak', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawText = typeof req.query.text === 'string' ? req.query.text : '';
    const voiceParam = typeof req.query.voice === 'string' ? req.query.voice : undefined;
    const profile = resolveVoiceProfile(voiceParam);
    const clean = rawText.replace(/\s+/g, ' ').trim();
    if (!clean) {
      res.status(400).json({ error: 'text query parameter is required' });
      return;
    }
    if (clean.length > 1000) {
      res.status(400).json({ error: 'text is too long' });
      return;
    }

    const hash = voiceHashForSentence(clean, profile.id);
    const existing = await VoiceClip.findById(hash)
      .select('+data +mimeType')
      .lean();

    if (existing && existing.data) {
      const rawData = existing.data as unknown;
      const existingBuf = Buffer.isBuffer(rawData)
        ? rawData
        : Buffer.from(
            (rawData as { buffer?: Uint8Array }).buffer ||
              (rawData as Uint8Array)
          );
      if (existingBuf.length > 0) {
        res.setHeader('Content-Type', existing.mimeType || 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.send(existingBuf);
        return;
      }
    }

    const mp3Buffer = await synthesizeSentenceMp3(clean, profile.id);
    await VoiceClip.updateOne(
      { _id: hash },
      {
        $setOnInsert: {
          text: clean,
          voice: profile.id,
          mimeType: 'audio/mpeg',
          data: mp3Buffer,
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(mp3Buffer);
  } catch (error) {
    next(error);
  }
});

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
