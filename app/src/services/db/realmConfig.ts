import Realm from 'realm';

export const DeviceConfigSchema: Realm.ObjectSchema = {
  name: 'DeviceConfig',
  primaryKey: '_id',
  properties: {
    _id: 'objectId',
    assignedLocation: 'string',
    deviceName: 'string?',
    kioskMode: {type: 'bool', default: false},
  },
};

export const LocationSchema: Realm.ObjectSchema = {
  name: 'LocationObj',
  primaryKey: '_id',
  properties: {
    _id: 'string',
    title: 'string',
    shortIntro: 'string?',
    displayOrder: 'int',
    updatedAt: 'string',
    mapX: 'float?',
    mapY: 'float?',
  },
};

export const SectionSchema: Realm.ObjectSchema = {
  name: 'SectionObj',
  primaryKey: '_id',
  properties: {
    _id: 'string',
    locationId: 'string',
    title: 'string',
    description: 'string?',
    layoutType: 'string?',
    displayOrder: 'int',
  },
};

export const SectionImageSchema: Realm.ObjectSchema = {
  name: 'SectionImageObj',
  primaryKey: '_id',
  properties: {
    _id: 'string',
    sectionId: 'string',
    localPath: 'string',
    updatedAt: 'string',
  },
};

export const InfoPointSchema: Realm.ObjectSchema = {
  name: 'InfoPointObj',
  primaryKey: '_id',
  properties: {
    _id: 'string',
    sectionId: 'string',
    title: 'string',
    body: 'string',
    bodyHtml: 'string?',
    ttsText: 'string',
    displayOrder: 'int',
  },
};

export const ImageSchema: Realm.ObjectSchema = {
  name: 'ImageObj',
  primaryKey: '_id',
  properties: {
    _id: 'string',
    infoPointId: 'string',
    localPath: 'string',
    caption: 'string?',
    displayOrder: 'int',
    linkedSentenceIndex: 'int?',
    linkedEndSentenceIndex: 'int?',
    linkedPhrase: 'string?',
    linkedPhrasesJson: 'string?',
    linkedEndPhrase: 'string?',
    linkedPhraseEndMode: 'string?',
    linkedCharStart: 'int?',
    linkedCharEnd: 'int?',
    autoCloseOnEnd: 'bool?',
    highlightX: 'float?',
    highlightY: 'float?',
    highlightW: 'float?',
    highlightH: 'float?',
    highlightLabel: 'string?',
    highlightMarksJson: 'string?',
  },
};

export const GuidanceStepSchema: Realm.ObjectSchema = {
  name: 'GuidanceStepObj',
  primaryKey: '_id',
  properties: {
    _id: 'string',
    locationId: 'string',
    stepOrder: 'int',
    narrationText: 'string',
    highlightTarget: 'string',
  },
};

export const TranslationSchema: Realm.ObjectSchema = {
  name: 'TranslationObj',
  primaryKey: '_id',
  properties: {
    _id: 'string',
    entityType: 'string',
    entityId: 'string',
    field: 'string',
    language: 'string',
    value: 'string',
  },
};

export const ContentVersionSchema: Realm.ObjectSchema = {
  name: 'ContentVersionObj',
  primaryKey: '_id',
  properties: {
    _id: 'objectId',
    version: 'string',
    appliedAt: 'string',
    checksum: 'string',
  },
};

export const ALL_REALM_SCHEMAS: Realm.ObjectSchema[] = [
  DeviceConfigSchema,
  LocationSchema,
  SectionSchema,
  SectionImageSchema,
  InfoPointSchema,
  ImageSchema,
  GuidanceStepSchema,
  TranslationSchema,
  ContentVersionSchema,
];

const REALM_CONFIG: Realm.Configuration = {
  schema: ALL_REALM_SCHEMAS,
  schemaVersion: 10,
  onMigration: (_oldRealm: Realm, _newRealm: Realm) => {},
};

let realmInstance: Realm | null = null;

function ensureRealm(): Realm {
  if (!realmInstance || realmInstance.isClosed) {
    realmInstance = new Realm(REALM_CONFIG);
  }
  return realmInstance;
}

export async function openRealm(): Promise<Realm> {
  return ensureRealm();
}

export function getRealm(): Realm {
  return ensureRealm();
}

export function closeRealm(): void {
  if (realmInstance && !realmInstance.isClosed) {
    realmInstance.close();
  }
  realmInstance = null;
}
