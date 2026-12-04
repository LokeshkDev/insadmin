import {create} from 'zustand';

export interface Location {
  _id: string;
  title: string;
  shortIntro?: string;
  displayOrder: number;
  updatedAt: string;
  mapX?: number;
  mapY?: number;
}

export interface Section {
  _id: string;
  locationId: string;
  title: string;
  description?: string;
  layoutType?: 'standard' | 'accordion';
  displayOrder: number;
}

export interface SectionImage {
  _id: string;
  sectionId: string;
  localPath: string;
  updatedAt: string;
}

export interface InfoPoint {
  _id: string;
  sectionId: string;
  title: string;
  body: string;
  bodyHtml?: string;
  ttsText: string;
  displayOrder: number;
}

export interface ImageHighlightMark {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  arrowAngle?: number;
}

export interface ImageItem {
  _id: string;
  infoPointId: string;
  localPath: string;
  caption?: string;
  displayOrder: number;
  linkedSentenceIndex?: number;
  linkedEndSentenceIndex?: number;
  linkedPhrase?: string;
  linkedPhrases?: string[];
  linkedEndPhrase?: string;
  linkedPhraseEndMode?: string;
  linkedCharStart?: number;
  linkedCharEnd?: number;
  autoCloseOnEnd?: boolean;
  highlightX?: number;
  highlightY?: number;
  highlightW?: number;
  highlightH?: number;
  highlightLabel?: string;
  highlightMarks?: ImageHighlightMark[];
}

export interface GuidanceStep {
  _id: string;
  locationId: string;
  stepOrder: number;
  narrationText: string;
  highlightTarget: string;
}

export interface ContentState {
  locations: Location[];
  sections: Section[];
  infoPoints: InfoPoint[];
  imagesByInfoPoint: Record<string, ImageItem[]>;
  selectedLocationId: string;
  selectedSectionId: string | null;
  selectedInfoPointId: string | null;
  contentRevision: number;
  isAutoSyncing: boolean;
  setLocations: (locations: Location[]) => void;
  setSections: (sections: Section[]) => void;
  setInfoPoints: (infoPoints: InfoPoint[]) => void;
  setImagesByInfoPoint: (imagesByInfoPoint: Record<string, ImageItem[]>) => void;
  setSelectedLocation: (locationId: string) => void;
  setSelectedSection: (sectionId: string | null) => void;
  setSelectedInfoPoint: (infoPointId: string | null) => void;
  bumpContentRevision: () => void;
  setIsAutoSyncing: (syncing: boolean) => void;
}

export const useContentStore = create<ContentState>(set => ({
  locations: [],
  sections: [],
  infoPoints: [],
  imagesByInfoPoint: {},
  selectedLocationId: 'cockpit',
  selectedSectionId: null,
  selectedInfoPointId: null,
  contentRevision: 0,
  isAutoSyncing: false,
  setLocations: locations => set({locations}),
  setSections: sections => set({sections}),
  setInfoPoints: infoPoints => set({infoPoints}),
  setImagesByInfoPoint: imagesByInfoPoint => set({imagesByInfoPoint}),
  setSelectedLocation: selectedLocationId =>
    set({
      selectedLocationId,
      selectedSectionId: null,
      selectedInfoPointId: null,
    }),
  setSelectedSection: selectedSectionId =>
    set({
      selectedSectionId,
      selectedInfoPointId: null,
    }),
  setSelectedInfoPoint: selectedInfoPointId => set({selectedInfoPointId}),
  bumpContentRevision: () =>
    set(state => ({contentRevision: state.contentRevision + 1})),
  setIsAutoSyncing: isAutoSyncing => set({isAutoSyncing}),
}));

export const contentStore = useContentStore;
export default useContentStore;
