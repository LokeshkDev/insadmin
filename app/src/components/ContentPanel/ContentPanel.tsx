import React, {useEffect, useRef} from 'react';
import {
  Animated,
  FlatList,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import {ImageItem, InfoPoint, Section} from '../../store/contentStore';
import {useTtsStore} from '../../store/ttsStore';
import {
  AnimaxxingPressable,
  MOTION_TOKENS,
  PingBeacon,
  SIGNATURE_EASING,
  StaggerReveal,
  USE_NATIVE_DRIVER,
  useReduceMotion,
  useSweepRule,
} from '../../theme/motion';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';
import {splitSentences} from '../../utils/sentenceSplitter';

export interface ContentPanelProps {
  locationId: string;
  locationTitle?: string;
  locationIntro?: string;
  sections: Section[];
  infoPoints: InfoPoint[];
  images: Record<string, ImageItem[]> | ImageItem[];
  selectedSectionId: string | null;
  selectedInfoPointId?: string | null;
  onSectionChange: (sectionId: string) => void;
  onSectionDoublePress?: (sectionId: string) => void;
  onInfoPointSelect: (infoPoint: InfoPoint) => void;
  onImagePress: (images: ImageItem[], index: number) => void;
  onTTSPlay: (infoPoint: InfoPoint) => void;
}

function normalizeImageUri(localPath: string): string {
  if (
    localPath.startsWith('file://') ||
    localPath.startsWith('content://') ||
    localPath.startsWith('http://') ||
    localPath.startsWith('https://') ||
    localPath.startsWith('data:') ||
    localPath.startsWith('blob:')
  ) {
    return localPath;
  }
  return `file://${localPath}`;
}

const ContentPanel: React.FC<ContentPanelProps> = ({
  locationId,
  locationTitle,
  locationIntro,
  sections,
  infoPoints,
  images,
  selectedSectionId,
  selectedInfoPointId,
  onSectionChange,
  onSectionDoublePress,
  onInfoPointSelect,
  onImagePress,
  onTTSPlay,
}) => {
  const slideAnim = useRef(new Animated.Value(0)).current;
  const sectionAnim = useRef(new Animated.Value(1)).current;
  const previousSectionIdRef = useRef(selectedSectionId);
  const lastSectionTapRef = useRef<{id: string; time: number}>({
    id: '',
    time: 0,
  });

  const ttsStatus = useTtsStore(state => state.status);
  const currentTtsInfoPointId = useTtsStore(state => state.currentInfoPointId);
  const currentChunkText = useTtsStore(state => state.currentChunkText);
  const currentSentenceIndex = useTtsStore(state => state.currentSentenceIndex);

  const reduceMotion = useReduceMotion();
  const headerRuleAnim = useSweepRule({
    delay: 140,
    duration: 480,
    reduceMotion,
    triggerKey: locationId,
  });

  const displayedPoints = selectedSectionId
    ? infoPoints.filter(ip => ip.sectionId === selectedSectionId)
    : infoPoints;

  const activePoint =
    displayedPoints.find(ip => ip._id === selectedInfoPointId) ||
    displayedPoints[0] ||
    null;

  const handleSectionPillPress = (sectionId: string) => {
    const now = Date.now();
    const isDouble =
      lastSectionTapRef.current.id === sectionId &&
      now - lastSectionTapRef.current.time < 420;
    lastSectionTapRef.current = {id: sectionId, time: now};
    onSectionChange(sectionId);
    if (isDouble && onSectionDoublePress) {
      lastSectionTapRef.current = {id: '', time: 0};
      onSectionDoublePress(sectionId);
    }
  };

  useEffect(() => {
    slideAnim.stopAnimation();
    if (reduceMotion) {
      slideAnim.setValue(0);
      return;
    }
    slideAnim.setValue(MOTION_TOKENS.distance.page);
    const anim = Animated.timing(slideAnim, {
      toValue: 0,
      duration: MOTION_TOKENS.duration.page,
      easing: SIGNATURE_EASING,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();
    return () => anim.stop();
  }, [locationId, slideAnim, reduceMotion]);

  useEffect(() => {
    if (previousSectionIdRef.current === selectedSectionId) {
      return;
    }
    previousSectionIdRef.current = selectedSectionId;

    sectionAnim.stopAnimation();
    if (reduceMotion) {
      sectionAnim.setValue(1);
      return;
    }

    sectionAnim.setValue(0);
    const anim = Animated.timing(sectionAnim, {
      toValue: 1,
      duration: MOTION_TOKENS.duration.component,
      easing: SIGNATURE_EASING,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();
    return () => anim.stop();
  }, [selectedSectionId, sectionAnim, reduceMotion]);

  const getImagesForInfoPoint = (infoPointId: string): ImageItem[] => {
    if (Array.isArray(images)) {
      return images.filter(img => img.infoPointId === infoPointId);
    }
    return images[infoPointId] ?? [];
  };

  const renderSentenceWithHighlights = (
    sentence: string,
    itemImages: ImageItem[],
  ) => {
    const phrased = itemImages
      .map(im => ({image: im, raw: (im.linkedPhrase || '').trim()}))
      .filter(entry => entry.raw.length >= 2);

    if (phrased.length === 0) {
      return sentence;
    }

    const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const buildFlexiblePattern = (rawPhrase: string) => {
      const words = rawPhrase.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
      if (words.length <= 1) {
        return escapeRegex(rawPhrase);
      }
      return words.map(w => escapeRegex(w)).join('[\\s,;:\\-–—()\'"]*\\s+');
    };

    const matches: Array<{start: number; end: number; image: ImageItem}> = [];
    for (const entry of phrased) {
      let idx = sentence.toLowerCase().indexOf(entry.raw.toLowerCase());
      let len = entry.raw.length;
      if (idx < 0) {
        const cleanBody = entry.raw.replace(/^[,.;:!?()\s]+|[,.;:!?()\s]+$/g, '');
        if (cleanBody.length >= 2) {
          idx = sentence.toLowerCase().indexOf(cleanBody.toLowerCase());
          len = cleanBody.length;
        }
      }
      if (idx < 0) {
        try {
          const rx = new RegExp(buildFlexiblePattern(entry.raw), 'i');
          const m = rx.exec(sentence);
          if (m && typeof m.index === 'number') {
            idx = m.index;
            len = m[0].length;
          }
        } catch {
          // Ignore malformed regex
        }
      }
      if (idx >= 0) {
        matches.push({start: idx, end: idx + len, image: entry.image});
      }
    }

    if (matches.length === 0) {
      return sentence;
    }

    matches.sort((a, b) => a.start - b.start);
    const merged: typeof matches = [];
    for (const m of matches) {
      if (merged.length === 0 || m.start >= merged[merged.length - 1].end) {
        merged.push(m);
      }
    }

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    merged.forEach((m, i) => {
      if (m.start > cursor) {
        parts.push(sentence.slice(cursor, m.start));
      }
      const snippet = sentence.slice(m.start, m.end);
      parts.push(
        <Text
          key={`hl_${i}_${m.start}`}
          style={styles.linkedPhraseText}
          accessibilityRole="link"
          accessibilityLabel={`View image for ${snippet}`}
          onPress={e => {
            (e as unknown as {stopPropagation?: () => void})?.stopPropagation?.();
            onImagePress([m.image], 0);
          }}>
          {snippet}
        </Text>,
      );
      cursor = m.end;
    });
    if (cursor < sentence.length) {
      parts.push(sentence.slice(cursor));
    }
    return <>{parts}</>;
  };

  const renderInfoPoint = ({
    item,
    index,
  }: {
    item: InfoPoint;
    index: number;
  }) => {
    const itemImages = getImagesForInfoPoint(item._id);
    const isSelected = activePoint?._id === item._id;
    const isSpeakingThis =
      ttsStatus === 'playing' && currentTtsInfoPointId === item._id;
    const isPausedThis =
      ttsStatus === 'paused' && currentTtsInfoPointId === item._id;
    const isTtsControllingThis = isSpeakingThis || isPausedThis;

    const sentences = splitSentences(item.body || '');

    const cardChunk = currentChunkText.trim();
    const cardMatchIdx =
      isTtsControllingThis && cardChunk.length > 0
        ? sentences.findIndex(
            s => s.includes(cardChunk) || cardChunk.includes(s),
          )
        : -1;
    const activeSentenceIdx = !isTtsControllingThis || sentences.length === 0
      ? -1
      : cardMatchIdx >= 0
        ? cardMatchIdx
        : currentSentenceIndex > 0
          ? Math.min(currentSentenceIndex - 1, sentences.length - 1)
          : 0;

    return (
      <StaggerReveal
        index={index}
        baseDelay={50}
        stepMs={75}
        duration={390}
        distance={20}
        scaleFrom={0.96}
        reduceMotion={reduceMotion}
        triggerKey={`${locationId}_${selectedSectionId || 'all'}`}>
        <View
          style={[
            styles.card,
            isSelected && styles.cardSelected,
            isSpeakingThis && styles.cardPlaying,
          ]}>
          <View style={styles.cardHeaderRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => onInfoPointSelect(item)}
              style={styles.cardTitleWrap}>
              {isSpeakingThis ? (
                <PingBeacon
                  color="#F97316"
                  size={9}
                  reduceMotion={reduceMotion}
                  active={isSpeakingThis}
                />
              ) : null}
              <Text style={styles.cardTitle}>{item.title}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.playButton,
                isSpeakingThis && styles.playButtonActive,
              ]}
              onPress={() => onTTSPlay(item)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={
                isSpeakingThis
                  ? `Pause narration for ${item.title}`
                  : `Listen to narration for ${item.title}`
              }>
              <Text style={styles.playButtonText}>
                {isSpeakingThis ? 'Pause' : isPausedThis ? 'Resume' : 'Listen'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Show full text cleanly with no thumbnails; clicking highlighted phrases opens their popup image */}
          <View style={styles.sentencesWrap}>
            {sentences.map((sentence, idx) => {
              const isHighlighted = activeSentenceIdx === idx;
              return (
                <View
                  key={idx}
                  style={[
                    styles.sentenceRow,
                    isHighlighted && styles.sentenceHighlighted,
                  ]}>
                  <Text
                    style={[
                      styles.cardBody,
                      isHighlighted && styles.sentenceHighlightedText,
                    ]}>
                    {renderSentenceWithHighlights(sentence, itemImages)}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </StaggerReveal>
    );
  };

  return (
    <Animated.View
      style={[
        styles.container,
        {transform: [{translateX: slideAnim}]},
      ]}>
      <View style={styles.headerCard}>
        {(() => {
          const activeSec =
            sections.find(s => s._id === selectedSectionId) ||
            sections[0] ||
            null;
          const topTitle =
            activeSec?.title || locationTitle || locationId.toUpperCase();
          const topDesc =
            (activeSec?.description || '').trim() ||
            (locationIntro || '').trim();
          const stationLabel = (locationTitle || locationId).toUpperCase();
          return (
            <>
              {activeSec ? (
                <Text style={styles.stationKicker}>
                  {stationLabel} · SECTION
                </Text>
              ) : null}
              <Text style={styles.locationTitle}>{topTitle}</Text>
              {topDesc ? (
                <Text style={styles.locationIntro}>{topDesc}</Text>
              ) : null}
            </>
          );
        })()}
        <Animated.View style={[styles.headerRule, headerRuleAnim]} />
      </View>

      <View style={styles.tabsWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsContent}>
          {sections.map(section => {
            const isActive = section._id === selectedSectionId;
            return (
              <AnimaxxingPressable
                key={section._id}
                onPress={() => handleSectionPillPress(section._id)}
                reduceMotion={reduceMotion}
                style={[styles.tabPill, isActive && styles.tabPillActive]}>
                <Text
                  style={[
                    styles.tabLabel,
                    isActive && styles.tabLabelActive,
                  ]}>
                  {section.title}
                </Text>
              </AnimaxxingPressable>
            );
          })}
        </ScrollView>
      </View>

      <Animated.View
        style={[
          styles.listWrap,
          {
            opacity: sectionAnim,
            transform: [
              {
                translateY: sectionAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [8, 0],
                }),
              },
            ],
          },
        ]}>
        <FlatList
          data={displayedPoints}
          keyExtractor={item => item._id}
          renderItem={renderInfoPoint}
          style={[
            styles.list,
            Platform.select({
              web: {overflowY: 'scroll'} as unknown as ViewStyle,
              default: undefined,
            }),
          ]}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={true}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                No information points available for this section yet.
              </Text>
            </View>
          }
        />
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  headerCard: {
    flexShrink: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderColor: 'rgba(11, 31, 58, 0.14)',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    marginBottom: spacing.sm,
  },
  stationKicker: {
    color: '#B45309',
    fontFamily: typography.fontMono,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.4,
    marginBottom: 2,
  },
  locationTitle: {
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 22,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  locationIntro: {
    color: '#334155',
    fontFamily: typography.fontSans,
    fontSize: 14,
    lineHeight: 20,
  },
  headerRule: {
    height: 1.5,
    width: '100%',
    backgroundColor: 'rgba(180, 83, 9, 0.45)',
    marginTop: 8,
  },
  tabsWrapper: {
    marginBottom: spacing.sm,
    minHeight: 42,
  },
  tabsContent: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.md,
  },
  tabPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderColor: 'rgba(11, 31, 58, 0.18)',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: 'center',
  },
  tabPillActive: {
    backgroundColor: '#0B3D91',
    borderColor: '#0B3D91',
  },
  tabLabel: {
    color: '#1E293B',
    fontFamily: typography.fontSansMedium,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  tabLabelActive: {
    color: '#FFFFFF',
  },
  listWrap: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  list: {
    flex: 1,
    minHeight: 0,
  },
  listContent: {
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.80)',
    borderColor: 'rgba(11, 31, 58, 0.14)',
    borderWidth: 1,
    borderRadius: 6,
    padding: spacing.md,
  },
  cardSelected: {
    borderColor: '#0B3D91',
    borderWidth: 1.5,
  },
  cardPlaying: {
    borderColor: '#D97706',
    borderWidth: 1.5,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveVoiceDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#D97706',
  },
  cardTitle: {
    flex: 1,
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: typography.bodyLG,
    fontWeight: typography.fontWeightBold,
  },
  playButton: {
    backgroundColor: '#0B3D91',
    borderRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  playButtonActive: {
    backgroundColor: '#D97706',
  },
  playButtonText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  cardBody: {
    color: '#1E293B',
    fontFamily: typography.fontSans,
    fontSize: typography.bodyMD,
    lineHeight: 25,
  },
  sentencesWrap: {
    gap: 4,
  },
  sentenceRow: {
    borderRadius: 4,
  },
  sentenceHighlighted: {
    backgroundColor: 'rgba(217, 119, 6, 0.14)',
    borderLeftWidth: 3,
    borderLeftColor: '#D97706',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sentenceHighlightedText: {
    color: '#0B1F3A',
    fontWeight: typography.fontWeightSemibold,
  },
  linkedPhraseText: {
    backgroundColor: 'rgba(245, 158, 11, 0.24)',
    color: '#9A3412',
    fontWeight: typography.fontWeightBold,
    textDecorationLine: 'underline',
  },
  thumbnailsScroll: {
    marginTop: spacing.md,
  },
  thumbnailsContainer: {
    gap: spacing.sm,
  },
  thumbWrapper: {
    width: 148,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: 'rgba(11, 31, 58, 0.16)',
  },
  thumbnail: {
    width: 148,
    height: 92,
  },
  thumbCaption: {
    color: '#334155',
    fontFamily: typography.fontMono,
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  emptyBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.80)',
    borderColor: 'rgba(11, 31, 58, 0.16)',
    borderWidth: 1,
    borderRadius: 6,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    color: '#475569',
    fontSize: typography.bodyMD,
  },
});

export default ContentPanel;
