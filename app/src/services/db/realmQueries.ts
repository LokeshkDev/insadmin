import Realm from 'realm';
import {getRealm} from './realmConfig';
import {normalizeLinkedPhrases} from '../../utils/phraseMatch';
import {
  GuidanceStep,
  ImageHighlightMark,
  ImageItem,
  InfoPoint,
  Location,
  Section,
  SectionImage,
} from '../../store/contentStore';

function normalizeMarksList(
  rawList: unknown,
  legacy?: {
    highlightX?: unknown;
    highlightY?: unknown;
    highlightW?: unknown;
    highlightH?: unknown;
    highlightLabel?: unknown;
  },
): ImageHighlightMark[] {
  let list: unknown = rawList;
  if (typeof rawList === 'string' && rawList.trim()) {
    try {
      list = JSON.parse(rawList);
    } catch {
      list = null;
    }
  }
  const result: ImageHighlightMark[] = [];
  if (Array.isArray(list)) {
    for (const item of list) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const obj = item as Record<string, unknown>;
      const x = typeof obj.x === 'number' ? obj.x : Number(obj.x);
      const y = typeof obj.y === 'number' ? obj.y : Number(obj.y);
      const w = typeof obj.w === 'number' ? obj.w : Number(obj.w);
      const h = typeof obj.h === 'number' ? obj.h : Number(obj.h);
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(w) ||
        !Number.isFinite(h) ||
        w <= 0 ||
        h <= 0
      ) {
        continue;
      }
      const cx = Math.max(0, Math.min(1, x));
      const cy = Math.max(0, Math.min(1, y));
      const rawAngle =
        typeof obj.arrowAngle === 'number'
          ? obj.arrowAngle
          : Number(obj.arrowAngle);
      const arrowAngle =
        obj.arrowAngle !== undefined &&
        obj.arrowAngle !== null &&
        obj.arrowAngle !== '' &&
        Number.isFinite(rawAngle)
          ? ((Math.round(rawAngle) % 360) + 360) % 360
          : undefined;
      result.push({
        x: cx,
        y: cy,
        w: Math.min(1 - cx, w),
        h: Math.min(1 - cy, h),
        label:
          typeof obj.label === 'string' && obj.label.trim()
            ? obj.label.trim()
            : undefined,
        ...(arrowAngle !== undefined ? {arrowAngle} : {}),
      });
    }
  }
  if (result.length === 0 && legacy) {
    const lx = legacy.highlightX;
    const ly = legacy.highlightY;
    const lw = legacy.highlightW;
    const lh = legacy.highlightH;
    if (
      typeof lx === 'number' &&
      typeof lw === 'number' &&
      lw > 0 &&
      typeof lh === 'number' &&
      lh > 0
    ) {
      result.push({
        x: lx,
        y: typeof ly === 'number' ? ly : 0.35,
        w: lw,
        h: lh,
        label:
          typeof legacy.highlightLabel === 'string' &&
          legacy.highlightLabel.trim()
            ? legacy.highlightLabel.trim()
            : undefined,
      });
    }
  }
  return result;
}

export interface DeviceConfigRecord {
  _id: string;
  assignedLocation: string;
  deviceName?: string;
  kioskMode: boolean;
}

export interface ContentVersionRecord {
  _id: string;
  version: string;
  appliedAt: string;
  checksum: string;
}

function generateStringId(prefix: string): string {
  const rand = Math.random().toString(36).substring(2, 10);
  const stamp = Date.now().toString(36);
  return `${prefix}_${rand}_${stamp}`;
}

export function getLocations(): Location[] {
  const realm = getRealm();
  const rows = realm.objects('LocationObj').sorted('displayOrder');
  return rows.map(item => ({
    _id: String(item._id),
    title: String(item.title),
    shortIntro: item.shortIntro ? String(item.shortIntro) : undefined,
    displayOrder: Number(item.displayOrder),
    updatedAt: String(item.updatedAt),
    mapX: typeof item.mapX === 'number' ? Number(item.mapX) : undefined,
    mapY: typeof item.mapY === 'number' ? Number(item.mapY) : undefined,
  }));
}

export function getLocationById(locationId: string): Location | null {
  const realm = getRealm();
  const item = realm.objectForPrimaryKey('LocationObj', locationId);
  if (!item) {
    return null;
  }
  return {
    _id: String(item._id),
    title: String(item.title),
    shortIntro: item.shortIntro ? String(item.shortIntro) : undefined,
    displayOrder: Number(item.displayOrder),
    updatedAt: String(item.updatedAt),
    mapX: typeof item.mapX === 'number' ? Number(item.mapX) : undefined,
    mapY: typeof item.mapY === 'number' ? Number(item.mapY) : undefined,
  };
}

export function updateLocation(
  locationId: string,
  updates: {
    title?: string;
    shortIntro?: string;
    displayOrder?: number;
    mapX?: number | null;
    mapY?: number | null;
  },
): void {
  const realm = getRealm();
  realm.write(() => {
    const existing = realm.objectForPrimaryKey('LocationObj', locationId);
    if (!existing) {
      return;
    }
    if (updates.title !== undefined) {
      existing.title = updates.title;
    }
    if (updates.shortIntro !== undefined) {
      existing.shortIntro = updates.shortIntro;
    }
    if (updates.displayOrder !== undefined) {
      existing.displayOrder = updates.displayOrder;
    }
    if (updates.mapX !== undefined) {
      existing.mapX = updates.mapX === null ? undefined : updates.mapX;
    }
    if (updates.mapY !== undefined) {
      existing.mapY = updates.mapY === null ? undefined : updates.mapY;
    }
    existing.updatedAt = new Date().toISOString();
  });
}

