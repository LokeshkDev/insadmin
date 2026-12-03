import {
  ImageItem,
  InfoPoint,
  Location,
  Section,
} from '../../store/contentStore';
import {
  getImages,
  getInfoPoints,
  getLocationById,
  getLocations,
  getSections,
  getTranslations,
} from '../db/realmQueries';

export interface LoadedLocationContent {
  location: Location | null;
  sections: Section[];
  infoPoints: InfoPoint[];
  infoPointsBySection: Record<string, InfoPoint[]>;
  imagesByInfoPoint: Record<string, ImageItem[]>;
}

function applyTranslationOverrides<T extends object>(
  entityType: string,
  entityId: string,
  record: T,
  language?: string,
): T {
  if (!language || language === 'en') {
    return record;
  }
  const translated = getTranslations(entityType, entityId, language);
  if (Object.keys(translated).length === 0) {
    return record;
  }
  return {...record, ...translated};
}

export const contentService = {
  getAllLocations(language?: string): Location[] {
    const locations = getLocations();
    return locations.map(loc =>
      applyTranslationOverrides('location', loc._id, loc, language),
    );
  },

  loadLocationContent(
    locationId: string,
    language?: string,
  ): LoadedLocationContent {
    const rawLocation = getLocationById(locationId);
    const location = rawLocation
      ? applyTranslationOverrides('location', rawLocation._id, rawLocation, language)
      : null;

    const rawSections = getSections(locationId);
    const sections = rawSections.map(sec =>
      applyTranslationOverrides('section', sec._id, sec, language),
    );

    const allInfoPoints: InfoPoint[] = [];
    const infoPointsBySection: Record<string, InfoPoint[]> = {};
    const imagesByInfoPoint: Record<string, ImageItem[]> = {};

    for (const sec of sections) {
      const rawPoints = getInfoPoints(sec._id);
      const translatedPoints = rawPoints.map(ip =>
        applyTranslationOverrides('infoPoint', ip._id, ip, language),
      );
      infoPointsBySection[sec._id] = translatedPoints;
      for (const ip of translatedPoints) {
        allInfoPoints.push(ip);
        imagesByInfoPoint[ip._id] = getImages(ip._id);
      }
    }

    return {
      location,
      sections,
      infoPoints: allInfoPoints,
      infoPointsBySection,
      imagesByInfoPoint,
    };
  },

  buildTTSQueue(locationId: string, language?: string): string[] {
    const loaded = this.loadLocationContent(locationId, language);
    const accordionSectionIds = new Set(
      loaded.sections
        .filter(sec => sec.layoutType === 'accordion')
        .map(sec => sec._id),
    );
    return loaded.infoPoints
      .filter(ip => !accordionSectionIds.has(ip.sectionId))
      .map(ip => ip.ttsText.trim())
      .filter(text => text.length > 0);
  },
};

export default contentService;
