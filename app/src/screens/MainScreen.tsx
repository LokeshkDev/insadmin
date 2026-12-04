import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Alert, Animated, StyleSheet, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import Header from '../components/Header/Header';
import ScreenBackground from '../components/ScreenBackground/ScreenBackground';
import AccordionSectionPanel from '../components/AccordionSectionPanel/AccordionSectionPanel';
import ContentPanel from '../components/ContentPanel/ContentPanel';
import SectionMediaPanel from '../components/SectionMediaPanel/SectionMediaPanel';
import ImageViewer from '../components/ImageViewer/ImageViewer';
import TTSControls from '../components/TTSControls/TTSControls';
import {openRealm} from '../services/db/realmConfig';
import {
  getEffectiveSectionMainImagePath,
  seedInitialData,
} from '../services/db/realmQueries';
import {contentService} from '../services/content/contentService';
import {ttsService} from '../services/tts/ttsService';
import {useSettingsStore} from '../store/settingsStore';
import {
  ImageItem,
  InfoPoint,
  useContentStore,
} from '../store/contentStore';
import {useTtsStore} from '../store/ttsStore';
import {useReduceMotion, useRiseIn} from '../theme/motion';
import {prefetchImageBatch} from '../utils/imageCache';
import {
  canonicalizeText,
  findPhraseAcrossSegments,
  getImageLinkedPhrases,
  SegmentPhraseMatch,
} from '../utils/phraseMatch';
import {parseRichBlocks, stripRichMarkupToPlainText} from '../utils/richTextParser';

type Props = StackScreenProps<VisitorStackParamList, 'Main'>;

const TUPOLEV_BG = require('../assets/Tupolev_Logo_historisch.svg.webp');
const SECTION_FALLBACK = require('../assets/aircraft.png');