export function deleteLocation(locationId: string): void {
  const realm = getRealm();
  realm.write(() => {
    const secs = realm
      .objects('SectionObj')
      .filtered('locationId == $0', locationId);
    for (const sec of secs) {
      const pts = realm
        .objects('InfoPointObj')
        .filtered('sectionId == $0', String(sec._id));
      for (const pt of pts) {
        const imgs = realm
          .objects('ImageObj')
          .filtered('infoPointId == $0', String(pt._id));
        realm.delete(imgs);
      }
      realm.delete(pts);
      realm.delete(
        realm
          .objects('SectionImageObj')
          .filtered('sectionId == $0', String(sec._id)),
      );
    }
    realm.delete(secs);
    const guides = realm
      .objects('GuidanceStepObj')
      .filtered('locationId == $0', locationId);
    realm.delete(guides);
    const loc = realm.objectForPrimaryKey('LocationObj', locationId);
    if (loc) {
      realm.delete(loc);
    }
  });
}

export function upsertLocation(location: {
  _id?: string;
  title: string;
  shortIntro?: string;
  displayOrder?: number;
  mapX?: number;
  mapY?: number;
}): Location {
  const realm = getRealm();
  const existingCount = getLocations().length;
  const record: Location = {
    _id: location._id || generateStringId('loc'),
    title: location.title,
    shortIntro: location.shortIntro,
    displayOrder: location.displayOrder ?? existingCount + 1,
    updatedAt: new Date().toISOString(),
    mapX: location.mapX,
    mapY: location.mapY,
  };
  realm.write(() => {
    realm.create('LocationObj', record, Realm.UpdateMode.Modified);
  });
  return record;
}

export function getSections(locationId: string): Section[] {
  const realm = getRealm();
  const rows = realm
    .objects('SectionObj')
    .filtered('locationId == $0', locationId)
    .sorted('displayOrder');
  return rows.map(item => ({
    _id: String(item._id),
    locationId: String(item.locationId),
    title: String(item.title),
    description: item.description ? String(item.description) : undefined,
    layoutType:
      item.layoutType === 'accordion' ? 'accordion' : 'standard',
    displayOrder: Number(item.displayOrder),
  }));
}

export function upsertSection(section: {
  _id?: string;
  locationId: string;
  title: string;
  description?: string;
  layoutType?: 'standard' | 'accordion';
  displayOrder?: number;
}): Section {
  const realm = getRealm();
  const existingCount = getSections(section.locationId).length;
  const record: Section = {
    _id: section._id || generateStringId('sec'),
    locationId: section.locationId,
    title: section.title,
    description:
      section.description !== undefined
        ? section.description.trim() || undefined
        : undefined,
    layoutType: section.layoutType === 'accordion' ? 'accordion' : 'standard',
    displayOrder: section.displayOrder ?? existingCount + 1,
  };
  realm.write(() => {
    realm.create('SectionObj', record, Realm.UpdateMode.Modified);
  });
  return record;
}

export function deleteSection(sectionId: string): void {
  const realm = getRealm();
  realm.write(() => {
    const points = realm
      .objects('InfoPointObj')
      .filtered('sectionId == $0', sectionId);
    for (const pt of points) {
      const imgs = realm
        .objects('ImageObj')
        .filtered('infoPointId == $0', String(pt._id));
      realm.delete(imgs);
    }
    realm.delete(points);
    realm.delete(
      realm
        .objects('SectionImageObj')
        .filtered('sectionId == $0', sectionId),
    );
    const sec = realm.objectForPrimaryKey('SectionObj', sectionId);
    if (sec) {
      realm.delete(sec);
    }
  });
}

export function getSectionImage(sectionId: string): SectionImage | null {
  const realm = getRealm();
  const item = realm.objectForPrimaryKey('SectionImageObj', sectionId);
  if (!item) {
    return null;
  }
  return {
    _id: String(item._id),
    sectionId: String(item.sectionId),
    localPath: String(item.localPath),
    updatedAt: String(item.updatedAt),
  };
}

export function getEffectiveSectionMainImagePath(sectionId: string): {
  localPath: string | null;
  isCover: boolean;
} {
  if (!sectionId) {
    return {localPath: null, isCover: false};
  }
  const cover = getSectionImage(sectionId)?.localPath;
  if (cover && cover.trim()) {
    return {localPath: cover, isCover: true};
  }
  const points = getInfoPoints(sectionId);
  for (const pt of points) {
    const imgs = getImages(pt._id);
    if (imgs.length > 0 && imgs[0].localPath) {
      return {localPath: imgs[0].localPath, isCover: false};
    }
  }
  return {localPath: null, isCover: false};
}

export function getAllSectionImages(): Record<string, string> {
  const realm = getRealm();
  const rows = realm.objects('SectionImageObj');
  const result: Record<string, string> = {};
  for (const row of rows) {
    result[String(row.sectionId)] = String(row.localPath);
  }
  return result;
}

export function upsertSectionImage(
  sectionId: string,
  localPath: string,
): SectionImage {
  const realm = getRealm();
  const record: SectionImage = {
    _id: sectionId,
    sectionId,
    localPath,
    updatedAt: new Date().toISOString(),
  };
  realm.write(() => {
    realm.create('SectionImageObj', record, Realm.UpdateMode.Modified);
  });
  return record;
}

export function deleteSectionImage(sectionId: string): void {
  const realm = getRealm();
  realm.write(() => {
    const item = realm.objectForPrimaryKey('SectionImageObj', sectionId);
    if (item) {
      realm.delete(item);
    }
  });
}

export function pruneOrphanSectionImages(): void {
  const realm = getRealm();
  realm.write(() => {
    const rows = realm.objects('SectionImageObj');
    for (const row of rows) {
      const section = realm.objectForPrimaryKey(
        'SectionObj',
        String(row.sectionId),
      );
      if (!section) {
        realm.delete(row);
      }
    }
  });
}

