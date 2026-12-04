export const LOCATION_IDS = [
  'cockpit',
  'nose',
  'wingPort',
  'wingStbd',
  'fuselage',
  'tail',
] as const;

export type LocationId = (typeof LOCATION_IDS)[number];

export interface ILocation {
  _id: string;
  title: string;
  shortIntro: string;
  displayOrder: number;
  updatedAt: Date;
  mapX?: number;
  mapY?: number;
}

export interface ISectionCoverImage {
  filename: string;
  localPath: string;
  mimeType?: string;
  data?: unknown;
  updatedAt?: Date;
}

export interface ISection {
  _id: string;
  locationId: string;
  title: string;
  description?: string;
  layoutType?: 'standard' | 'accordion';
  displayOrder: number;
  coverImage?: ISectionCoverImage | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IInfoPoint {
  _id: string;
  sectionId: string;
  title: string;
  body: string;
  bodyHtml?: string;
  ttsText: string;
  displayOrder: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IImageHighlightMark {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  arrowAngle?: number | null;
}

export interface IImage {
  _id: string;
  infoPointId: string;
  filename: string;
  originalName: string;
  localPath: string;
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
  mimeType?: string;
  data?: unknown;
  createdAt?: Date;
}

export interface IGuidanceStep {
  _id: string;
  locationId: string;
  stepOrder: number;
  narrationText: string;
  highlightTarget: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ITranslation {
  _id: string;
  entityType: string;
  entityId: string;
  field: string;
  language: string;
  value: string;
}

export interface IContentVersion {
  version: string;
  publishedAt: Date;
  checksum: string;
  packageFilename: string;
  isActive: boolean;
  notes: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IAdminUser {
  email: string;
  passwordHash: string;
  createdAt: Date;
}

export interface SyncCheckResponse {
  currentVersion: string;
  hasUpdate: boolean;
  latestVersion?: string;
  downloadUrl?: string;
  checksum?: string;
}

export interface ContentPackageManifest {
  version: string;
  generatedAt: string;
  files: string[];
  locationCount: number;
  checksum: string;
}

export interface JwtPayload {
  userId: string;
  email: string;
  iat?: number;
  exp?: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}