const MainScreen: React.FC<Props> = ({navigation, route}) => {
  const initialLocationParam = route.params?.locationId;
  const initialSectionParam = route.params?.sectionId;
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const language = useSettingsStore(state => state.language);

  const locations = useContentStore(state => state.locations);
  const sections = useContentStore(state => state.sections);
  const infoPoints = useContentStore(state => state.infoPoints);
  const imagesByInfoPoint = useContentStore(state => state.imagesByInfoPoint);
  const selectedLocationId = useContentStore(state => state.selectedLocationId);
  const selectedSectionId = useContentStore(state => state.selectedSectionId);
  const selectedInfoPointId = useContentStore(
    state => state.selectedInfoPointId,
  );
  const reduceMotion = useReduceMotion();
  const leftPanelAnim = useRiseIn({
    delay: 40,
    duration: 420,
    distance: 0,
    fromX: -22,
    reduceMotion,
    triggerKey: selectedLocationId || 'init',
  });
  const contentRevision = useContentStore(state => state.contentRevision);
  const isAutoSyncing = useContentStore(state => state.isAutoSyncing);
  const setLocations = useContentStore(state => state.setLocations);
  const setSections = useContentStore(state => state.setSections);
  const setInfoPoints = useContentStore(state => state.setInfoPoints);
  const setImagesByInfoPoint = useContentStore(
    state => state.setImagesByInfoPoint,
  );
  const setSelectedLocation = useContentStore(
    state => state.setSelectedLocation,
  );
  const setSelectedSection = useContentStore(state => state.setSelectedSection);
  const setSelectedInfoPoint = useContentStore(
    state => state.setSelectedInfoPoint,
  );

  const ttsStatus = useTtsStore(state => state.status);
  const currentChunkText = useTtsStore(state => state.currentChunkText);
  const currentTtsInfoPointId = useTtsStore(
    state => state.currentInfoPointId,
  );
  const setCurrentInfoPointId = useTtsStore(
    state => state.setCurrentInfoPointId,
  );

  const [isSyncing] = useState(false);
  const [realmReady, setRealmReady] = useState(false);
  const [mediaOverride, setMediaOverride] = useState<{
    images: ImageItem[];
    index: number;
    title?: string;
    isAutoReading: boolean;
  } | null>(null);
  const [zoomViewer, setZoomViewer] = useState<{
    images: ImageItem[];
    index: number;
  } | null>(null);
  const autoMediaOpenRef = useRef(false);
  const autoMediaStickyRef = useRef(false);
  const autoMediaPointIdRef = useRef<string | null>(null);
  const activeAutoTriggerKeyRef = useRef('');
  const prevContentRevisionRef = useRef(contentRevision);
  const ttsResolvedCacheRef = useRef<{
    cacheKey: string;
    hasActiveChunks: boolean;
    renderedCount: number;
    entries: Array<{
      img: ImageItem;
      phrase: string;
      mode: 'direct' | 'rendered' | 'fallback';
      multi: SegmentPhraseMatch | null;
    }>;
    earliestRatioBySegment: Map<string, number>;
    renderedIdxByChunkIdx: Map<number, number>;
  } | null>(null);

  const loadContentForLocation = useCallback(
    (locId: string, lang: string, preferredSectionId?: string) => {
      const freshLocations = contentService.getAllLocations(lang);
      if (freshLocations.length > 0) {
        setLocations(freshLocations);
      }
      const loaded = contentService.loadLocationContent(locId, lang);
      autoMediaOpenRef.current = false;
      autoMediaStickyRef.current = false;
      autoMediaPointIdRef.current = null;
      activeAutoTriggerKeyRef.current = '';
      setMediaOverride(null);
      setSections(loaded.sections);
      setInfoPoints(loaded.infoPoints);
      setImagesByInfoPoint(loaded.imagesByInfoPoint);

      if (loaded.sections.length > 0) {
        const matched = preferredSectionId
          ? loaded.sections.find(s => s._id === preferredSectionId)
          : undefined;
        const firstSectionId = matched ? matched._id : loaded.sections[0]._id;
        setSelectedSection(firstSectionId);
        const firstPoint = loaded.infoPointsBySection[firstSectionId]?.[0];
        setSelectedInfoPoint(firstPoint ? firstPoint._id : null);
      } else {
        setSelectedSection(null);
        setSelectedInfoPoint(null);
      }
    },
    [
      setImagesByInfoPoint,
      setInfoPoints,
      setLocations,
      setSections,
      setSelectedInfoPoint,
      setSelectedSection,
    ],
  );

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      await openRealm();
      seedInitialData();
      if (mounted) {
        setRealmReady(true);
      }
      await ttsService.init();

      if (!mounted) {
        return;
      }
      const allLocs = contentService.getAllLocations(language);
      setLocations(allLocs);
      const startLoc =
        initialLocationParam || assignedLocation || allLocs[0]?._id || 'cockpit';
      if (useContentStore.getState().selectedLocationId !== startLoc) {
        setSelectedLocation(startLoc);
      }
      loadContentForLocation(startLoc, language, initialSectionParam);
    };

    init();

    const unsubscribeTtsFinish = ttsService.onFinish(() => {
      autoMediaOpenRef.current = false;
      autoMediaStickyRef.current = false;
      autoMediaPointIdRef.current = null;
      activeAutoTriggerKeyRef.current = '';
      setMediaOverride(null);
    });

    return () => {
      mounted = false;
      unsubscribeTtsFinish();
    };
  }, [
    assignedLocation,
    initialLocationParam,
    initialSectionParam,
    language,
    loadContentForLocation,
    setLocations,
    setSelectedLocation,
  ]);

  useEffect(() => {
    if (
      contentRevision === 0 ||
      contentRevision === prevContentRevisionRef.current
    ) {
      prevContentRevisionRef.current = contentRevision;
      return;
    }
    prevContentRevisionRef.current = contentRevision;
    try {
      autoMediaOpenRef.current = false;
      autoMediaStickyRef.current = false;
      autoMediaPointIdRef.current = null;
      activeAutoTriggerKeyRef.current = '';
      setMediaOverride(null);
      const allLocs = contentService.getAllLocations(language);
      setLocations(allLocs);
      const state = useContentStore.getState();
      const targetLoc =
        state.selectedLocationId || assignedLocation || 'cockpit';
      const preferredSec = state.selectedSectionId || initialSectionParam;
      loadContentForLocation(targetLoc, language, preferredSec || undefined);
    } catch {
      // Ignore if Realm not ready
    }
  }, [
    contentRevision,
    assignedLocation,
    initialSectionParam,
    language,
    loadContentForLocation,
    setLocations,
  ]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const refresh = async () => {
        try {
          await openRealm();
          if (!active) {
            return;
          }
          setRealmReady(true);
          const currentLang = useSettingsStore.getState().language;
          const currentAssigned = useSettingsStore.getState().assignedLocation;
          const contentState = useContentStore.getState();

          const allLocs = contentService.getAllLocations(currentLang);
          contentState.setLocations(allLocs);
          const targetLoc =
            initialLocationParam ||
            contentState.selectedLocationId ||
            currentAssigned ||
            'cockpit';
          if (targetLoc !== contentState.selectedLocationId) {
            contentState.setSelectedLocation(targetLoc);
          }
          const loaded = contentService.loadLocationContent(
            targetLoc,
            currentLang,
          );
          contentState.setSections(loaded.sections);
          contentState.setInfoPoints(loaded.infoPoints);
          contentState.setImagesByInfoPoint(loaded.imagesByInfoPoint);
          const nextSectionId =
            initialSectionParam &&
            loaded.sections.some(s => s._id === initialSectionParam)
              ? initialSectionParam
              : loaded.sections.length > 0 &&
                  (!contentState.selectedSectionId ||
                    !loaded.sections.some(
                      s => s._id === contentState.selectedSectionId,
                    ))
                ? loaded.sections[0]._id
                : contentState.selectedSectionId;

          const sectionOrLocChanged =
            targetLoc !== contentState.selectedLocationId ||
            nextSectionId !== contentState.selectedSectionId;

          if (sectionOrLocChanged) {
            autoMediaOpenRef.current = false;
            autoMediaStickyRef.current = false;
            autoMediaPointIdRef.current = null;
            activeAutoTriggerKeyRef.current = '';
            setMediaOverride(null);
          }

          if (nextSectionId !== contentState.selectedSectionId) {
            contentState.setSelectedSection(nextSectionId);
          }

          if (
            nextSectionId &&
            (sectionOrLocChanged ||
              !contentState.selectedInfoPointId ||
              !loaded.infoPoints.some(
                ip => ip._id === contentState.selectedInfoPointId,
              ))
          ) {
            const firstPt = loaded.infoPointsBySection[nextSectionId]?.[0];
            contentState.setSelectedInfoPoint(firstPt ? firstPt._id : null);
          }
        } catch {
          // Realm may still be initializing on very first frame
        }
      };
      refresh();
      return () => {
        active = false;
      };
    }, [initialLocationParam, initialSectionParam]),
  );

  const handleSectionChange = (sectionId: string) => {
    ttsService.stop();
    autoMediaOpenRef.current = false;
    autoMediaStickyRef.current = false;
    autoMediaPointIdRef.current = null;
    activeAutoTriggerKeyRef.current = '';
    setMediaOverride(null);
    setSelectedSection(sectionId);
    const firstInSection = infoPoints.find(ip => ip.sectionId === sectionId);
    if (firstInSection) {
      setSelectedInfoPoint(firstInSection._id);
    }
  };

  const handleInfoPointSelect = (infoPoint: InfoPoint) => {
    autoMediaOpenRef.current = false;
    autoMediaStickyRef.current = false;
    autoMediaPointIdRef.current = null;
    activeAutoTriggerKeyRef.current = '';
    setMediaOverride(null);
    setSelectedInfoPoint(infoPoint._id);
    contentService.buildTTSQueue(selectedLocationId, language);
    setCurrentInfoPointId(infoPoint._id);
  };

  const buildBreadcrumb = useCallback(
    (point?: InfoPoint | null, sectionOverride?: string, locationOverride?: string) => {
      const locName =
        locationOverride ||
        locations.find(l => l._id === selectedLocationId)?.title ||
        selectedLocationId;
      const secName =
        sectionOverride ||
        sections.find(s => s._id === (point?.sectionId || selectedSectionId))?.title;
      return [locName, secName, point?.title].filter(Boolean).join(' › ');
    },
    [locations, sections, selectedLocationId, selectedSectionId],
  );

  const normalizePhrase = useCallback((raw?: string): string => {
    return canonicalizeText((raw || '').replace(/\[pause:\s*[^\]]+\]/gi, ' '));
  }, []);

  const getImageActiveMatch = useCallback(
    (
      img: ImageItem,
      phraseRaw: string,
      chunkText: string,
      progress: number,
    ): {active: boolean; startRatio: number} => {
      const phrase = normalizePhrase(phraseRaw);
      const normChunk = normalizePhrase(chunkText);
      if (!phrase || !normChunk) {
        return {active: false, startRatio: -1};
      }

      let matchIdx = normChunk.indexOf(phrase);
      let matchLen = phrase.length;

      // Fallback when pause/punctuation split a multi-word highlighted phrase inside this chunk:
      // require both the opening and closing words to appear in order to prevent false triggers.
      if (matchIdx < 0) {
        const words = phrase.split(' ').filter(Boolean);
        if (words.length >= 4) {
          const head3 = words.slice(0, 3).join(' ');
          const tail3 = words.slice(-3).join(' ');
          const headPos = normChunk.indexOf(head3);
          const tailPos = normChunk.indexOf(tail3);
          if (headPos >= 0 && tailPos >= headPos) {
            matchIdx = headPos;
            matchLen = tailPos + tail3.length - headPos;
          }
        }
      }

      if (matchIdx < 0) {
        return {active: false, startRatio: -1};
      }

      const exactRatio = matchIdx / normChunk.length;
      const startRatio = Math.max(0, exactRatio - 0.03);
      if (img.autoCloseOnEnd === false || img.linkedPhraseEndMode === 'manual') {
        return {active: progress >= startRatio, startRatio: exactRatio};
      }

      const endRatio = Math.min(
        1,
        (matchIdx + matchLen) / normChunk.length + 0.04,
      );
      return {
        active: progress >= startRatio && progress <= endRatio,
        startRatio: exactRatio,
      };
    },
    [normalizePhrase],
  );

  const renderedSentencesByPointId = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const ip of infoPoints) {
      const blocks = parseRichBlocks(ip.bodyHtml, ip.body);
      const sents: string[] = [];
      for (const blk of blocks) {
        if (blk.type === 'table' && blk.tableRows) {
          for (const row of blk.tableRows) {
            const rowTxt = (row.spokenText || '').trim();
            if (rowTxt) {
              sents.push(rowTxt);
            }
          }
          continue;
        }
        for (const seg of blk.sentences) {
          const txt = (seg.text || '').trim();
          if (txt) {
            sents.push(txt);
          }
        }
      }
      map[ip._id] = sents;
    }
    return map;
  }, [infoPoints]);

  const resolveRenderedChunkIndex = useCallback(
    (
      renderedSentences: string[],
      activeChunkIdx: number,
      chunkText: string,
    ): number => {
      if (renderedSentences.length === 0) {
        return -1;
      }
      const canChunk = canonicalizeText(chunkText);
      const safePos =
        activeChunkIdx >= 0
          ? Math.min(activeChunkIdx, renderedSentences.length - 1)
          : 0;

      if (canChunk.length > 0) {
        // 1. Exact canonical match (closest to activeChunkIdx if repeated)
        let exactIdx = -1;
        let exactDist = Infinity;
        for (let i = 0; i < renderedSentences.length; i += 1) {
          if (canonicalizeText(renderedSentences[i]) === canChunk) {
            const dist = Math.abs(i - safePos);
            if (dist < exactDist) {
              exactDist = dist;
              exactIdx = i;
            }
          }
        }
        if (exactIdx >= 0) {
          return exactIdx;
        }

        // 2. Canonical containment / high word-token overlap (handles ttsText pronunciation edits)
        const chunkTokens = canChunk.split(' ').filter(t => t.length > 1);
        const chunkTokenSet = new Set(chunkTokens);
        let bestIdx = -1;
        let bestScore = 0;
        let bestDist = Infinity;

        for (let i = 0; i < renderedSentences.length; i += 1) {
          const canSent = canonicalizeText(renderedSentences[i]);
          if (!canSent) {
            continue;
          }
          let score = 0;
          if (
            canSent.length >= 4 &&
            canChunk.length >= 4 &&
            (canSent.includes(canChunk) || canChunk.includes(canSent))
          ) {
            score = 0.92;
          } else if (chunkTokenSet.size > 0) {
            const sentTokens = canSent.split(' ').filter(t => t.length > 1);
            if (sentTokens.length > 0) {
              let shared = 0;
              for (const tok of sentTokens) {
                if (chunkTokenSet.has(tok)) {
                  shared += 1;
                }
              }
              score = shared / Math.max(chunkTokens.length, sentTokens.length);
            }
          }
          const dist = Math.abs(i - safePos);
          if (score > bestScore || (score === bestScore && dist < bestDist)) {
            bestScore = score;
            bestDist = dist;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0 && bestScore >= 0.35) {
          return bestIdx;
        }
      }

      return activeChunkIdx >= 0 ? safePos : -1;
    },
    [],
  );

  const evaluateSegmentMatch = useCallback(
    (
      multi: SegmentPhraseMatch,
      segmentIdx: number,
      progress: number,
      isBetweenSentences: boolean,
      isManual: boolean,
      showImmediatelyOnStartSegment: boolean,
    ): {active: boolean; startRatio: number} => {
      if (segmentIdx < multi.startSegmentIdx || segmentIdx > multi.endSegmentIdx) {
        return {
          active: isManual && segmentIdx > multi.endSegmentIdx,
          startRatio: multi.globalStartRatio,
        };
      }

      const isSingle = multi.startSegmentIdx === multi.endSegmentIdx;
      const startRatio = showImmediatelyOnStartSegment
        ? 0
        : Math.max(0, multi.startRatioInFirst - 0.03);
      const endRatio = Math.min(1, multi.endRatioInLast + 0.06);

      if (isSingle) {
        if (isBetweenSentences) {
          return {active: isManual, startRatio: multi.globalStartRatio};
        }
        const active = isManual
          ? progress >= startRatio
          : progress >= startRatio && progress <= endRatio;
        return {active, startRatio: multi.globalStartRatio};
      }

      if (segmentIdx === multi.startSegmentIdx) {
        const active = isBetweenSentences ? true : progress >= startRatio;
        return {active, startRatio: multi.globalStartRatio};
      }
      if (segmentIdx < multi.endSegmentIdx) {
        return {active: true, startRatio: multi.globalStartRatio};
      }
      if (isBetweenSentences) {
        return {active: isManual, startRatio: multi.globalStartRatio};
      }
      const active = isManual ? true : progress <= endRatio;
      return {active, startRatio: multi.globalStartRatio};
    },
    [],
  );

  const evaluateMediaForTtsState = useCallback(
    (
      status: string,
      chunkText: string,
      progress: number,
      ttsPointId: string | null,
      isBetweenSentences = false,
      sentenceIdx1Based = 0,
    ) => {
      const clearAutoOverride = () => {
        const wasAutoOpen = autoMediaOpenRef.current;
        activeAutoTriggerKeyRef.current = '';
        autoMediaOpenRef.current = false;
        autoMediaStickyRef.current = false;
        autoMediaPointIdRef.current = null;
        if (wasAutoOpen) {
          setMediaOverride(null);
        }
      };

      const activeTtsPointId = ttsPointId || selectedInfoPointId;
      if (!activeTtsPointId || status === 'idle' || status === 'stopped') {
        clearAutoOverride();
        return;
      }

      if (status === 'paused') {
        return;
      }

      const pointImages = imagesByInfoPoint[activeTtsPointId] ?? [];
      const phraseTargets = pointImages.flatMap(img =>
        getImageLinkedPhrases(img).map(phrase => ({img, phrase})),
      );
      if (phraseTargets.length === 0) {
        clearAutoOverride();
        return;
      }

      const activeChunks = ttsService.getActiveChunkTexts();
      const activeChunkIdx =
        activeChunks.length > 0
          ? sentenceIdx1Based > 0 && sentenceIdx1Based <= activeChunks.length
            ? sentenceIdx1Based - 1
            : activeChunks.findIndex(c => c === chunkText)
          : -1;

      const pt = infoPoints.find(ip => ip._id === activeTtsPointId) || null;
      const renderedSentences =
        renderedSentencesByPointId[activeTtsPointId] ?? [];

      const cacheKey = `${activeTtsPointId}::${contentRevision}::${pointImages
        .map(m => m._id)
        .join(',')}::${activeChunks.join('\u0001')}`;

      let cached = ttsResolvedCacheRef.current;
      if (!cached || cached.cacheKey !== cacheKey) {
        const entries = phraseTargets.map(({img, phrase}) => {
          const directMatch =
            activeChunks.length > 0
              ? findPhraseAcrossSegments(activeChunks, phrase)
              : null;
          if (directMatch) {
            return {
              img,
              phrase,
              mode: 'direct' as const,
              multi: directMatch,
            };
          }
          const renderedMatch =
            renderedSentences.length > 0
              ? findPhraseAcrossSegments(renderedSentences, phrase)
              : null;
          return {
            img,
            phrase,
            mode: renderedMatch ? ('rendered' as const) : ('fallback' as const),
            multi: renderedMatch,
          };
        });

        const earliestRatioBySegment = new Map<string, number>();
        let needsRenderedAlignment = false;
        for (const item of entries) {
          if (!item.multi) {
            continue;
          }
          if (item.mode === 'rendered') {
            needsRenderedAlignment = true;
          }
          const segKey = `${item.mode}:${item.multi.startSegmentIdx}`;
          const prevMin = earliestRatioBySegment.get(segKey);
          if (prevMin === undefined || item.multi.startRatioInFirst < prevMin) {
            earliestRatioBySegment.set(segKey, item.multi.startRatioInFirst);
          }
        }

        const renderedIdxByChunkIdx = new Map<number, number>();
        if (needsRenderedAlignment && renderedSentences.length > 0) {
          for (let cIdx = 0; cIdx < activeChunks.length; cIdx += 1) {
            renderedIdxByChunkIdx.set(
              cIdx,
              resolveRenderedChunkIndex(renderedSentences, cIdx, activeChunks[cIdx]),
            );
          }
        }

        cached = {
          cacheKey,
          hasActiveChunks: activeChunks.length > 0,
          renderedCount: renderedSentences.length,
          entries,
          earliestRatioBySegment,
          renderedIdxByChunkIdx,
        };
        ttsResolvedCacheRef.current = cached;
      }

      let renderedChunkIdx = -1;
      if (activeChunkIdx >= 0 && cached.renderedIdxByChunkIdx.has(activeChunkIdx)) {
        renderedChunkIdx = cached.renderedIdxByChunkIdx.get(activeChunkIdx) ?? -1;
      } else if (cached.renderedCount > 0) {
        renderedChunkIdx = resolveRenderedChunkIndex(
          renderedSentences,
          activeChunkIdx,
          chunkText,
        );
      }

      const activeEntries = cached.entries
        .map(item => {
          const isManual =
            item.img.autoCloseOnEnd === false ||
            item.img.linkedPhraseEndMode === 'manual';
          const segmentIdx =
            item.mode === 'direct' ? activeChunkIdx : renderedChunkIdx;
          if (item.multi && segmentIdx >= 0) {
            const segKey = `${item.mode}:${item.multi.startSegmentIdx}`;
            const minRatio = cached!.earliestRatioBySegment.get(segKey);
            const showImmediately =
              minRatio === undefined ||
              Math.abs(item.multi.startRatioInFirst - minRatio) <= 0.015;
            return {
              img: item.img,
              match: evaluateSegmentMatch(
                item.multi,
                segmentIdx,
                progress,
                isBetweenSentences,
                isManual,
                showImmediately,
              ),
            };
          }
          if (isBetweenSentences) {
            return {img: item.img, match: {active: false, startRatio: -1}};
          }
          return {
            img: item.img,
            match: getImageActiveMatch(
              item.img,
              item.phrase,
              chunkText,
              progress,
            ),
          };
        })
        .filter(entry => entry.match.active);

      // When multiple highlighted phrases exist in the same sentence, switch smoothly to the
      // most recently reached highlight group instead of locking on the first phrase's image.
      let matchingImages: ImageItem[] = [];
      if (activeEntries.length > 0) {
        const latestStart = Math.max(...activeEntries.map(e => e.match.startRatio));
        const seenIds = new Set<string>();
        for (const e of activeEntries) {
          if (
            Math.abs(e.match.startRatio - latestStart) <= 0.015 &&
            !seenIds.has(e.img._id)
          ) {
            seenIds.add(e.img._id);
            matchingImages.push(e.img);
          }
        }
      }

      if (matchingImages.length > 0) {
        const nextKey = matchingImages.map(m => m._id).join('|');
        const isSticky = matchingImages.some(
          m => m.autoCloseOnEnd === false || m.linkedPhraseEndMode === 'manual',
        );
        if (
          nextKey === activeAutoTriggerKeyRef.current &&
          autoMediaOpenRef.current &&
          autoMediaPointIdRef.current === activeTtsPointId
        ) {
          return;
        }
        activeAutoTriggerKeyRef.current = nextKey;
        autoMediaOpenRef.current = true;
        autoMediaStickyRef.current = isSticky;
        autoMediaPointIdRef.current = activeTtsPointId;
        setMediaOverride({
          images: matchingImages,
          index: 0,
          title: buildBreadcrumb(pt),
          isAutoReading: true,
        });
      } else if (autoMediaOpenRef.current) {
        // Immediately return to the section's default image once the highlighted
        // phrase/sentence finishes (unless the image is explicitly configured as manual-hold
        // within the same info point).
        if (
          !autoMediaStickyRef.current ||
          autoMediaPointIdRef.current !== activeTtsPointId
        ) {
          clearAutoOverride();
        }
      }
    },
    [
      buildBreadcrumb,
      evaluateSegmentMatch,
      getImageActiveMatch,
      imagesByInfoPoint,
      infoPoints,
      renderedSentencesByPointId,
      resolveRenderedChunkIndex,
      selectedInfoPointId,
    ],
  );

  // Evaluate immediately on sentence/status changes AND listen to progress updates via store subscription
  // (avoids re-rendering MainScreen & ContentPanel 12-25x/sec while audio is playing on Android).
  useEffect(() => {
    const s = useTtsStore.getState();
    evaluateMediaForTtsState(
      ttsStatus,
      currentChunkText,
      s.chunkProgress,
      currentTtsInfoPointId,
      s.isBetweenSentences,
      s.currentSentenceIndex,
    );
  }, [
    ttsStatus,
    currentChunkText,
    currentTtsInfoPointId,
    evaluateMediaForTtsState,
  ]);

  useEffect(() => {
    const unsub = useTtsStore.subscribe((state, prevState) => {
      if (
        state.chunkProgress === prevState.chunkProgress &&
        state.currentChunkText === prevState.currentChunkText &&
        state.status === prevState.status &&
        state.isBetweenSentences === prevState.isBetweenSentences &&
        state.currentSentenceIndex === prevState.currentSentenceIndex
      ) {
        return;
      }
      evaluateMediaForTtsState(
        state.status,
        state.currentChunkText,
        state.chunkProgress,
        state.currentInfoPointId,
        state.isBetweenSentences,
        state.currentSentenceIndex,
      );
    });
    return () => unsub();
  }, [evaluateMediaForTtsState]);

  const handleTTSPlayForPoint = (
    infoPoint: InfoPoint,
    startSentenceText?: string,
    startSentenceIndex?: number,
  ) => {
    const pointSection = sections.find(s => s._id === infoPoint.sectionId);
    if (
      activeSectionObj?.layoutType === 'accordion' ||
      pointSection?.layoutType === 'accordion'
    ) {
      ttsService.stop();
      return;
    }

    const isExplicitParagraphTap =
      typeof startSentenceText === 'string' ||
      typeof startSentenceIndex === 'number';

    if (
      !isExplicitParagraphTap &&
      currentTtsInfoPointId === infoPoint._id &&
      ttsStatus === 'playing'
    ) {
      ttsService.pause();
      return;
    }
    if (
      !isExplicitParagraphTap &&
      currentTtsInfoPointId === infoPoint._id &&
      ttsStatus === 'paused'
    ) {
      ttsService.resume();
      return;
    }

    activeAutoTriggerKeyRef.current = '';
    autoMediaOpenRef.current = false;
    autoMediaStickyRef.current = false;
    autoMediaPointIdRef.current = null;
    setMediaOverride(null);
    setSelectedInfoPoint(infoPoint._id);
    setCurrentInfoPointId(infoPoint._id);

    const renderedPlain =
      stripRichMarkupToPlainText(infoPoint.bodyHtml || infoPoint.body) ||
      infoPoint.body;
    const rawTts = (infoPoint.ttsText || '').trim();
    // Always speak Admin's configured Voiceover (TTS) Script verbatim when present.
    const script = rawTts || renderedPlain;
    const chunkIdx = isExplicitParagraphTap
      ? ttsService.getSentenceChunkIndex(
          script,
          startSentenceText || '',
          startSentenceIndex ?? 0,
        )
      : 0;

    ttsService.speak(script, language, chunkIdx);
  };

  const handleStopTTS = () => {
    ttsService.stop();
    autoMediaOpenRef.current = false;
    autoMediaStickyRef.current = false;
    autoMediaPointIdRef.current = null;
    activeAutoTriggerKeyRef.current = '';
    setMediaOverride(null);
  };

  const handleImagePress = (images: ImageItem[], index: number) => {
    const clicked = images[index];
    const point =
      infoPoints.find(ip => ip._id === clicked?.infoPointId) ||
      infoPoints.find(ip => ip._id === selectedInfoPointId) ||
      null;
    autoMediaOpenRef.current = false;
    autoMediaStickyRef.current = false;
    autoMediaPointIdRef.current = null;
    activeAutoTriggerKeyRef.current = '';
    setMediaOverride({
      images,
      index,
      title:
        buildBreadcrumb(point) || currentLocation?.title || 'Exhibit Gallery',
      isAutoReading: false,
    });
  };

  const handleZoomImages = (images: ImageItem[], index: number) => {
    if (images.length === 0) {
      return;
    }
    setZoomViewer({
      images,
      index: Math.max(0, Math.min(index, images.length - 1)),
    });
  };

  const openSectionImagesGallery = (
    targetLocationId: string,
    preferredSectionId?: string | null,
  ) => {
    const loaded = contentService.loadLocationContent(targetLocationId, language);
    const targetSection =
      loaded.sections.find(s => s._id === preferredSectionId) ||
      loaded.sections[0];

    const collected: ImageItem[] = [];
    if (targetSection) {
      const secPoints = loaded.infoPointsBySection[targetSection._id] ?? [];
      for (const pt of secPoints) {
        const ptImgs = loaded.imagesByInfoPoint[pt._id] ?? [];
        collected.push(...ptImgs);
      }
    }

    // Fallback to all images across the location if the active section has none
    const locLabel = loaded.location?.title || targetLocationId;
    let galleryTitle = targetSection
      ? `${locLabel} › ${targetSection.title}`
      : locLabel;

    if (collected.length === 0) {
      for (const pt of loaded.infoPoints) {
        const ptImgs = loaded.imagesByInfoPoint[pt._id] ?? [];
        collected.push(...ptImgs);
      }
      galleryTitle = `${locLabel} › All Section Images`;
    }

    if (collected.length === 0) {
      Alert.alert(
        'No Images Yet',
        `No images have been attached to ${galleryTitle}. Add images in Admin → Manage Images or Desktop Admin.`,
      );
      return;
    }

    autoMediaOpenRef.current = false;
    autoMediaStickyRef.current = false;
    autoMediaPointIdRef.current = null;
    activeAutoTriggerKeyRef.current = '';
    setMediaOverride({
      images: collected,
      index: 0,
      title: `${galleryTitle} (${collected.length})`,
      isAutoReading: false,
    });
  };

  const handleSectionDoublePress = (sectionId: string) => {
    openSectionImagesGallery(selectedLocationId, sectionId);
  };

  const sectionPoints = useMemo(
    () =>
      selectedSectionId
        ? infoPoints.filter(ip => ip.sectionId === selectedSectionId)
        : infoPoints,
    [infoPoints, selectedSectionId],
  );

  const activePointIndex = Math.max(
    0,
    sectionPoints.findIndex(ip => ip._id === selectedInfoPointId),
  );
  const activePoint = sectionPoints[activePointIndex] || infoPoints[0] || null;
  const activeSectionIndex = Math.max(
    0,
    sections.findIndex(s => s._id === selectedSectionId),
  );
  const useSectionNav = sections.length > 1;
  const canPrev = useSectionNav
    ? activeSectionIndex > 0
    : activePointIndex > 0;
  const canNext = useSectionNav
    ? activeSectionIndex < sections.length - 1
    : activePointIndex < sectionPoints.length - 1;
  const currentLocation = locations.find(l => l._id === selectedLocationId);

  const activeSectionValid = Boolean(
    selectedSectionId && sections.some(s => s._id === selectedSectionId),
  );
  const effectiveSectionId = activeSectionValid
    ? (selectedSectionId as string)
    : sections[0]?._id || '';

  const defaultMediaImages = useMemo(() => {
    if (!effectiveSectionId || (!realmReady && contentRevision < 0)) {
      return [];
    }
    try {
      const resolved = getEffectiveSectionMainImagePath(effectiveSectionId);
      if (resolved.localPath) {
        return [
          {
            _id: `cover_${effectiveSectionId}`,
            infoPointId: '',
            localPath: resolved.localPath,
            caption: '',
            displayOrder: 0,
          } as ImageItem,
        ];
      }
    } catch {
      // Ignore transient Realm read errors
    }

    return [];
  }, [contentRevision, effectiveSectionId, realmReady]);

  const defaultMediaTitle = activePoint
    ? buildBreadcrumb(activePoint)
    : currentLocation?.title;
  const displayedMediaImages = mediaOverride
    ? mediaOverride.images
    : defaultMediaImages;
  const displayedMediaIndex = mediaOverride ? mediaOverride.index : 0;
  const displayedMediaTitle = mediaOverride?.title ?? defaultMediaTitle;
  const displayedMediaAutoReading =
    Boolean(mediaOverride?.isAutoReading) &&
    (ttsStatus === 'playing' || ttsStatus === 'paused');

  // Smoothly pre-warm section cover + exhibit photos (active topic first) after active
  // UI transitions finish so multi-photo sections feel instant even on 2GB RAM hardware.
  useEffect(() => {
    const queue: string[] = [];
    for (const cover of defaultMediaImages) {
      if (cover.localPath) {
        queue.push(cover.localPath);
      }
    }
    const orderedPoints =
      activePointIndex > 0 && activePointIndex < sectionPoints.length
        ? [
            ...sectionPoints.slice(activePointIndex),
            ...sectionPoints.slice(0, activePointIndex),
          ]
        : sectionPoints;
    for (const pt of orderedPoints) {
      const ptImgs = imagesByInfoPoint[pt._id] ?? [];
      for (const im of ptImgs) {
        if (im.localPath) {
          queue.push(im.localPath);
        }
      }
    }
    if (queue.length === 0) {
      return;
    }
    return prefetchImageBatch(queue, 2);
  }, [activePointIndex, defaultMediaImages, imagesByInfoPoint, sectionPoints]);

  const handleGlobalPlay = () => {
    if (isAccordionMode) {
      ttsService.stop();
      return;
    }
    if (ttsStatus === 'paused') {
      ttsService.resume();
      return;
    }
    if (activePoint) {
      handleTTSPlayForPoint(activePoint);
    } else {
      const queue = contentService.buildTTSQueue(selectedLocationId, language);
      if (queue.length > 0) {
        ttsService.speak(queue[0], language);
      }
    }
  };

  const handleGlobalReplay = () => {
    if (isAccordionMode) {
      ttsService.stop();
      return;
    }
    if (activePoint) {
      handleTTSPlayForPoint(activePoint);
    } else {
      const current = useTtsStore.getState().currentText;
      if (current) {
        ttsService.speak(current, language);
      }
    }
  };

  const handlePrevPoint = () => {
    if (!canPrev) {
      return;
    }
    if (useSectionNav) {
      const prevSec = sections[activeSectionIndex - 1];
      if (prevSec) {
        handleSectionChange(prevSec._id);
      }
      return;
    }
    const prevPoint = sectionPoints[activePointIndex - 1];
    if (prevPoint) {
      handleTTSPlayForPoint(prevPoint);
    }
  };

  const handleNextPoint = () => {
    if (!canNext) {
      return;
    }
    if (useSectionNav) {
      const nextSec = sections[activeSectionIndex + 1];
      if (nextSec) {
        handleSectionChange(nextSec._id);
      }
      return;
    }
    const nextPoint = sectionPoints[activePointIndex + 1];
    if (nextPoint) {
      handleTTSPlayForPoint(nextPoint);
    }
  };

  const handleGoHome = () => {
    ttsService.stop();
    navigation.navigate('Home');
  };

  const activeSectionObj =
    sections.find(s => s._id === selectedSectionId) || sections[0] || null;
  const isAccordionMode = activeSectionObj?.layoutType === 'accordion';

  useEffect(() => {
    if (isAccordionMode) {
      ttsService.stop();
      autoMediaOpenRef.current = false;
      autoMediaStickyRef.current = false;
      autoMediaPointIdRef.current = null;
      activeAutoTriggerKeyRef.current = '';
      setMediaOverride(null);
    }
  }, [isAccordionMode]);

  return (
    <ScreenBackground
      overlayOpacity={0.72}
      backgroundSource={TUPOLEV_BG}
      backgroundResizeMode="contain"
      backgroundImageStyle={styles.brandWatermark}
      style={styles.container}>
      <View style={styles.stageContainer}>
        <Header
          locationTitle={currentLocation?.title || 'Aircraft Station'}
          onAdminLongPress={() => {
            ttsService.stop();
            navigation.navigate('AdminLogin');
          }}
          isSyncing={isSyncing || isAutoSyncing}
          showHomeButton={isAccordionMode}
          onHomePress={handleGoHome}
        />

        {isAccordionMode ? (
          <View style={styles.accordionCol12}>
            <AccordionSectionPanel
              locationId={selectedLocationId}
              locationTitle={currentLocation?.title}
              locationIntro={currentLocation?.shortIntro}
              sections={sections}
              infoPoints={infoPoints}
              images={imagesByInfoPoint}
              selectedSectionId={selectedSectionId}
              onSectionChange={handleSectionChange}
              onImagePress={handleZoomImages}
            />
          </View>
        ) : (
          <View style={styles.splitRow}>
            <Animated.View style={[styles.leftPanel, leftPanelAnim]}>
              <SectionMediaPanel
                images={displayedMediaImages}
                index={displayedMediaIndex}
                stationLabel={currentLocation?.title || selectedLocationId}
                title={displayedMediaTitle}
                fallbackSource={SECTION_FALLBACK}
                isAutoReading={displayedMediaAutoReading}
                onIndexChange={nextIdx =>
                  setMediaOverride(prev =>
                    prev ? {...prev, index: nextIdx} : prev,
                  )
                }
              />
            </Animated.View>

            <View style={styles.rightPanel}>
              <ContentPanel
                locationId={selectedLocationId}
                locationTitle={currentLocation?.title}
                locationIntro={currentLocation?.shortIntro}
                sections={sections}
                infoPoints={infoPoints}
                images={imagesByInfoPoint}
                selectedSectionId={selectedSectionId}
                selectedInfoPointId={selectedInfoPointId}
                onSectionChange={handleSectionChange}
                onSectionDoublePress={handleSectionDoublePress}
                onInfoPointSelect={handleInfoPointSelect}
                onImagePress={handleImagePress}
                onTTSPlay={handleTTSPlayForPoint}
              />
            </View>
          </View>
        )}
      </View>

      {!isAccordionMode ? (
        <View style={styles.controlsBarHost}>
          <TTSControls
            onPlay={handleGlobalPlay}
            onPause={() => ttsService.pause()}
            onStop={handleStopTTS}
            onReplay={handleGlobalReplay}
            onPrev={handlePrevPoint}
            onNext={handleNextPoint}
            onHome={handleGoHome}
            canPrev={canPrev}
            canNext={canNext}
          />
        </View>
      ) : null}

      <ImageViewer
        visible={zoomViewer !== null}
        images={zoomViewer?.images ?? []}
        initialIndex={zoomViewer?.index ?? 0}
        onClose={() => setZoomViewer(null)}
      />
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    height: '100%',
    overflow: 'hidden',
  },
  stageContainer: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    overflow: 'hidden',
  },
  brandWatermark: {
    width: '52%',
    height: '52%',
    left: '24%',
    top: '24%',
  },
  splitRow: {
    flex: 1,
    minHeight: 0,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  accordionCol12: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    overflow: 'hidden',
  },
  leftPanel: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  rightPanel: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
  },
  controlsBarHost: {
    zIndex: 200,
    elevation: 200,
  },
});

export default MainScreen;