export function getInfoPoints(sectionId: string): InfoPoint[] {
  const realm = getRealm();
  const rows = realm
    .objects('InfoPointObj')
    .filtered('sectionId == $0', sectionId)
    .sorted('displayOrder');
  return rows.map(item => ({
    _id: String(item._id),
    sectionId: String(item.sectionId),
    title: String(item.title),
    body: String(item.body),
    bodyHtml: item.bodyHtml ? String(item.bodyHtml) : undefined,
    ttsText: String(item.ttsText),
    displayOrder: Number(item.displayOrder),
  }));
}

export function getAllInfoPoints(): InfoPoint[] {
  const realm = getRealm();
  const rows = realm.objects('InfoPointObj').sorted('displayOrder');
  return rows.map(item => ({
    _id: String(item._id),
    sectionId: String(item.sectionId),
    title: String(item.title),
    body: String(item.body),
    bodyHtml: item.bodyHtml ? String(item.bodyHtml) : undefined,
    ttsText: String(item.ttsText),
    displayOrder: Number(item.displayOrder),
  }));
}

export function upsertInfoPoint(infoPoint: {
  _id?: string;
  sectionId: string;
  title: string;
  body: string;
  bodyHtml?: string;
  ttsText: string;
  displayOrder?: number;
}): InfoPoint {
  const realm = getRealm();
  const existingCount = getInfoPoints(infoPoint.sectionId).length;
  const record: InfoPoint = {
    _id: infoPoint._id || generateStringId('ip'),
    sectionId: infoPoint.sectionId,
    title: infoPoint.title,
    body: infoPoint.body,
    bodyHtml:
      typeof infoPoint.bodyHtml === 'string' && infoPoint.bodyHtml.trim()
        ? infoPoint.bodyHtml.trim()
        : undefined,
    ttsText: infoPoint.ttsText,
    displayOrder: infoPoint.displayOrder ?? existingCount + 1,
  };
  realm.write(() => {
    realm.create('InfoPointObj', record, Realm.UpdateMode.Modified);
  });
  return record;
}

export function deleteInfoPoint(infoPointId: string): void {
  const realm = getRealm();
  realm.write(() => {
    const imgs = realm
      .objects('ImageObj')
      .filtered('infoPointId == $0', infoPointId);
    realm.delete(imgs);
    const ip = realm.objectForPrimaryKey('InfoPointObj', infoPointId);
    if (ip) {
      realm.delete(ip);
    }
  });
}

export function getImages(infoPointId: string): ImageItem[] {
  const realm = getRealm();
  const rows = realm
    .objects('ImageObj')
    .filtered('infoPointId == $0', infoPointId)
    .sorted('displayOrder');
  return rows.map(item => {
    const marks = normalizeMarksList(item.highlightMarksJson, {
      highlightX: item.highlightX,
      highlightY: item.highlightY,
      highlightW: item.highlightW,
      highlightH: item.highlightH,
      highlightLabel: item.highlightLabel,
    });
    const first = marks[0];
    const linkedPhrases = normalizeLinkedPhrases(
      item.linkedPhrasesJson,
      item.linkedPhrase,
    );
    return {
      _id: String(item._id),
      infoPointId: String(item.infoPointId),
      localPath: String(item.localPath),
      caption: item.caption ? String(item.caption) : undefined,
      displayOrder: Number(item.displayOrder),
      linkedSentenceIndex:
        typeof item.linkedSentenceIndex === 'number'
          ? Number(item.linkedSentenceIndex)
          : undefined,
      linkedEndSentenceIndex:
        typeof item.linkedEndSentenceIndex === 'number'
          ? Number(item.linkedEndSentenceIndex)
          : undefined,
      linkedPhrase: linkedPhrases[0],
      linkedPhrases,
      linkedEndPhrase: item.linkedEndPhrase
        ? String(item.linkedEndPhrase)
        : undefined,
      linkedPhraseEndMode: item.linkedPhraseEndMode
        ? String(item.linkedPhraseEndMode)
        : undefined,
      linkedCharStart:
        typeof item.linkedCharStart === 'number'
          ? Number(item.linkedCharStart)
          : undefined,
      linkedCharEnd:
        typeof item.linkedCharEnd === 'number'
          ? Number(item.linkedCharEnd)
          : undefined,
      autoCloseOnEnd:
        typeof item.autoCloseOnEnd === 'boolean' ? item.autoCloseOnEnd : true,
      highlightX: first
        ? first.x
        : typeof item.highlightX === 'number'
          ? Number(item.highlightX)
          : undefined,
      highlightY: first
        ? first.y
        : typeof item.highlightY === 'number'
          ? Number(item.highlightY)
          : undefined,
      highlightW: first
        ? first.w
        : typeof item.highlightW === 'number'
          ? Number(item.highlightW)
          : undefined,
      highlightH: first
        ? first.h
        : typeof item.highlightH === 'number'
          ? Number(item.highlightH)
          : undefined,
      highlightLabel: first?.label
        ? first.label
        : item.highlightLabel
          ? String(item.highlightLabel)
          : undefined,
      highlightMarks: marks,
    };
  });
}

