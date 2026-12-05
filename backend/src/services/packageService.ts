import archiver from 'archiver';
import crypto from 'crypto';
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
import {
  ContentPackageManifest,
  IImage,
  IImageHighlightMark,
  IInfoPoint,
  ISection,
} from '../types';
import { computeChecksum } from './checksumService';
import { ensureVoiceClipsForScripts } from './voiceSynthService';

export function getPackagesDir(): string {
  return path.resolve(process.env.PACKAGES_DIR || './packages');
}

function toSafeBuffer(raw: unknown): Buffer | null {
  if (!raw) {
    return null;
  }
  if (Buffer.isBuffer(raw)) {
    return raw;
  }
  if (raw instanceof Uint8Array) {
    return Buffer.from(raw);
  }
  const maybeBinary = raw as {
    buffer?: unknown;
    value?: (asRaw?: boolean) => unknown;
  };
  if (typeof maybeBinary.value === 'function') {
    try {
      const extracted = maybeBinary.value(true);
      if (Buffer.isBuffer(extracted) || extracted instanceof Uint8Array) {
        return Buffer.from(extracted);
      }
    } catch {
      // Fall through to .buffer check
    }
  }
  if (
    Buffer.isBuffer(maybeBinary.buffer) ||
    maybeBinary.buffer instanceof Uint8Array
  ) {
    return Buffer.from(maybeBinary.buffer);
  }
  return null;
}

async function resolveNextUniqueVersion(): Promise<string> {
  const existingDocs = await ContentVersion.find({}, { version: 1, isActive: 1, publishedAt: 1 })
    .sort({ publishedAt: -1 })
    .lean();

  const existingSet = new Set(existingDocs.map((d) => String(d.version)));
  let maxMajor = 1;
  let maxMinor = 0;
  let maxPatch = 0;

  for (const doc of existingDocs) {
    const match = String(doc.version || '').match(/^v?(\d+)\.(\d+)\.(\d+)$/i);
    if (!match) {
      continue;
    }
    const maj = Number(match[1]);
    const min = Number(match[2]);
    const pat = Number(match[3]);
    if (
      maj > maxMajor ||
      (maj === maxMajor && min > maxMinor) ||
      (maj === maxMajor && min === maxMinor && pat > maxPatch)
    ) {
      maxMajor = maj;
      maxMinor = min;
      maxPatch = pat;
    }
  }

  let candidatePatch = maxPatch + 1;
  let version = `${maxMajor}.${maxMinor}.${candidatePatch}`;
  while (existingSet.has(version)) {
    candidatePatch += 1;
    version = `${maxMajor}.${maxMinor}.${candidatePatch}`;
  }
  return version;
}

interface PackagedInfoPoint extends IInfoPoint {
  images: Array<{
    _id: string;
    filename: string;
    originalName: string;
    caption: string;
    displayOrder: number;
    linkedSentenceIndex?: number | null;
    linkedEndSentenceIndex?: number | null;
    linkedPhrase?: string;
    linkedPhrases?: string[];
    linkedEndPhrase?: string;
    linkedPhraseEndMode?: string;
    linkedCharStart?: number | null;
    linkedCharEnd?: number | null;
    autoCloseOnEnd?: boolean;
    highlightX?: number | null;
    highlightY?: number | null;
    highlightW?: number | null;
    highlightH?: number | null;
    highlightLabel?: string;
    highlightMarks?: IImageHighlightMark[];
    packagePath: string;
  }>;
}

interface PackagedSection extends ISection {
  infoPoints: PackagedInfoPoint[];
}

