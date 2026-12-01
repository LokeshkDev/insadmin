import archiver from 'archiver';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ContentVersion } from '../db/models/ContentVersion';
import { GuidanceStep } from '../db/models/GuidanceStep';
import { Image } from '../db/models/Image';
import { InfoPoint } from '../db/models/InfoPoint';
import { Location } from '../db/models/Location';
import { Section } from '../db/models/Section';
import { Translation } from '../db/models/Translation';
import {
  ContentPackageManifest,
  IImage,
  IInfoPoint,
  ISection,
} from '../types';
import { computeChecksum } from './checksumService';
import { ensureVoiceClipsForScripts } from './voiceSynthService';

export function getPackagesDir(): string {
  return path.resolve(process.env.PACKAGES_DIR || './packages');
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
    autoCloseOnEnd?: boolean;
    highlightX?: number | null;
    highlightY?: number | null;
    highlightW?: number | null;
    highlightH?: number | null;
    highlightLabel?: string;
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

  const [locations, sections, infoPoints, images, guidanceSteps, translations] =
    await Promise.all([
      Location.find().sort({ displayOrder: 1 }).lean(),
      Section.find().sort({ displayOrder: 1 }).lean(),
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
    const ipImages = (imagesByInfoPoint.get(ip._id) ?? []).map((img) => ({
      _id: img._id,
      filename: img.filename,
      originalName: img.originalName,
      caption: img.caption,
      displayOrder: img.displayOrder,
      linkedSentenceIndex:
        typeof img.linkedSentenceIndex === 'number'
          ? img.linkedSentenceIndex
          : null,
      linkedEndSentenceIndex:
        typeof img.linkedEndSentenceIndex === 'number'
          ? img.linkedEndSentenceIndex
          : null,
      autoCloseOnEnd: img.autoCloseOnEnd !== false,
      highlightX: typeof img.highlightX === 'number' ? img.highlightX : null,
      highlightY: typeof img.highlightY === 'number' ? img.highlightY : null,
      highlightW: typeof img.highlightW === 'number' ? img.highlightW : null,
      highlightH: typeof img.highlightH === 'number' ? img.highlightH : null,
      highlightLabel: img.highlightLabel || '',
      packagePath: `media/${img.filename}`,
    }));
    const list = infoPointsBySection.get(ip.sectionId) ?? [];
    list.push({ ...ip, images: ipImages });
    infoPointsBySection.set(ip.sectionId, list);
  }

  const sectionsByLocation = new Map<string, PackagedSection[]>();
  for (const sec of sections) {
    const list = sectionsByLocation.get(sec.locationId) ?? [];
    list.push({
      ...sec,
      infoPoints: infoPointsBySection.get(sec._id) ?? [],
    });
    sectionsByLocation.set(sec.locationId, list);
  }

  const packagedLocations = locations.map((loc) => ({
    ...loc,
    sections: sectionsByLocation.get(loc._id) ?? [],
  }));

  try {
    await ensureVoiceClipsForScripts([
      'Namaste. Welcome to the INS Rajali Naval Museum. Tap any aircraft station to listen to its story.',
      ...infoPoints.map((ip) => ip.ttsText || ip.body || ''),
      ...guidanceSteps.map((g) => g.narrationText || ''),
    ]);
  } catch {
    // Non-fatal if Edge synthesis is temporarily unreachable
  }

  const prevActive = await ContentVersion.findOne({ isActive: true })
    .sort({ publishedAt: -1 })
    .lean();

  let version = '1.0.1';
  if (prevActive?.version) {
    const semverMatch = prevActive.version.match(/^v?(\d+)\.(\d+)\.(\d+)$/i);
    if (semverMatch) {
      const major = Number(semverMatch[1]);
      const minor = Number(semverMatch[2]);
      const patch = Number(semverMatch[3]) + 1;
      version = `${major}.${minor}.${patch}`;
    } else {
      const totalCount = await ContentVersion.countDocuments();
      version = `1.0.${totalCount + 1}`;
    }
  }
  const generatedAt = new Date().toISOString();

  const contentPayload = JSON.stringify(
    {
      version,
      generatedAt,
      locations: packagedLocations,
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
    const resolvedDiskPath = path.resolve(img.localPath);
    const archiveName = `media/${img.filename}`;
    if (seenMediaNames.has(archiveName)) {
      continue;
    }
    if (fs.existsSync(resolvedDiskPath)) {
      seenMediaNames.add(archiveName);
      mediaFilesToInclude.push({
        diskPath: resolvedDiskPath,
        archiveName,
      });
    } else if (img.data) {
      const rawData = img.data as unknown;
      const buf = Buffer.isBuffer(rawData)
        ? rawData
        : Buffer.from((rawData as { buffer?: Uint8Array }).buffer || (rawData as Uint8Array));
      seenMediaNames.add(archiveName);
      mediaFilesToInclude.push({
        buffer: buf,
        archiveName,
      });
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
    const archive = archiver('zip', { zlib: { level: 9 } });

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