export function upsertImage(image: {
  _id?: string;
  infoPointId: string;
  localPath: string;
  caption?: string;
  displayOrder?: number;
  linkedSentenceIndex?: number | null;
  linkedEndSentenceIndex?: number | null;
  linkedPhrase?: string | null;
  linkedPhrases?: string[] | null;
  linkedEndPhrase?: string | null;
  linkedPhraseEndMode?: string | null;
  linkedCharStart?: number | null;
  linkedCharEnd?: number | null;
  autoCloseOnEnd?: boolean | null;
  highlightX?: number | null;
  highlightY?: number | null;
  highlightW?: number | null;
  highlightH?: number | null;
  highlightLabel?: string | null;
  highlightMarks?: ImageHighlightMark[] | null;
}): ImageItem {
  const realm = getRealm();
  const existingCount = getImages(image.infoPointId).length;
  const parsedSentenceIdx =
    typeof image.linkedSentenceIndex === 'number' &&
    image.linkedSentenceIndex > 0
      ? Math.round(image.linkedSentenceIndex)
      : undefined;
  const parsedEndSentenceIdx =
    parsedSentenceIdx &&
    typeof image.linkedEndSentenceIndex === 'number' &&
    image.linkedEndSentenceIndex >= parsedSentenceIdx
      ? Math.round(image.linkedEndSentenceIndex)
      : undefined;

  const marks =
    image.highlightMarks !== undefined
      ? image.highlightMarks === null
        ? []
        : normalizeMarksList(image.highlightMarks)
      : normalizeMarksList(undefined, {
          highlightX: image.highlightX,
          highlightY: image.highlightY,
          highlightW: image.highlightW,
          highlightH: image.highlightH,
          highlightLabel: image.highlightLabel,
        });
  const first = marks[0];
  const normalizedPhrases = normalizeLinkedPhrases(
    image.linkedPhrases,
    image.linkedPhrase,
  );

  const baseRecord = {
    _id: image._id || generateStringId('img'),
    infoPointId: image.infoPointId,
    localPath: image.localPath,
    caption: image.caption,
    displayOrder: image.displayOrder ?? existingCount + 1,
    linkedSentenceIndex: parsedSentenceIdx,
    linkedEndSentenceIndex: parsedEndSentenceIdx,
    linkedPhrase: normalizedPhrases[0],
    linkedEndPhrase: image.linkedEndPhrase
      ? image.linkedEndPhrase.trim()
      : undefined,
    linkedPhraseEndMode: image.linkedPhraseEndMode
      ? image.linkedPhraseEndMode.trim()
      : undefined,
    linkedCharStart:
      typeof image.linkedCharStart === 'number' && image.linkedCharStart >= 0
        ? Math.round(image.linkedCharStart)
        : undefined,
    linkedCharEnd:
      typeof image.linkedCharEnd === 'number' && image.linkedCharEnd >= 0
        ? Math.round(image.linkedCharEnd)
        : undefined,
    autoCloseOnEnd:
      typeof image.autoCloseOnEnd === 'boolean' ? image.autoCloseOnEnd : true,
    highlightX: first ? first.x : undefined,
    highlightY: first ? first.y : undefined,
    highlightW: first ? first.w : undefined,
    highlightH: first ? first.h : undefined,
    highlightLabel: first?.label ? first.label : undefined,
  };

  realm.write(() => {
    realm.create(
      'ImageObj',
      {
        ...baseRecord,
        linkedPhrasesJson:
          normalizedPhrases.length > 0
            ? JSON.stringify(normalizedPhrases)
            : undefined,
        highlightMarksJson: JSON.stringify(marks),
      },
      Realm.UpdateMode.Modified,
    );
  });

  return {
    ...baseRecord,
    linkedPhrases: normalizedPhrases,
    highlightMarks: marks,
  };
}

export function deleteImage(imageId: string): void {
  const realm = getRealm();
  realm.write(() => {
    const img = realm.objectForPrimaryKey('ImageObj', imageId);
    if (img) {
      realm.delete(img);
    }
  });
}

export interface LibraryImageEntry {
  _id: string;
  localPath: string;
  caption?: string;
  highlightX?: number;
  highlightY?: number;
  highlightW?: number;
  highlightH?: number;
  highlightLabel?: string;
  highlightMarks?: ImageHighlightMark[];
}

export function getAllLibraryImages(): LibraryImageEntry[] {
  const realm = getRealm();
  const seen = new Set<string>();
  const result: LibraryImageEntry[] = [];

  const imgRows = realm.objects('ImageObj');
  for (const item of imgRows) {
    const lp = String(item.localPath || '');
    if (!lp || seen.has(lp)) {
      continue;
    }
    seen.add(lp);
    const marks = normalizeMarksList(item.highlightMarksJson, {
      highlightX: item.highlightX,
      highlightY: item.highlightY,
      highlightW: item.highlightW,
      highlightH: item.highlightH,
      highlightLabel: item.highlightLabel,
    });
    result.push({
      _id: String(item._id),
      localPath: lp,
      caption: item.caption ? String(item.caption) : undefined,
      highlightX:
        typeof item.highlightX === 'number' ? Number(item.highlightX) : undefined,
      highlightY:
        typeof item.highlightY === 'number' ? Number(item.highlightY) : undefined,
      highlightW:
        typeof item.highlightW === 'number' ? Number(item.highlightW) : undefined,
      highlightH:
        typeof item.highlightH === 'number' ? Number(item.highlightH) : undefined,
      highlightLabel: item.highlightLabel ? String(item.highlightLabel) : undefined,
      highlightMarks: marks,
    });
  }

  const secRows = realm.objects('SectionImageObj');
  for (const row of secRows) {
    const lp = String(row.localPath || '');
    if (!lp || seen.has(lp)) {
      continue;
    }
    seen.add(lp);
    const sec = realm.objectForPrimaryKey('SectionObj', String(row.sectionId));
    result.push({
      _id: String(row._id),
      localPath: lp,
      caption: sec ? `${String(sec.title)} (Section)` : 'Section Image',
    });
  }

  return result;
}

export function getGuidanceSteps(locationId: string): GuidanceStep[] {
  const realm = getRealm();
  const rows = realm
    .objects('GuidanceStepObj')
    .filtered('locationId == $0', locationId)
    .sorted('stepOrder');
  return rows.map(item => ({
    _id: String(item._id),
    locationId: String(item.locationId),
    stepOrder: Number(item.stepOrder),
    narrationText: String(item.narrationText),
    highlightTarget: String(item.highlightTarget),
  }));
}

