import RNFS from 'react-native-fs';
import Realm from 'realm';
import {useSettingsStore} from '../../store/settingsStore';
import {verifyChecksum} from '../../utils/checksumUtil';
import {normalizeLinkedPhrases} from '../../utils/phraseMatch';
import {
  exportAllContentSnapshot,
  pruneOrphanSectionImages,
} from '../db/realmQueries';

export interface PackageValidationResult {
  valid: boolean;
  version?: string;
  checksum?: string;
  contentData?: Record<string, unknown>;
  error?: string;
}

const BACKUP_FILE_PATH = `${RNFS.DocumentDirectoryPath}/content_backup.json`;

function normalizePath(filePath: string): string {
  if (filePath.startsWith('file://')) {
    return decodeURIComponent(filePath.replace(/^file:\/\//, ''));
  }
  return filePath;
}

function extractPayload(parsed: Record<string, unknown>): {
  locations: unknown[];
  sections: unknown[];
  sectionImages: unknown[];
  infoPoints: unknown[];
  images: unknown[];
  guidanceSteps: unknown[];
  translations: unknown[];
} {
  const source =
    parsed.content && typeof parsed.content === 'object'
      ? (parsed.content as Record<string, unknown>)
      : parsed;

  return {
    locations: Array.isArray(source.locations) ? source.locations : [],
    sections: Array.isArray(source.sections) ? source.sections : [],
    sectionImages: Array.isArray(source.sectionImages) ? source.sectionImages : [],
    infoPoints: Array.isArray(source.infoPoints) ? source.infoPoints : [],
    images: Array.isArray(source.images) ? source.images : [],
    guidanceSteps: Array.isArray(source.guidanceSteps) ? source.guidanceSteps : [],
    translations: Array.isArray(source.translations) ? source.translations : [],
  };
}

export async function validatePackageFile(
  filePath: string,
): Promise<PackageValidationResult> {
  try {
    const cleanPath = normalizePath(filePath);
    const exists = await RNFS.exists(cleanPath);
    if (!exists) {
      return {valid: false, error: 'Package file does not exist at path.'};
    }

    let rawManifestText = '';
    const lowerPath = cleanPath.toLowerCase();

    if (lowerPath.endsWith('.zip')) {
      const siblingManifest = cleanPath.replace(/\.zip$/i, '') + '/manifest.json';
      const hasExtractedManifest = await RNFS.exists(siblingManifest);
      if (hasExtractedManifest) {
        rawManifestText = await RNFS.readFile(siblingManifest, 'utf8');
      } else {
        const zipHead = await RNFS.read(cleanPath, 4, 0, 'ascii');
        if (!zipHead.startsWith('PK')) {
          return {valid: false, error: 'Invalid ZIP archive header.'};
        }
        return {
          valid: false,
          error:
            'ZIP package requires manifest.json extracted alongside archive or select a JSON package bundle.',
        };
      }
    } else {
      rawManifestText = await RNFS.readFile(cleanPath, 'utf8');
    }

    const parsed = JSON.parse(rawManifestText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return {valid: false, error: 'Manifest JSON is malformed.'};
    }

    if (typeof parsed.version !== 'string' || parsed.version.trim().length === 0) {
      return {valid: false, error: 'Manifest missing required "version" field.'};
    }

    if (
      typeof parsed.checksum !== 'string' ||
      parsed.checksum.trim().length === 0
    ) {
      return {valid: false, error: 'Manifest missing required "checksum" field.'};
    }

    if (typeof parsed.expectedChecksum === 'string') {
      if (!verifyChecksum(parsed.expectedChecksum, parsed.checksum)) {
        return {valid: false, error: 'Package checksum verification failed.'};
      }
    }

    const payload = extractPayload(parsed);
    if (payload.locations.length === 0) {
      return {
        valid: false,
        error: 'Manifest does not contain any location definitions.',
      };
    }

    for (const loc of payload.locations) {
      const item = loc as Record<string, unknown>;
      if (typeof item._id !== 'string' || typeof item.title !== 'string') {
        return {
          valid: false,
          error: 'Invalid location entry: missing _id or title.',
        };
      }
    }

    return {
      valid: true,
      version: parsed.version,
      checksum: parsed.checksum,
      contentData: parsed,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to parse package manifest.';
    return {valid: false, error: message};
  }
}

export async function backupCurrentContent(): Promise<string> {
  const snapshot = exportAllContentSnapshot();
  await RNFS.writeFile(BACKUP_FILE_PATH, JSON.stringify(snapshot, null, 2), 'utf8');
  return BACKUP_FILE_PATH;
}

export async function hasContentBackup(): Promise<boolean> {
  return RNFS.exists(BACKUP_FILE_PATH);
}

export function applyContentJSON(
  contentJSON: Record<string, unknown>,
  realm: Realm,
): void {
  const source =
    contentJSON.content && typeof contentJSON.content === 'object'
      ? (contentJSON.content as Record<string, unknown>)
      : contentJSON;
  const rawSyncedPin = source.adminPin ?? contentJSON.adminPin;
  const cleanSyncedPin =
    typeof rawSyncedPin === 'string' || typeof rawSyncedPin === 'number'
      ? String(rawSyncedPin).trim()
      : '';
  const validSyncedPin = /^\d{4,12}$/.test(cleanSyncedPin)
    ? cleanSyncedPin
    : null;

  const payload = extractPayload(contentJSON);
  const now = new Date().toISOString();
  const version =
    typeof contentJSON.version === 'string' ? contentJSON.version : '1.0.0';
  const checksum =
    typeof contentJSON.checksum === 'string'
      ? contentJSON.checksum
      : 'unverified';

  realm.write(() => {
    for (const loc of payload.locations) {
      const item = loc as Record<string, unknown>;
      realm.create(
        'LocationObj',
        {
          _id: String(item._id),
          title: String(item.title),
          shortIntro: item.shortIntro ? String(item.shortIntro) : undefined,
          displayOrder: Number(item.displayOrder ?? 1),
          updatedAt: item.updatedAt ? String(item.updatedAt) : now,
          mapX: typeof item.mapX === 'number' ? item.mapX : undefined,
          mapY: typeof item.mapY === 'number' ? item.mapY : undefined,
        },
        Realm.UpdateMode.Modified,
      );
    }

    for (const sec of payload.sections) {
      const item = sec as Record<string, unknown>;
      realm.create(
        'SectionObj',
        {
          _id: String(item._id),
          locationId: String(item.locationId),
          title: String(item.title),
          description:
            typeof item.description === 'string' && item.description.trim()
              ? item.description.trim()
              : undefined,
          layoutType:
            item.layoutType === 'accordion' ? 'accordion' : 'standard',
          displayOrder: Number(item.displayOrder ?? 1),
        },
        Realm.UpdateMode.Modified,
      );
    }

    for (const secImg of payload.sectionImages) {
      const item = secImg as Record<string, unknown>;
      if (!item.sectionId || !item.localPath) {
        continue;
      }
      const secId = String(item.sectionId);
      realm.create(
        'SectionImageObj',
        {
          _id: secId,
          sectionId: secId,
          localPath: String(item.localPath),
          updatedAt: item.updatedAt ? String(item.updatedAt) : now,
        },
        Realm.UpdateMode.Modified,
      );
    }

    for (const ip of payload.infoPoints) {
      const item = ip as Record<string, unknown>;
      realm.create(
        'InfoPointObj',
        {
          _id: String(item._id),
          sectionId: String(item.sectionId),
          title: String(item.title),
          body: String(item.body ?? ''),
          bodyHtml:
            typeof item.bodyHtml === 'string' && item.bodyHtml.trim()
              ? item.bodyHtml.trim()
              : undefined,
          ttsText: String(item.ttsText ?? item.body ?? ''),
          displayOrder: Number(item.displayOrder ?? 1),
        },
        Realm.UpdateMode.Modified,
      );
    }

    for (const img of payload.images) {
      const item = img as Record<string, unknown>;
      let rawMarks: unknown = item.highlightMarks ?? item.highlightMarksJson;
      if (typeof rawMarks === 'string' && rawMarks.trim()) {
        try {
          rawMarks = JSON.parse(rawMarks);
        } catch {
          rawMarks = null;
        }
      }
      const validMarks = Array.isArray(rawMarks)
        ? rawMarks.filter(
            (m): m is Record<string, unknown> =>
              Boolean(m) &&
              typeof m === 'object' &&
              typeof (m as Record<string, unknown>).x === 'number' &&
              typeof (m as Record<string, unknown>).w === 'number' &&
              ((m as Record<string, unknown>).w as number) > 0,
          )
        : [];
      const firstMark = validMarks[0];
      const linkedPhrases = normalizeLinkedPhrases(
        item.linkedPhrases ?? item.linkedPhrasesJson,
        item.linkedPhrase,
      );

      realm.create(
        'ImageObj',
        {
          _id: String(item._id),
          infoPointId: String(item.infoPointId),
          localPath: String(item.localPath),
          caption: item.caption ? String(item.caption) : undefined,
          displayOrder: Number(item.displayOrder ?? 1),
          linkedSentenceIndex:
            typeof item.linkedSentenceIndex === 'number' &&
            item.linkedSentenceIndex > 0
              ? Math.round(item.linkedSentenceIndex)
              : undefined,
          linkedEndSentenceIndex:
            typeof item.linkedEndSentenceIndex === 'number' &&
            item.linkedEndSentenceIndex > 0
              ? Math.round(item.linkedEndSentenceIndex)
              : undefined,
          linkedPhrase: linkedPhrases[0],
          linkedPhrasesJson:
            linkedPhrases.length > 0
              ? JSON.stringify(linkedPhrases)
              : undefined,
          linkedEndPhrase:
            typeof item.linkedEndPhrase === 'string' &&
            item.linkedEndPhrase.trim()
              ? item.linkedEndPhrase.trim()
              : undefined,
          linkedPhraseEndMode:
            typeof item.linkedPhraseEndMode === 'string' &&
            item.linkedPhraseEndMode.trim()
              ? item.linkedPhraseEndMode.trim()
              : undefined,
          linkedCharStart:
            typeof item.linkedCharStart === 'number' && item.linkedCharStart >= 0
              ? Math.round(item.linkedCharStart)
              : undefined,
          linkedCharEnd:
            typeof item.linkedCharEnd === 'number' && item.linkedCharEnd >= 0
              ? Math.round(item.linkedCharEnd)
              : undefined,
          autoCloseOnEnd:
            typeof item.autoCloseOnEnd === 'boolean'
              ? item.autoCloseOnEnd
              : true,
          highlightX:
            typeof firstMark?.x === 'number'
              ? firstMark.x
              : typeof item.highlightX === 'number'
                ? item.highlightX
                : undefined,
          highlightY:
            typeof firstMark?.y === 'number'
              ? firstMark.y
              : typeof item.highlightY === 'number'
                ? item.highlightY
                : undefined,
          highlightW:
            typeof firstMark?.w === 'number'
              ? firstMark.w
              : typeof item.highlightW === 'number'
                ? item.highlightW
                : undefined,
          highlightH:
            typeof firstMark?.h === 'number'
              ? firstMark.h
              : typeof item.highlightH === 'number'
                ? item.highlightH
                : undefined,
          highlightLabel:
            typeof firstMark?.label === 'string' && firstMark.label.trim()
              ? firstMark.label.trim()
              : item.highlightLabel
                ? String(item.highlightLabel)
                : undefined,
          highlightMarksJson:
            validMarks.length > 0 ? JSON.stringify(validMarks) : undefined,
        },
        Realm.UpdateMode.Modified,
      );
    }

    for (const step of payload.guidanceSteps) {
      const item = step as Record<string, unknown>;
      realm.create(
        'GuidanceStepObj',
        {
          _id: String(item._id),
          locationId: String(item.locationId),
          stepOrder: Number(item.stepOrder ?? 1),
          narrationText: String(item.narrationText ?? ''),
          highlightTarget: String(item.highlightTarget ?? 'cockpit'),
        },
        Realm.UpdateMode.Modified,
      );
    }

    for (const tr of payload.translations) {
      const item = tr as Record<string, unknown>;
      realm.create(
        'TranslationObj',
        {
          _id: String(item._id),
          entityType: String(item.entityType),
          entityId: String(item.entityId),
          field: String(item.field),
          language: String(item.language),
          value: String(item.value),
        },
        Realm.UpdateMode.Modified,
      );
    }

    realm.create('ContentVersionObj', {
      _id: new Realm.BSON.ObjectId(),
      version,
      appliedAt: now,
      checksum,
    });
  });

  if (validSyncedPin) {
    useSettingsStore.getState().setAdminPin(validSyncedPin);
  }
}

export function replaceContentFromBundle(
  contentJSON: Record<string, unknown>,
  realm: Realm,
): void {
  const source =
    contentJSON.content && typeof contentJSON.content === 'object'
      ? (contentJSON.content as Record<string, unknown>)
      : contentJSON;
  const rawSyncedPin = source.adminPin ?? contentJSON.adminPin;
  const cleanSyncedPin =
    typeof rawSyncedPin === 'string' || typeof rawSyncedPin === 'number'
      ? String(rawSyncedPin).trim()
      : '';
  const validSyncedPin = /^\d{4,12}$/.test(cleanSyncedPin)
    ? cleanSyncedPin
    : null;

  const payload = extractPayload(contentJSON);
  if (payload.locations.length === 0) {
    throw new Error('Sync bundle contains no locations; aborting update.');
  }

  const hasAuthoritativeSectionImages = Array.isArray(contentJSON.sectionImages);

  realm.write(() => {
    realm.delete(realm.objects('LocationObj'));
    realm.delete(realm.objects('SectionObj'));
    if (hasAuthoritativeSectionImages) {
      realm.delete(realm.objects('SectionImageObj'));
    }
    realm.delete(realm.objects('InfoPointObj'));
    realm.delete(realm.objects('ImageObj'));
    realm.delete(realm.objects('GuidanceStepObj'));
    realm.delete(realm.objects('TranslationObj'));
  });

  applyContentJSON(contentJSON, realm);
  pruneOrphanSectionImages();
}

export async function rollbackContent(
  realm: Realm,
): Promise<{success: boolean; version?: string; error?: string}> {
  try {
    const exists = await RNFS.exists(BACKUP_FILE_PATH);
    if (!exists) {
      return {success: false, error: 'No previous backup package found.'};
    }
    const raw = await RNFS.readFile(BACKUP_FILE_PATH, 'utf8');
    const snapshot = JSON.parse(raw) as Record<string, unknown>;

    realm.write(() => {
      realm.delete(realm.objects('LocationObj'));
      realm.delete(realm.objects('SectionObj'));
      realm.delete(realm.objects('InfoPointObj'));
      realm.delete(realm.objects('ImageObj'));
      realm.delete(realm.objects('GuidanceStepObj'));
    });

    applyContentJSON(snapshot, realm);
    pruneOrphanSectionImages();
    return {
      success: true,
      version: typeof snapshot.version === 'string' ? snapshot.version : '1.0.0',
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Rollback operation failed.';
    return {success: false, error: message};
  }
}
