import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Alert, Animated, StyleSheet, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import Header from '../components/Header/Header';
import ScreenBackground from '../components/ScreenBackground/ScreenBackground';
import AircraftOutline from '../components/AircraftOutline/AircraftOutline';
import ContentPanel from '../components/ContentPanel/ContentPanel';
import TTSControls from '../components/TTSControls/TTSControls';
import ImageViewer, {
  ImageViewerItem,
  PopupOriginPoint,
} from '../components/ImageViewer/ImageViewer';
import {openRealm} from '../services/db/realmConfig';
import {seedInitialData} from '../services/db/realmQueries';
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

type Props = StackScreenProps<VisitorStackParamList, 'Main'>;

const TUPOLEV_BG = require('../assets/Tupolev_Logo_historisch.svg.webp');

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
  const isBetweenSentences = useTtsStore(state => state.isBetweenSentences);
  const currentTtsInfoPointId = useTtsStore(
    state => state.currentInfoPointId,
  );
  const setCurrentInfoPointId = useTtsStore(
    state => state.setCurrentInfoPointId,
  );

  const [isSyncing] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerImages, setViewerImages] = useState<ImageViewerItem[]>([]);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [viewerTitle, setViewerTitle] = useState<string | undefined>(undefined);
  const [viewerStationLabel, setViewerStationLabel] = useState<string | undefined>(undefined);
  const [viewerOrigin, setViewerOrigin] = useState<PopupOriginPoint | null>(null);
  const [viewerAutoOpenedByTts, setViewerAutoOpenedByTts] = useState(false);
  const autoOpenedByTtsRef = useRef(false);
  const autoLinkedImageOpenRef = useRef(false);
  const autoPopupHoldOpenRef = useRef(false);
  const activeAutoTriggerKeyRef = useRef('');
  const playbackSessionIdRef = useRef(0);
  const dismissedAutoKeysRef = useRef<Set<string>>(new Set());
  const leftPanelRef = useRef<View | null>(null);
  const leftPanelBoxRef = useRef<{x: number; y: number; w: number; h: number}>({
    x: 40,
    y: 90,
    w: 360,
    h: 520,
  });
  autoOpenedByTtsRef.current = viewerAutoOpenedByTts;

  const getStationOriginPoint = useCallback(
    (locId: string): PopupOriginPoint => {
      const box = leftPanelBoxRef.current;
      const defaults: Record<string, {cx: number; cy: number}> = {
        nose: {cx: 150, cy: 38},
        cockpit: {cx: 150, cy: 58},
        wingPort: {cx: 86, cy: 156},
        wingStbd: {cx: 214, cy: 156},
        fuselage: {cx: 150, cy: 212},
        tail: {cx: 150, cy: 344},
      };
      const locObj = locations.find(l => l._id === locId);
      const normX =
        typeof locObj?.mapX === 'number'
          ? locObj.mapX / 300
          : (defaults[locId]?.cx ?? 150) / 300;
      const normY =
        typeof locObj?.mapY === 'number'
          ? locObj.mapY / 500
          : (defaults[locId]?.cy ?? 200) / 400;
      return {
        x: box.x + box.w * normX,
        y: box.y + box.h * normY,
      };
    },
    [locations],
  );

  const loadContentForLocation = useCallback(
    (locId: string, lang: string, preferredSectionId?: string) => {
      const freshLocations = contentService.getAllLocations(lang);
      if (freshLocations.length > 0) {
        setLocations(freshLocations);
      }
      const loaded = contentService.loadLocationContent(locId, lang);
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
        if (firstPoint) {
          setSelectedInfoPoint(firstPoint._id);
        }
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
      await ttsService.init();

      if (!mounted) {
        return;
      }
      const allLocs = contentService.getAllLocations(language);
      setLocations(allLocs);
      const startLoc =
        initialLocationParam || assignedLocation || allLocs[0]?._id || 'cockpit';
      setSelectedLocation(startLoc);
      loadContentForLocation(startLoc, language, initialSectionParam);
    };

    init();

    const unsubscribeTtsFinish = ttsService.onFinish(() => {
      if (autoOpenedByTtsRef.current && !autoPopupHoldOpenRef.current) {
        setViewerVisible(false);
        setViewerAutoOpenedByTts(false);
        autoLinkedImageOpenRef.current = false;
      }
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
    if (contentRevision === 0) {
      return;
    }
    try {
      const allLocs = contentService.getAllLocations(language);
      setLocations(allLocs);
      const targetLoc = selectedLocationId || assignedLocation || 'cockpit';
      loadContentForLocation(targetLoc, language);
    } catch {
      // Ignore if Realm not ready
    }
  }, [
    contentRevision,
    assignedLocation,
    language,
    loadContentForLocation,
    selectedLocationId,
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

          if (nextSectionId !== contentState.selectedSectionId) {
            contentState.setSelectedSection(nextSectionId);
          }

          if (
            nextSectionId &&
            (!contentState.selectedInfoPointId ||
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

  const handleLocationPress = (locationId: string) => {
    if (locationId === selectedLocationId) {
      return;
    }
    ttsService.stop();
    setCurrentInfoPointId(null);
    if (autoOpenedByTtsRef.current) {
      setViewerVisible(false);
      setViewerAutoOpenedByTts(false);
    }
    setSelectedLocation(locationId);
    loadContentForLocation(locationId, language);
  };

  const handleSectionChange = (sectionId: string) => {
    setSelectedSection(sectionId);
    const firstInSection = infoPoints.find(ip => ip.sectionId === sectionId);
    if (firstInSection) {
      setSelectedInfoPoint(firstInSection._id);
    }
  };

  const handleInfoPointSelect = (infoPoint: InfoPoint) => {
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
    return (raw || '')
      .toLowerCase()
      .replace(/\[pause:[^\]]+\]/gi, ' ')
      .replace(/[–—]/g, '-')
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[^a-z0-9\s'-]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }, []);

  const getImageActiveMatch = useCallback(
    (
      img: ImageItem,
      chunkText: string,
      progress: number,
    ): {active: boolean; startRatio: number} => {
      const phrase = normalizePhrase(img.linkedPhrase);
      const normChunk = normalizePhrase(chunkText);
      if (!phrase || !normChunk) {
        return {active: false, startRatio: -1};
      }

      let matchIdx = normChunk.indexOf(phrase);
      let matchLen = phrase.length;

      // Fallback when pause/punctuation split long highlighted spans inside this chunk
      if (matchIdx < 0) {
        const words = phrase.split(' ').filter(Boolean);
        if (words.length >= 3) {
          const head3 = words.slice(0, 3).join(' ');
          const tail3 = words.slice(-3).join(' ');
          const headPos = normChunk.indexOf(head3);
          const tailPos = normChunk.indexOf(tail3);
          if (headPos >= 0) {
            matchIdx = headPos;
            matchLen =
              tailPos >= headPos
                ? tailPos + tail3.length - headPos
                : normChunk.length - headPos;
          } else if (tailPos >= 0) {
            matchIdx = tailPos;
            matchLen = tail3.length;
          }
        }
      }

      if (matchIdx < 0) {
        return {active: false, startRatio: -1};
      }

      const exactRatio = matchIdx / normChunk.length;
      const startRatio = Math.max(0, exactRatio - 0.08);
      if (img.autoCloseOnEnd === false || img.linkedPhraseEndMode === 'manual') {
        return {active: progress >= startRatio, startRatio: exactRatio};
      }
      if (img.linkedPhraseEndMode === 'phrase') {
        const endRatio = Math.min(1, (matchIdx + matchLen) / normChunk.length + 0.14);
        return {
          active: progress >= startRatio && progress <= endRatio,
          startRatio: exactRatio,
        };
      }
      return {active: progress >= startRatio, startRatio: exactRatio};
    },
    [normalizePhrase],
  );

  const evaluatePopupForTtsState = useCallback(
    (
      status: string,
      chunkText: string,
      progress: number,
      betweenSentences: boolean,
      ttsPointId: string | null,
    ) => {
      const activeTtsPointId = ttsPointId || selectedInfoPointId;
      if (!activeTtsPointId || status === 'idle' || status === 'stopped') {
        activeAutoTriggerKeyRef.current = '';
        if (autoLinkedImageOpenRef.current && !autoPopupHoldOpenRef.current) {
          setViewerVisible(false);
          setViewerAutoOpenedByTts(false);
          autoLinkedImageOpenRef.current = false;
        }
        return;
      }

      // While paused, keep any visible popup steady so visitor can inspect/zoom or close manually
      if (status === 'paused') {
        return;
      }

      const pointImages = imagesByInfoPoint[activeTtsPointId] ?? [];
      const hasPhraseLinks = pointImages.some(
        img => img.linkedPhrase && img.linkedPhrase.trim().length > 0,
      );
      if (!hasPhraseLinks) {
        return;
      }

      const pt = infoPoints.find(ip => ip._id === activeTtsPointId) || null;
      const activeEntries = pointImages
        .map(img => ({
          img,
          match: getImageActiveMatch(img, chunkText, progress),
        }))
        .filter(entry => entry.match.active);

      // When multiple highlighted phrases exist in the same sentence, switch smoothly to the
      // most recently reached highlight group instead of locking on the first phrase's image.
      let matchingImages: ImageItem[] = [];
      if (activeEntries.length > 0) {
        const latestStart = Math.max(...activeEntries.map(e => e.match.startRatio));
        matchingImages = activeEntries
          .filter(e => Math.abs(e.match.startRatio - latestStart) <= 0.015)
          .map(e => e.img);
      }

      if (matchingImages.length > 0) {
        const nextKey = matchingImages.map(m => m._id).join('|');
        // If user explicitly dismissed this specific phrase popup during this session, keep it closed until touched
        if (dismissedAutoKeysRef.current.has(nextKey)) {
          return;
        }
        if (
          nextKey === activeAutoTriggerKeyRef.current &&
          autoLinkedImageOpenRef.current
        ) {
          return;
        }
        activeAutoTriggerKeyRef.current = nextKey;
        autoPopupHoldOpenRef.current = matchingImages.some(
          im => im.autoCloseOnEnd === false || im.linkedPhraseEndMode === 'manual',
        );
        setViewerImages(matchingImages);
        setViewerIndex(0);
        setViewerTitle(buildBreadcrumb(pt));
        setViewerStationLabel(
          locations.find(l => l._id === selectedLocationId)?.title ||
            selectedLocationId,
        );
        setViewerOrigin(getStationOriginPoint(selectedLocationId));
        setViewerAutoOpenedByTts(true);
        autoLinkedImageOpenRef.current = true;
        setViewerVisible(true);
      } else if (autoLinkedImageOpenRef.current && !autoPopupHoldOpenRef.current) {
        const chunkEndsSentence = /[.!?]["')\]]*$/.test(chunkText.trim());
        if (!betweenSentences || chunkEndsSentence) {
          activeAutoTriggerKeyRef.current = '';
          setViewerVisible(false);
          setViewerAutoOpenedByTts(false);
          autoLinkedImageOpenRef.current = false;
        }
      }
    },
    [
      buildBreadcrumb,
      getImageActiveMatch,
      getStationOriginPoint,
      imagesByInfoPoint,
      infoPoints,
      locations,
      selectedInfoPointId,
      selectedLocationId,
    ],
  );

  // Evaluate immediately on sentence/status changes AND listen to progress updates via store subscription
  // (avoids re-rendering MainScreen & ContentPanel 12-25x/sec while audio is playing on Android).
  useEffect(() => {
    const s = useTtsStore.getState();
    evaluatePopupForTtsState(
      ttsStatus,
      currentChunkText,
      s.chunkProgress,
      isBetweenSentences,
      currentTtsInfoPointId,
    );
  }, [
    ttsStatus,
    currentChunkText,
    isBetweenSentences,
    currentTtsInfoPointId,
    evaluatePopupForTtsState,
  ]);

  useEffect(() => {
    const unsub = useTtsStore.subscribe((state, prevState) => {
      if (
        state.chunkProgress === prevState.chunkProgress &&
        state.currentChunkText === prevState.currentChunkText &&
        state.status === prevState.status &&
        state.isBetweenSentences === prevState.isBetweenSentences
      ) {
        return;
      }
      evaluatePopupForTtsState(
        state.status,
        state.currentChunkText,
        state.chunkProgress,
        state.isBetweenSentences,
        state.currentInfoPointId,
      );
    });
    return () => unsub();
  }, [evaluatePopupForTtsState]);

  const handleTTSPlayForPoint = (infoPoint: InfoPoint) => {
    if (
      currentTtsInfoPointId === infoPoint._id &&
      ttsStatus === 'playing'
    ) {
      ttsService.pause();
      return;
    }
    if (
      currentTtsInfoPointId === infoPoint._id &&
      ttsStatus === 'paused'
    ) {
      ttsService.resume();
      return;
    }

    playbackSessionIdRef.current += 1;
    dismissedAutoKeysRef.current.clear();
    activeAutoTriggerKeyRef.current = '';
    setSelectedInfoPoint(infoPoint._id);
    setCurrentInfoPointId(infoPoint._id);

    if (autoOpenedByTtsRef.current) {
      setViewerVisible(false);
      setViewerAutoOpenedByTts(false);
      autoLinkedImageOpenRef.current = false;
    }

    ttsService.speak(infoPoint.ttsText || infoPoint.body, language);
  };

  const handleStopTTS = () => {
    ttsService.stop();
    if (autoOpenedByTtsRef.current) {
      setViewerVisible(false);
      setViewerAutoOpenedByTts(false);
      autoLinkedImageOpenRef.current = false;
    }
  };

  const handleImagePress = (images: ImageItem[], index: number) => {
    const clicked = images[index];
    const point =
      infoPoints.find(ip => ip._id === clicked?.infoPointId) ||
      infoPoints.find(ip => ip._id === selectedInfoPointId) ||
      null;
    setViewerAutoOpenedByTts(false);
    autoLinkedImageOpenRef.current = false;
    setViewerTitle(buildBreadcrumb(point) || currentLocation?.title || 'Exhibit Gallery');
    setViewerStationLabel(currentLocation?.title || selectedLocationId);
    setViewerOrigin(getStationOriginPoint(selectedLocationId));
    setViewerImages(images);
    setViewerIndex(index);
    setViewerVisible(true);
  };

  const openSectionImagesGallery = (
    targetLocationId: string,
    preferredSectionId?: string | null,
  ) => {
    const loaded = contentService.loadLocationContent(targetLocationId, language);
    const targetSection =
      loaded.sections.find(s => s._id === preferredSectionId) ||
      loaded.sections[0];

    const collected: ImageViewerItem[] = [];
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

    setViewerAutoOpenedByTts(false);
    autoLinkedImageOpenRef.current = false;
    setViewerTitle(`${galleryTitle} (${collected.length})`);
    setViewerStationLabel(locLabel);
    setViewerOrigin(getStationOriginPoint(targetLocationId));
    setViewerImages(collected);
    setViewerIndex(0);
    setViewerVisible(true);
  };

  const handleLocationDoublePress = (locationId: string) => {
    const activeSecForLoc =
      locationId === selectedLocationId ? selectedSectionId : null;
    openSectionImagesGallery(locationId, activeSecForLoc);
  };

  const handleSectionDoublePress = (sectionId: string) => {
    openSectionImagesGallery(selectedLocationId, sectionId);
  };

  const sectionPoints = selectedSectionId
    ? infoPoints.filter(ip => ip.sectionId === selectedSectionId)
    : infoPoints;

  const activePointIndex = Math.max(
    0,
    sectionPoints.findIndex(ip => ip._id === selectedInfoPointId),
  );
  const activePoint = sectionPoints[activePointIndex] || infoPoints[0] || null;
  const canPrev = activePointIndex > 0;
  const canNext = activePointIndex < sectionPoints.length - 1;

  const handleGlobalPlay = () => {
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
    const prevPoint = sectionPoints[activePointIndex - 1];
    if (prevPoint) {
      handleTTSPlayForPoint(prevPoint);
    }
  };

  const handleNextPoint = () => {
    if (!canNext) {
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

  const currentLocation = locations.find(l => l._id === selectedLocationId);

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
        />

        <View style={styles.splitRow}>
          <Animated.View
            ref={leftPanelRef}
            onLayout={() => {
              leftPanelRef.current?.measureInWindow?.((x, y, w, h) => {
                if (w > 0 && h > 0) {
                  leftPanelBoxRef.current = {x, y, w, h};
                }
              });
            }}
            style={[styles.leftPanel, leftPanelAnim]}>
            <AircraftOutline
              selectedLocation={selectedLocationId}
              assignedLocation={assignedLocation}
              customLocations={locations}
              onLocationPress={handleLocationPress}
              onLocationDoublePress={handleLocationDoublePress}
              isSpeaking={ttsStatus === 'playing'}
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

        <ImageViewer
          useModal={false}
          visible={viewerVisible}
          images={viewerImages}
          initialIndex={viewerIndex}
          title={viewerTitle}
          stationLabel={viewerStationLabel}
          originPoint={viewerOrigin}
          isAutoReading={viewerAutoOpenedByTts && (ttsStatus === 'playing' || ttsStatus === 'paused')}
          ttsStatus={ttsStatus}
          onTogglePauseAudio={() => {
            const liveStatus = useTtsStore.getState().status;
            if (liveStatus === 'playing') {
              ttsService.pause();
            } else if (liveStatus === 'paused') {
              ttsService.resume();
            }
          }}
          onStopAudio={handleStopTTS}
          onDismissStart={() => {
            if (autoOpenedByTtsRef.current && activeAutoTriggerKeyRef.current) {
              dismissedAutoKeysRef.current.add(activeAutoTriggerKeyRef.current);
            }
            activeAutoTriggerKeyRef.current = '';
          }}
          onClose={() => {
            if (autoOpenedByTtsRef.current && activeAutoTriggerKeyRef.current) {
              dismissedAutoKeysRef.current.add(activeAutoTriggerKeyRef.current);
            }
            activeAutoTriggerKeyRef.current = '';
            autoPopupHoldOpenRef.current = false;
            setViewerVisible(false);
            setViewerAutoOpenedByTts(false);
            autoLinkedImageOpenRef.current = false;
          }}
        />
      </View>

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
  leftPanel: {
    width: '37%',
    minHeight: 0,
  },
  rightPanel: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  controlsBarHost: {
    zIndex: 200,
    elevation: 200,
  },
});

export default MainScreen;