export function upsertGuidanceStep(step: {
  _id?: string;
  locationId: string;
  stepOrder?: number;
  narrationText: string;
  highlightTarget: string;
}): GuidanceStep {
  const realm = getRealm();
  const existingCount = getGuidanceSteps(step.locationId).length;
  const record: GuidanceStep = {
    _id: step._id || generateStringId('guid'),
    locationId: step.locationId,
    stepOrder: step.stepOrder ?? existingCount + 1,
    narrationText: step.narrationText,
    highlightTarget: step.highlightTarget,
  };
  realm.write(() => {
    realm.create('GuidanceStepObj', record, Realm.UpdateMode.Modified);
  });
  return record;
}

export function deleteGuidanceStep(stepId: string): void {
  const realm = getRealm();
  realm.write(() => {
    const step = realm.objectForPrimaryKey('GuidanceStepObj', stepId);
    if (step) {
      const locId = String(step.locationId);
      realm.delete(step);
      const remaining = realm
        .objects('GuidanceStepObj')
        .filtered('locationId == $0', locId)
        .sorted('stepOrder');
      remaining.forEach((item, idx) => {
        item.stepOrder = idx + 1;
      });
    }
  });
}

export function reorderGuidanceSteps(
  locationId: string,
  orderedIds: string[],
): void {
  const realm = getRealm();
  realm.write(() => {
    orderedIds.forEach((id, index) => {
      const item = realm.objectForPrimaryKey('GuidanceStepObj', id);
      if (item && String(item.locationId) === locationId) {
        item.stepOrder = index + 1;
      }
    });
  });
}

export function getTranslations(
  entityType: string,
  entityId: string,
  language: string,
): Record<string, string> {
  const realm = getRealm();
  const rows = realm
    .objects('TranslationObj')
    .filtered(
      'entityType == $0 && entityId == $1 && language == $2',
      entityType,
      entityId,
      language,
    );
  const result: Record<string, string> = {};
  for (const row of rows) {
    result[String(row.field)] = String(row.value);
  }
  return result;
}

export function getDeviceConfig(): DeviceConfigRecord | null {
  const realm = getRealm();
  const configs = realm.objects('DeviceConfig');
  if (configs.length === 0) {
    return null;
  }
  const first = configs[0];
  return {
    _id: String(first._id),
    assignedLocation: String(first.assignedLocation),
    deviceName: first.deviceName ? String(first.deviceName) : undefined,
    kioskMode: Boolean(first.kioskMode),
  };
}

export function setDeviceConfig(
  locationId: string,
  deviceName: string,
  kioskMode?: boolean,
): void {
  const realm = getRealm();
  realm.write(() => {
    const configs = realm.objects('DeviceConfig');
    if (configs.length > 0) {
      const existing = configs[0];
      existing.assignedLocation = locationId;
      existing.deviceName = deviceName;
      if (kioskMode !== undefined) {
        existing.kioskMode = kioskMode;
      }
    } else {
      realm.create('DeviceConfig', {
        _id: new Realm.BSON.ObjectId(),
        assignedLocation: locationId,
        deviceName,
        kioskMode: kioskMode ?? false,
      });
    }
  });
}

export function getContentVersion(): ContentVersionRecord | null {
  const realm = getRealm();
  const versions = realm.objects('ContentVersionObj').sorted('appliedAt', true);
  if (versions.length === 0) {
    return null;
  }
  const latest = versions[0];
  return {
    _id: String(latest._id),
    version: String(latest.version),
    appliedAt: String(latest.appliedAt),
    checksum: String(latest.checksum),
  };
}

export function upsertContentVersion(version: string, checksum: string): void {
  const realm = getRealm();
  realm.write(() => {
    const existing = realm
      .objects('ContentVersionObj')
      .filtered('version == $0', version);
    if (existing.length > 0) {
      existing[0].appliedAt = new Date().toISOString();
      existing[0].checksum = checksum;
    } else {
      realm.create('ContentVersionObj', {
        _id: new Realm.BSON.ObjectId(),
        version,
        appliedAt: new Date().toISOString(),
        checksum,
      });
    }
  });
}

