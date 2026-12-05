import crypto from 'crypto';
import { NextFunction, Request, Response, Router } from 'express';
import fs from 'fs';
import path from 'path';
import { ContentVersion } from '../db/models/ContentVersion';
import { getAppAdminPin } from '../db/models/AppConfig';
import { GuidanceStep } from '../db/models/GuidanceStep';
import { Image, resolveStoredLinkedPhrases } from '../db/models/Image';
import { InfoPoint } from '../db/models/InfoPoint';
import { Location } from '../db/models/Location';
import { Section } from '../db/models/Section';
import { Translation } from '../db/models/Translation';
import { getPackagesDir } from '../services/packageService';
import { ensureVoiceClipsForScripts } from '../services/voiceSynthService';
import { SyncCheckResponse, IImageHighlightMark } from '../types';

const router = Router();

async function handleCheck(req: Request, res: Response, next: NextFunction) {
  try {
    const currentVersion =
      typeof req.query.version === 'string'
        ? req.query.version.trim()
        : typeof req.query.currentVersion === 'string'
          ? req.query.currentVersion.trim()
          : '';

    const latest = await ContentVersion.findOne({ isActive: true })
      .sort({ publishedAt: -1 })
      .lean();

    if (!latest) {
      const locCount = await Location.countDocuments();
      if (locCount === 0) {
        const response: SyncCheckResponse = {
          currentVersion,
          hasUpdate: false,
        };
        res.json(response);
        return;
      }

      // Live unversioned snapshot fallback so tablets can sync immediately
      const liveVersion = 'live-1.0.0';
      const hasUpdate = liveVersion !== currentVersion;
      res.json({
        currentVersion,
        hasUpdate,
        latestVersion: liveVersion,
        checksum: 'live-bundle',
        downloadUrl: '/api/sync/bundle',
      });
      return;
    }

    const hasUpdate = latest.version !== currentVersion;
    const response: SyncCheckResponse = {
      currentVersion,
      hasUpdate,
      latestVersion: latest.version,
      checksum: latest.checksum,
      downloadUrl: '/api/sync/bundle',
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
}

router.get('/check', handleCheck);
router.get('/latest', handleCheck);

router.get(
  '/bundle',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const [
        latest,
        adminPin,
        locations,
        sections,
        infoPoints,
        images,
        guidanceSteps,
        translations,
      ] = await Promise.all([
        ContentVersion.findOne({ isActive: true })
          .sort({ publishedAt: -1 })
          .lean(),
        getAppAdminPin(),
        Location.find().sort({ displayOrder: 1 }).lean(),
        Section.find().sort({ displayOrder: 1 }).lean(),
        InfoPoint.find().sort({ displayOrder: 1 }).lean(),
        Image.find().sort({ displayOrder: 1 }).lean(),
        GuidanceStep.find().sort({ stepOrder: 1 }).lean(),
        Translation.find().lean(),
      ]);

      const packagedImages = images.map((img) => {
        const linkedPhrases = resolveStoredLinkedPhrases(
          img.linkedPhrases,
          img.linkedPhrase
        );
        return {
        _id: img._id,
        infoPointId: img.infoPointId,
        filename: img.filename,
        originalName: img.originalName,
        caption: img.caption || '',
        displayOrder: img.displayOrder ?? 1,
        linkedSentenceIndex:
          typeof img.linkedSentenceIndex === 'number'
            ? img.linkedSentenceIndex
            : null,
        linkedEndSentenceIndex:
          typeof img.linkedEndSentenceIndex === 'number'
            ? img.linkedEndSentenceIndex
            : null,
        linkedPhrase: linkedPhrases[0] || '',
        linkedPhrases,
        linkedEndPhrase: img.linkedEndPhrase || '',
        linkedPhraseEndMode: img.linkedPhraseEndMode || 'sentence',
        linkedCharStart:
          typeof img.linkedCharStart === 'number' ? img.linkedCharStart : null,
        linkedCharEnd:
          typeof img.linkedCharEnd === 'number' ? img.linkedCharEnd : null,
        autoCloseOnEnd: img.autoCloseOnEnd !== false,
        highlightX:
          typeof img.highlightX === 'number' ? img.highlightX : null,
        highlightY:
          typeof img.highlightY === 'number' ? img.highlightY : null,
        highlightW:
          typeof img.highlightW === 'number' ? img.highlightW : null,
        highlightH:
          typeof img.highlightH === 'number' ? img.highlightH : null,
        highlightLabel: img.highlightLabel || '',
        highlightMarks: Array.isArray(img.highlightMarks)
          ? (img.highlightMarks as IImageHighlightMark[])
          : typeof img.highlightX === 'number' && typeof img.highlightW === 'number'
            ? [
                {
                  x: img.highlightX,
                  y: img.highlightY ?? 0.35,
                  w: img.highlightW,
                  h: img.highlightH ?? 0.24,
                  label: img.highlightLabel || '',
                },
              ]
            : [],
        localPath: img.filename,
        downloadUrl: `/uploads/${encodeURIComponent(img.filename)}`,
        };
      });

      const generatedAt = new Date().toISOString();

      const sectionImages = sections
        .filter((sec) => sec.coverImage && sec.coverImage.filename)
        .map((sec) => ({
          _id: sec._id,
          sectionId: sec._id,
          filename: sec.coverImage!.filename,
          localPath: sec.coverImage!.filename,
          downloadUrl: `/uploads/${encodeURIComponent(sec.coverImage!.filename)}`,
          updatedAt: sec.coverImage!.updatedAt
            ? new Date(sec.coverImage!.updatedAt).toISOString()
            : generatedAt,
        }));

      const accordionSectionIds = new Set(
        sections
          .filter((sec) => sec.layoutType === 'accordion')
          .map((sec) => sec._id)
      );
      const voiceScripts = [
        'Welcome to T U one four two M Walk Through Museum.',
        ...infoPoints
          .filter((ip) => !accordionSectionIds.has(ip.sectionId))
          .map((ip) => ip.ttsText || ip.body || ''),
        ...guidanceSteps.map((g) => g.narrationText || ''),
      ];
      const skipAudio =
        req.query.skipAudio === '1' || req.query.skipAudio === 'true';
      const requestedVoice =
        typeof req.query.voice === 'string' ? req.query.voice.trim() : undefined;
      let audioClips: Awaited<ReturnType<typeof ensureVoiceClipsForScripts>> = [];
      if (!skipAudio) {
        try {
          audioClips = await ensureVoiceClipsForScripts(
            voiceScripts,
            requestedVoice,
            { maxWaitMs: 10000 }
          );
        } catch {
          audioClips = [];
        }
      }

      const version = latest?.version || `live-${Date.now()}`;

      const payloadWithoutChecksum = {
        version,
        generatedAt,
        adminPin,
        locations,
        sections,
        sectionImages,
        infoPoints,
        images: packagedImages,
        guidanceSteps,
        translations,
        audioClips,
      };

      const checksum = crypto
        .createHash('sha256')
        .update(JSON.stringify(payloadWithoutChecksum))
        .digest('hex');

      res.json({
        ...payloadWithoutChecksum,
        checksum,
      });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/package/:version',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const contentVersion = await ContentVersion.findOne({
        version: req.params.version,
      }).lean();

      if (!contentVersion) {
        res.status(404).json({ error: 'Content version not found' });
        return;
      }

      const safeFilename = path.basename(contentVersion.packageFilename);
      const filePath = path.join(getPackagesDir(), safeFilename);

      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Content package file not found' });
        return;
      }

      res.download(filePath, safeFilename);
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/status',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [latest, tabletCount] = await Promise.all([
        ContentVersion.findOne({ isActive: true })
          .sort({ publishedAt: -1 })
          .lean(),
        Location.countDocuments(),
      ]);

      res.json({
        installedVersion: latest?.version ?? null,
        lastPublished: latest?.publishedAt ?? null,
        tabletCount,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