export async function buildPackage(
  notes = ''
): Promise<{ filename: string; checksum: string; version: string }> {
  const packagesDir = getPackagesDir();
  fs.mkdirSync(packagesDir, { recursive: true });

  const [adminPin, locations, sections, infoPoints, images, guidanceSteps, translations] =
    await Promise.all([
      getAppAdminPin(),
      Location.find().sort({ displayOrder: 1 }).lean(),
      Section.find().select('+coverImage.data').sort({ displayOrder: 1 }).lean(),
      InfoPoint.find().sort({ displayOrder: 1 }).lean(),
      Image.find().select('+data').sort({ displayOrder: 1 }).lean(),
      GuidanceStep.find().sort({ stepOrder: 1 }).lean(),
      Translation.find().lean(),
    ]);

  const imagesByInfoPoint = new Map<string, IImage[]>();
  for (const img of images) {
    const list = imagesByInfoPoint.get(img.infoPointId) ?? [];
    list.push(img);
    imagesByInfoPoint.set(img.infoPointId, list);
  }

  const infoPointsBySection = new Map<string, PackagedInfoPoint[]>();
  for (const ip of infoPoints) {
    const ipImages = (imagesByInfoPoint.get(ip._id) ?? []).map((img) => {
      const linkedPhrases = resolveStoredLinkedPhrases(
        img.linkedPhrases,
        img.linkedPhrase
      );
      return {
      _id: img._id,
      filename: img.filename || `${img._id}.jpg`,
      originalName: img.originalName || '',
      caption: img.caption || '',
      displayOrder: img.displayOrder ?? 0,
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
      highlightX: typeof img.highlightX === 'number' ? img.highlightX : null,
      highlightY: typeof img.highlightY === 'number' ? img.highlightY : null,
      highlightW: typeof img.highlightW === 'number' ? img.highlightW : null,
      highlightH: typeof img.highlightH === 'number' ? img.highlightH : null,
      highlightLabel: img.highlightLabel || '',
      highlightMarks: Array.isArray(img.highlightMarks)
        ? img.highlightMarks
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
      packagePath: `media/${img.filename || `${img._id}.jpg`}`,
      };
    });
    const list = infoPointsBySection.get(ip.sectionId) ?? [];
    list.push({ ...ip, images: ipImages });
    infoPointsBySection.set(ip.sectionId, list);
  }

  const sectionsByLocation = new Map<string, PackagedSection[]>();
  const packagedSectionImages: Array<{
    _id: string;
    sectionId: string;
    filename: string;
    packagePath: string;
    updatedAt: string;
  }> = [];

  for (const sec of sections) {
    const cleanCover = sec.coverImage?.filename
      ? {
          filename: sec.coverImage.filename,
          localPath: sec.coverImage.localPath,
          mimeType: sec.coverImage.mimeType,
          updatedAt: sec.coverImage.updatedAt,
        }
      : null;

    if (cleanCover?.filename) {
      packagedSectionImages.push({
        _id: sec._id,
        sectionId: sec._id,
        filename: cleanCover.filename,
        packagePath: `media/${cleanCover.filename}`,
        updatedAt: cleanCover.updatedAt
          ? new Date(cleanCover.updatedAt).toISOString()
          : new Date().toISOString(),
      });
    }

    const list = sectionsByLocation.get(sec.locationId) ?? [];
    list.push({
      _id: sec._id,
      locationId: sec.locationId,
      title: sec.title,
      description: sec.description || '',
      layoutType: sec.layoutType === 'accordion' ? 'accordion' : 'standard',
      displayOrder: sec.displayOrder,
      coverImage: cleanCover,
      infoPoints: infoPointsBySection.get(sec._id) ?? [],
    });
    sectionsByLocation.set(sec.locationId, list);
  }

  const packagedLocations = locations.map((loc) => ({
    ...loc,
    sections: sectionsByLocation.get(loc._id) ?? [],
  }));

  // Pre-warm missing voice clips in the background so /api/publish never blocks
  // past HTTP proxy timeouts waiting for Edge synthesis across all topics.
  const accordionSectionIds = new Set(
    sections
      .filter((sec) => sec.layoutType === 'accordion')
      .map((sec) => sec._id)
  );
  void ensureVoiceClipsForScripts([
    'Welcome to T U one four two M Walk Through Museum.',
    ...infoPoints
      .filter((ip) => !accordionSectionIds.has(ip.sectionId))
      .map((ip) => ip.ttsText || ip.body || ''),
    ...guidanceSteps.map((g) => g.narrationText || ''),
  ]).catch(() => undefined);

  const version = await resolveNextUniqueVersion();
  const generatedAt = new Date().toISOString();

  const contentPayload = JSON.stringify(
    {
      version,
      generatedAt,
      adminPin,
      locations: packagedLocations,
      sectionImages: packagedSectionImages,
    },
    null,
    2
  );

  const guidancePayload = JSON.stringify(
    {
      version,
      generatedAt,
      guidanceSteps,
    },
    null,
    2
  );

  const translationsPayload = JSON.stringify(
    {
      version,
      generatedAt,
      translations,
    },
    null,
    2
  );

  const mediaFilesToInclude: Array<{
    diskPath?: string;
    buffer?: Buffer;
    archiveName: string;
  }> = [];
  const seenMediaNames = new Set<string>();

  for (const img of images) {
    if (!img.filename) {
      continue;
    }
    const archiveName = `media/${img.filename}`;
    if (seenMediaNames.has(archiveName)) {
      continue;
    }
    const resolvedDiskPath =
      typeof img.localPath === 'string' && img.localPath.trim().length > 0
        ? path.resolve(img.localPath)
        : '';
    if (resolvedDiskPath && fs.existsSync(resolvedDiskPath)) {
      seenMediaNames.add(archiveName);
      mediaFilesToInclude.push({
        diskPath: resolvedDiskPath,
        archiveName,
      });
    } else {
      const buf = toSafeBuffer(img.data);
      if (buf && buf.length > 0) {
        seenMediaNames.add(archiveName);
        mediaFilesToInclude.push({
          buffer: buf,
          archiveName,
        });
      }
    }
  }

  for (const sec of sections) {
    const cover = sec.coverImage;
    if (!cover?.filename) {
      continue;
    }
    const archiveName = `media/${cover.filename}`;
    if (seenMediaNames.has(archiveName)) {
      continue;
    }
    const resolvedDiskPath =
      typeof cover.localPath === 'string' && cover.localPath.trim().length > 0
        ? path.resolve(cover.localPath)
        : '';
    if (resolvedDiskPath && fs.existsSync(resolvedDiskPath)) {
      seenMediaNames.add(archiveName);
      mediaFilesToInclude.push({
        diskPath: resolvedDiskPath,
        archiveName,
      });
    } else {
      const buf = toSafeBuffer(cover.data);
      if (buf && buf.length > 0) {
        seenMediaNames.add(archiveName);
        mediaFilesToInclude.push({
          buffer: buf,
          archiveName,
        });
      }
    }
  }

  const archiveFiles = [
    'content.json',
    'guidance.json',
    'translations.json',
    'manifest.json',
    ...mediaFilesToInclude.map((m) => m.archiveName),
  ];

  // Payload SHA-256 covers the structured JSON files; the full ZIP SHA-256 is written to the sidecar .sha256 file.
  const payloadHash = crypto
    .createHash('sha256')
    .update(contentPayload)
    .update(guidancePayload)
    .update(translationsPayload)
    .digest('hex');

  const manifest: ContentPackageManifest = {
    version,
    generatedAt,
    files: archiveFiles,
    locationCount: packagedLocations.length,
    checksum: payloadHash,
  };

  const manifestPayload = JSON.stringify(manifest, null, 2);

  const filename = `content_package_${version}.zip`;
  const zipPath = path.join(packagesDir, filename);

  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 5 } });

    output.on('close', () => resolve());
    output.on('error', (err) => reject(err));

    archive.on('warning', (err) => {
      if (err.code === 'ENOENT') {
        console.warn('Archiver warning:', err.message);
      } else {
        reject(err);
      }
    });
    archive.on('error', (err) => reject(err));

    archive.pipe(output);
    archive.append(contentPayload, { name: 'content.json' });
    archive.append(guidancePayload, { name: 'guidance.json' });
    archive.append(translationsPayload, { name: 'translations.json' });
    archive.append(manifestPayload, { name: 'manifest.json' });

    for (const media of mediaFilesToInclude) {
      if (media.diskPath) {
        archive.file(media.diskPath, { name: media.archiveName });
      } else if (media.buffer) {
        archive.append(media.buffer, { name: media.archiveName });
      }
    }

    archive.finalize().catch(reject);
  });

  const checksum = await computeChecksum(zipPath);

  const sidecarPath = `${zipPath}.sha256`;
  await fs.promises.writeFile(sidecarPath, `${checksum}  ${filename}\n`, 'utf8');

  await ContentVersion.updateMany(
    { isActive: true },
    { $set: { isActive: false } }
  );

  await ContentVersion.create({
    version,
    publishedAt: new Date(),
    checksum,
    packageFilename: filename,
    isActive: true,
    notes,
  });

  return { filename, checksum, version };
}