export function exportAllContentSnapshot(): {
  version: string;
  checksum: string;
  locations: Location[];
  sections: Section[];
  infoPoints: InfoPoint[];
  images: ImageItem[];
  guidanceSteps: GuidanceStep[];
} {
  const realm = getRealm();
  const ver = getContentVersion();
  const locations = getLocations();
  const sections = realm
    .objects('SectionObj')
    .sorted('displayOrder')
    .map(item => ({
      _id: String(item._id),
      locationId: String(item.locationId),
      title: String(item.title),
      description: item.description ? String(item.description) : undefined,
      displayOrder: Number(item.displayOrder),
    }));
  const infoPoints = getAllInfoPoints();
  const images = realm
    .objects('ImageObj')
    .sorted('displayOrder')
    .map(item => {
      const marks = normalizeMarksList(item.highlightMarksJson, {
        highlightX: item.highlightX,
        highlightY: item.highlightY,
        highlightW: item.highlightW,
        highlightH: item.highlightH,
        highlightLabel: item.highlightLabel,
      });
      return {
        _id: String(item._id),
        infoPointId: String(item.infoPointId),
        localPath: String(item.localPath),
        caption: item.caption ? String(item.caption) : undefined,
        displayOrder: Number(item.displayOrder),
        linkedSentenceIndex:
          typeof item.linkedSentenceIndex === 'number'
            ? Number(item.linkedSentenceIndex)
            : undefined,
        linkedEndSentenceIndex:
          typeof item.linkedEndSentenceIndex === 'number'
            ? Number(item.linkedEndSentenceIndex)
            : undefined,
        ...(() => {
          const linkedPhrases = normalizeLinkedPhrases(
            item.linkedPhrasesJson,
            item.linkedPhrase,
          );
          return {
            linkedPhrase: linkedPhrases[0],
            linkedPhrases,
          };
        })(),
        linkedEndPhrase: item.linkedEndPhrase
          ? String(item.linkedEndPhrase)
          : undefined,
        linkedPhraseEndMode: item.linkedPhraseEndMode
          ? String(item.linkedPhraseEndMode)
          : undefined,
        linkedCharStart:
          typeof item.linkedCharStart === 'number'
            ? Number(item.linkedCharStart)
            : undefined,
        linkedCharEnd:
          typeof item.linkedCharEnd === 'number'
            ? Number(item.linkedCharEnd)
            : undefined,
        autoCloseOnEnd:
          typeof item.autoCloseOnEnd === 'boolean' ? item.autoCloseOnEnd : true,
        highlightX:
          typeof item.highlightX === 'number' ? Number(item.highlightX) : undefined,
        highlightY:
          typeof item.highlightY === 'number' ? Number(item.highlightY) : undefined,
        highlightW:
          typeof item.highlightW === 'number' ? Number(item.highlightW) : undefined,
        highlightH:
          typeof item.highlightH === 'number' ? Number(item.highlightH) : undefined,
        highlightLabel: item.highlightLabel
          ? String(item.highlightLabel)
          : undefined,
        highlightMarks: marks,
      };
    });
  const guidanceSteps = realm
    .objects('GuidanceStepObj')
    .sorted('stepOrder')
    .map(item => ({
      _id: String(item._id),
      locationId: String(item.locationId),
      stepOrder: Number(item.stepOrder),
      narrationText: String(item.narrationText),
      highlightTarget: String(item.highlightTarget),
    }));

  return {
    version: ver?.version ?? '1.0.0',
    checksum: ver?.checksum ?? 'snapshot',
    locations,
    sections,
    infoPoints,
    images,
    guidanceSteps,
  };
}

export function resetAndReseedDatabase(): void {
  const realm = getRealm();
  realm.write(() => {
    realm.delete(realm.objects('LocationObj'));
    realm.delete(realm.objects('SectionObj'));
    realm.delete(realm.objects('SectionImageObj'));
    realm.delete(realm.objects('InfoPointObj'));
    realm.delete(realm.objects('ImageObj'));
    realm.delete(realm.objects('GuidanceStepObj'));
    realm.delete(realm.objects('TranslationObj'));
    realm.delete(realm.objects('ContentVersionObj'));
    realm.delete(realm.objects('DeviceConfig'));
  });
  seedInitialData();
}

export function seedInitialData(): void {
  const realm = getRealm();
  const existingLocations = realm.objects('LocationObj');
  if (existingLocations.length > 0) {
    return;
  }

  const now = new Date().toISOString();

  const locationsSeed: Location[] = [
    {
      _id: 'cockpit',
      title: 'Flight Cockpit',
      shortIntro:
        'The nerve centre of the maritime patrol aircraft, housing twin glass flight decks and mission avionics controls.',
      displayOrder: 1,
      updatedAt: now,
    },
    {
      _id: 'nose',
      title: 'Nose & Radar',
      shortIntro:
        'Houses the multi-mode maritime surveillance radar, electro-optical turret housing, and forward avionics bay.',
      displayOrder: 2,
      updatedAt: now,
    },
    {
      _id: 'wingPort',
      title: 'Port Wing & Engines 1-2',
      shortIntro:
        'The port wing carries twin high-bypass turbofan engines, integral fuel tanks, and outer underwing hardpoints.',
      displayOrder: 3,
      updatedAt: now,
    },
    {
      _id: 'wingStbd',
      title: 'Starboard Wing & Engines 3-4',
      shortIntro:
        'Mirror of the port wing assembly, featuring engines three and four, anti-ice leading edges, and electronic support pods.',
      displayOrder: 4,
      updatedAt: now,
    },
    {
      _id: 'fuselage',
      title: 'Centre Fuselage',
      shortIntro:
        'The structural spine of the aircraft, enclosing tactical operator consoles, sonobuoy launchers, and the internal weapons bay.',
      displayOrder: 5,
      updatedAt: now,
    },
    {
      _id: 'tail',
      title: 'Tail & Empennage',
      shortIntro:
        'The tail assembly provides aerodynamic stability, houses the auxiliary power unit, and carries magnetic anomaly detection gear.',
      displayOrder: 6,
      updatedAt: now,
    },
  ];

  const sectionsSeed: Section[] = [
    {
      _id: 'sec_cockpit_1',
      locationId: 'cockpit',
      title: 'Flight Controls',
      displayOrder: 1,
    },
    {
      _id: 'sec_cockpit_2',
      locationId: 'cockpit',
      title: 'Cockpit Instrumentation',
      displayOrder: 2,
    },
    {
      _id: 'sec_nose_1',
      locationId: 'nose',
      title: 'Avionics Bay',
      displayOrder: 1,
    },
    {
      _id: 'sec_wingPort_1',
      locationId: 'wingPort',
      title: 'Engine Nacelles',
      displayOrder: 1,
    },
    {
      _id: 'sec_wingStbd_1',
      locationId: 'wingStbd',
      title: 'Engine Nacelles',
      displayOrder: 1,
    },
    {
      _id: 'sec_fuselage_1',
      locationId: 'fuselage',
      title: 'Weapons Bay & Fuel System',
      displayOrder: 1,
    },
    {
      _id: 'sec_tail_1',
      locationId: 'tail',
      title: 'Tail Assembly',
      displayOrder: 1,
    },
  ];

  const infoPointsSeed: InfoPoint[] = [
    {
      _id: 'ip_cockpit_1',
      sectionId: 'sec_cockpit_1',
      title: 'Dual Primary Flight Controls',
      body: 'Pilot and co-pilot stations feature dual control yokes, rudder pedals with toe brakes, and autothrottle quadrants designed for long-endurance low-altitude maritime patrol sorties lasting over ten hours.',
      ttsText:
        'Welcome to the Flight Cockpit. The pilot and co-pilot stations feature dual control yokes, rudder pedals with toe brakes, and autothrottle quadrants engineered for long-endurance low-altitude maritime patrol sorties.',
      displayOrder: 1,
    },
    {
      _id: 'ip_cockpit_2',
      sectionId: 'sec_cockpit_1',
      title: 'Head-Up & Multifunction Displays',
      body: 'Six large liquid-crystal multifunction displays integrate synthetic flight vectors, tactical navigation overlays, engine telemetry, and weather avoidance radar directly into the pilots primary scan.',
      ttsText:
        'Six liquid-crystal multifunction displays integrate flight vectors, tactical navigation overlays, engine telemetry, and weather radar directly into the pilots primary field of view.',
      displayOrder: 2,
    },
    {
      _id: 'ip_cockpit_3',
      sectionId: 'sec_cockpit_2',
      title: 'Emergency Standby & Crew Ergonomics',
      body: 'Independent battery-backed standby attitude and airspeed instruments sit at the centre pedestal, alongside armoured acoustic-insulated seats built to reduce fatigue during oceanic patrol missions.',
      ttsText:
        'Independent battery-backed standby instruments sit at the centre pedestal, complemented by ergonomic seats built to reduce crew fatigue on extended oceanic patrols.',
      displayOrder: 1,
    },
    {
      _id: 'ip_nose_1',
      sectionId: 'sec_nose_1',
      title: 'Maritime Surface Search Radar',
      body: 'Behind the composite dielectric radome sits an active electronically scanned array radar capable of detecting periscopes, small surface vessels, and sea-skimming targets at ranges exceeding 200 nautical miles.',
      ttsText:
        'Inside the nose radome sits a high-power maritime surface search radar capable of tracking small vessels and submarine periscopes across hundreds of nautical miles of open ocean.',
      displayOrder: 1,
    },
    {
      _id: 'ip_nose_2',
      sectionId: 'sec_nose_1',
      title: 'Forward Pressurized Avionics Compartment',
      body: 'The pressurized forward bay houses inertial navigation units, dual flight management computers, air-data probes, and liquid-cooled radar signal processors protected against salt-spray corrosion.',
      ttsText:
        'Beneath the radar sits the forward avionics bay containing dual inertial navigation units, mission computers, and salt-resistant cooling manifolds.',
      displayOrder: 2,
    },
    {
      _id: 'ip_wingPort_1',
      sectionId: 'sec_wingPort_1',
      title: 'Engines 1 & 2 High-Bypass Turbofans',
      body: 'Mounted on swept underwing pylons, engines one and two deliver over 27,000 pounds of thrust each while maintaining fuel efficiency for extended loiter speeds at 500 feet above sea level.',
      ttsText:
        'The port wing carries engines one and two, high-bypass turbofans delivering over twenty-seven thousand pounds of thrust each with low fuel consumption at maritime patrol altitudes.',
      displayOrder: 1,
    },
    {
      _id: 'ip_wingPort_2',
      sectionId: 'sec_wingPort_1',
      title: 'Port Wing De-Icing & Hardpoints',
      body: 'Thermal bleed-air ducts route hot compressor air along the port leading edge slats to prevent ice accretion in North Atlantic patrols, while reinforced hardpoints carry anti-ship missiles.',
      ttsText:
        'Hot compressor bleed air keeps the port wing leading edges clear of ice during cold-weather operations, while reinforced pylons beneath the wing carry anti-ship stores.',
      displayOrder: 2,
    },
    {
      _id: 'ip_wingStbd_1',
      sectionId: 'sec_wingStbd_1',
      title: 'Engines 3 & 4 Propulsion & Generators',
      body: 'Engines three and four mirror the port propulsion layout and each drive 90-kVA integrated drive generators that supply redundant electrical power to the aircrafts high-demand radar and acoustic processors.',
      ttsText:
        'On the starboard wing, engines three and four power dual integrated drive generators providing redundant electrical power for the aircrafts tactical radar and acoustic sensors.',
      displayOrder: 1,
    },
    {
      _id: 'ip_wingStbd_2',
      sectionId: 'sec_wingStbd_1',
      title: 'Raked Wingtips & ESM Sensors',
      body: 'Raked composite wingtips reduce vortex drag to extend patrol range by up to five percent, and house passive electronic support measure antennas for radar warning reception.',
      ttsText:
        'Raked wingtips reduce aerodynamic drag to extend mission endurance and house passive electronic support antennas along the wingtip fairings.',
      displayOrder: 2,
    },
    {
      _id: 'ip_fuselage_1',
      sectionId: 'sec_fuselage_1',
      title: 'Internal Rotary & Heated Weapons Bay',
      body: 'Located aft of the wing box, the thermally controlled internal weapons bay protects lightweight anti-submarine torpedoes, depth charges, and naval mines from extreme high-altitude temperatures prior to release.',
      ttsText:
        'The centre fuselage houses a heated internal weapons bay engineered to carry lightweight anti-submarine torpedoes and naval mines safely at high cruising altitudes.',
      displayOrder: 1,
    },
    {
      _id: 'ip_fuselage_2',
      sectionId: 'sec_fuselage_1',
      title: 'Integral Wing-Center Fuel & Sonobuoy Bay',
      body: 'Six interconnected bladder and integral centre-wing tanks store over 34,000 kilograms of jet fuel alongside rotary pneumatic chutes capable of launching over 120 acoustic sonobuoys.',
      ttsText:
        'Interconnected fuselage and centre-wing fuel tanks carry over thirty-four thousand kilograms of fuel alongside pneumatic sonobuoy launchers for undersea acoustic tracking.',
      displayOrder: 2,
    },
    {
      _id: 'ip_tail_1',
      sectionId: 'sec_tail_1',
      title: 'Vertical Fin, Rudder & Stabilizers',
      body: 'The swept vertical fin and variable-incidence horizontal stabilizer maintain directional trim during single-engine-out operations and low-speed sonobuoy drop passes over heavy seas.',
      ttsText:
        'The swept vertical fin and horizontal stabilizers provide positive directional control during low-altitude turns and single-engine-out patrol procedures.',
      displayOrder: 1,
    },
    {
      _id: 'ip_tail_2',
      sectionId: 'sec_tail_1',
      title: 'Auxiliary Power Unit & MAD Tail Boom',
      body: 'At the extreme aft cone sits the turbine Auxiliary Power Unit for autonomous ground starts on remote naval airfields, paired with a composite tail boom housing magnetic anomaly sensors.',
      ttsText:
        'At the rear of the tail sits the auxiliary power unit for self-contained airfield starts, together with the magnetic anomaly detector assembly.',
      displayOrder: 2,
    },
  ];

  const guidanceSeed: GuidanceStep[] = [
    {
      _id: 'guid_cockpit_1',
      locationId: 'cockpit',
      stepOrder: 1,
      narrationText:
        'You are standing at the Flight Cockpit exhibit. Look directly ahead at the dual glass-cockpit instrument panel and overhead circuit breaker console.',
      highlightTarget: 'cockpit',
    },
    {
      _id: 'guid_cockpit_2',
      locationId: 'cockpit',
      stepOrder: 2,
      narrationText:
        'Forward of the cockpit bulkhead lies the Nose and Radar radome, where the main maritime search array is mounted.',
      highlightTarget: 'nose',
    },
    {
      _id: 'guid_cockpit_3',
      locationId: 'cockpit',
      stepOrder: 3,
      narrationText:
        'Walk aft through the companionway behind you to enter the Centre Fuselage tactical mission deck and weapons bay display.',
      highlightTarget: 'fuselage',
    },
    {
      _id: 'guid_nose_1',
      locationId: 'nose',
      stepOrder: 1,
      narrationText:
        'At the Nose and Radar station, inspect the hinged composite radome revealing the planar array antenna in front of you.',
      highlightTarget: 'nose',
    },
    {
      _id: 'guid_nose_2',
      locationId: 'nose',
      stepOrder: 2,
      narrationText:
        'Look upward and aft toward the Flight Cockpit glazing to see where radar imagery is routed to the pilots.',
      highlightTarget: 'cockpit',
    },
    {
      _id: 'guid_wingPort_1',
      locationId: 'wingPort',
      stepOrder: 1,
      narrationText:
        'On your left under the Port Wing are Engines 1 and 2 suspended from aerodynamic pylons.',
      highlightTarget: 'wingPort',
    },
    {
      _id: 'guid_wingPort_2',
      locationId: 'wingPort',
      stepOrder: 2,
      narrationText:
        'Look inboard toward the Centre Fuselage to trace the heavy wing-box spar and central fuel manifold.',
      highlightTarget: 'fuselage',
    },
    {
      _id: 'guid_wingStbd_1',
      locationId: 'wingStbd',
      stepOrder: 1,
      narrationText:
        'Along the Starboard Wing you can examine Engines 3 and 4 with their acoustic-lined intake cowlings.',
      highlightTarget: 'wingStbd',
    },
    {
      _id: 'guid_wingStbd_2',
      locationId: 'wingStbd',
      stepOrder: 2,
      narrationText:
        'Follow the fuselage aft toward the Tail Empennage to continue to the final rear station.',
      highlightTarget: 'tail',
    },
    {
      _id: 'guid_fuselage_1',
      locationId: 'fuselage',
      stepOrder: 1,
      narrationText:
        'Here at the Centre Fuselage, look beneath the main deck to see the open internal weapons bay doors and torpedo racks.',
      highlightTarget: 'fuselage',
    },
    {
      _id: 'guid_fuselage_2',
      locationId: 'fuselage',
      stepOrder: 2,
      narrationText:
        'On either side, the Port and Starboard Wings connect into the reinforced centre wing box.',
      highlightTarget: 'wingPort',
    },
    {
      _id: 'guid_tail_1',
      locationId: 'tail',
      stepOrder: 1,
      narrationText:
        'At the Tail and Empennage station, look upward at the towering vertical stabilizer and rudder actuator fairing.',
      highlightTarget: 'tail',
    },
    {
      _id: 'guid_tail_2',
      locationId: 'tail',
      stepOrder: 2,
      narrationText:
        'Behind the ventral fin is the Auxiliary Power Unit exhaust duct; walk forward to revisit the Centre Fuselage.',
      highlightTarget: 'fuselage',
    },
  ];

  realm.write(() => {
    for (const loc of locationsSeed) {
      realm.create('LocationObj', loc, Realm.UpdateMode.Modified);
    }
    for (const sec of sectionsSeed) {
      realm.create('SectionObj', sec, Realm.UpdateMode.Modified);
    }
    for (const ip of infoPointsSeed) {
      realm.create('InfoPointObj', ip, Realm.UpdateMode.Modified);
    }
    for (const step of guidanceSeed) {
      realm.create('GuidanceStepObj', step, Realm.UpdateMode.Modified);
    }
    if (realm.objects('DeviceConfig').length === 0) {
      realm.create('DeviceConfig', {
        _id: new Realm.BSON.ObjectId(),
        assignedLocation: 'cockpit',
        deviceName: 'Kiosk-Cockpit-01',
        kioskMode: false,
      });
    }
    if (realm.objects('ContentVersionObj').length === 0) {
      realm.create('ContentVersionObj', {
        _id: new Realm.BSON.ObjectId(),
        version: '1.0.0',
        appliedAt: now,
        checksum: 'initial-seed-v1',
      });
    }
  });
}
