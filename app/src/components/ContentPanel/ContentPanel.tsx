import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  FlatList,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {ImageItem, InfoPoint, Section} from '../../store/contentStore';
import {useTtsStore} from '../../store/ttsStore';
import {colors} from '../../theme/colors';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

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
    localPath.startsWith('https://')
  ) {
    return localPath;
  }
  return `file://${localPath}`;
}

function splitSentences(text: string): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return [];
  }
  const matches = clean.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g);
  if (!matches) {
    return [clean];
  }
  return matches.map(s => s.trim()).filter(s => s.length > 0);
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
  const lastSectionTapRef = useRef<{id: string; time: number}>({
    id: '',
    time: 0,
  });

  const ttsStatus = useTtsStore(state => state.status);
  const currentTtsInfoPointId = useTtsStore(state => state.currentInfoPointId);
  const currentChunkText = useTtsStore(state => state.currentChunkText);
  const currentSentenceIndex = useTtsStore(state => state.currentSentenceIndex);

  const [reduceMotion, setReduceMotion] = useState(false);
  const [typedCount, setTypedCount] = useState(0);
  const [sentenceTypedCount, setSentenceTypedCount] = useState(0);
  const [forceFullText, setForceFullText] = useState(false);
  const revealKeyRef = useRef<string>('');
  const activeSentenceKeyRef = useRef<string>('');
  const typewriterTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sentenceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => setReduceMotion(v))
      .catch(() => undefined);
  }, []);

  const displayedPoints = selectedSectionId
    ? infoPoints.filter(ip => ip.sectionId === selectedSectionId)
    : infoPoints;

  const activePoint =
    displayedPoints.find(ip => ip._id === selectedInfoPointId) ||
    displayedPoints[0] ||
    null;

  const activeBodyLength = (activePoint?.body || '').replace(/\s+/g, ' ').trim().length;
  const nextRevealKey = activePoint
    ? `${locationId}|${selectedSectionId || ''}|${activePoint._id}|${activeBodyLength}`
    : '';

  const isTtsActiveForSelected =
    Boolean(activePoint) &&
    currentTtsInfoPointId === activePoint?._id &&
    (ttsStatus === 'playing' || ttsStatus === 'paused');

  // Resolve currently spoken sentence index for the active point
  const activeSentences = splitSentences(activePoint?.body || '');
  const cleanChunk = currentChunkText.trim();
  const exactActiveIdx =
    isTtsActiveForSelected && cleanChunk.length > 0
      ? activeSentences.findIndex(s => s.trim() === cleanChunk)
      : -1;
  const resolvedActiveSentenceIdx = !isTtsActiveForSelected || activeSentences.length === 0
    ? -1
    : exactActiveIdx >= 0
      ? exactActiveIdx
      : currentSentenceIndex > 0
        ? Math.min(currentSentenceIndex - 1, activeSentences.length - 1)
        : 0;

  // Slow museum typewriter reveal when browsing (not actively playing TTS)
  useEffect(() => {
    if (revealKeyRef.current === nextRevealKey) {
      return;
    }
    revealKeyRef.current = nextRevealKey;

    if (typewriterTimerRef.current) {
      clearInterval(typewriterTimerRef.current);
      typewriterTimerRef.current = null;
    }

    if (!activePoint || activeBodyLength === 0 || reduceMotion) {
      setTypedCount(activeBodyLength);
      setForceFullText(true);
      return;
    }

    setForceFullText(false);
    setTypedCount(0);

    let current = 0;
    const timer = setInterval(() => {
      current += 1;
      if (current >= activeBodyLength) {
        setTypedCount(activeBodyLength);
        clearInterval(timer);
        typewriterTimerRef.current = null;
      } else {
        setTypedCount(current);
      }
    }, 42);
    typewriterTimerRef.current = timer;

    return () => {
      clearInterval(timer);
      if (typewriterTimerRef.current === timer) {
        typewriterTimerRef.current = null;
      }
    };
  }, [nextRevealKey, activePoint, activeBodyLength, reduceMotion]);

  // Per-sentence animated typing synchronized while voice reader plays
  useEffect(() => {
    if (sentenceTimerRef.current) {
      clearInterval(sentenceTimerRef.current);
      sentenceTimerRef.current = null;
    }

    if (!isTtsActiveForSelected || resolvedActiveSentenceIdx < 0 || forceFullText) {
      activeSentenceKeyRef.current = '';
      return;
    }

    // Stop initial idle typing timer while voice-synced per-sentence typing takes over
    if (typewriterTimerRef.current) {
      clearInterval(typewriterTimerRef.current);
      typewriterTimerRef.current = null;
    }

    const sentenceText = activeSentences[resolvedActiveSentenceIdx] || '';
    const sKey = `${activePoint?._id}|${resolvedActiveSentenceIdx}|${sentenceText.length}`;
    let startCount = 0;
    if (activeSentenceKeyRef.current !== sKey) {
      activeSentenceKeyRef.current = sKey;
      setSentenceTypedCount(reduceMotion ? sentenceText.length : 0);
      startCount = reduceMotion ? sentenceText.length : 0;
    } else {
      startCount = sentenceTypedCount;
    }

    if (reduceMotion || ttsStatus !== 'playing' || startCount >= sentenceText.length) {
      return;
    }

    let current = startCount;
    const timer = setInterval(() => {
      current += 1;
      if (current >= sentenceText.length) {
        setSentenceTypedCount(sentenceText.length);
        clearInterval(timer);
        sentenceTimerRef.current = null;
      } else {
        setSentenceTypedCount(current);
      }
    }, 52);
    sentenceTimerRef.current = timer;

    return () => {
      clearInterval(timer);
      if (sentenceTimerRef.current === timer) {
        sentenceTimerRef.current = null;
      }
    };
  }, [
    isTtsActiveForSelected,
    resolvedActiveSentenceIdx,
    ttsStatus,
    forceFullText,
    reduceMotion,
    activePoint?._id,
    activeSentences,
    sentenceTypedCount,
  ]);

  const handleShowFullText = () => {
    if (typewriterTimerRef.current) {
      clearInterval(typewriterTimerRef.current);
      typewriterTimerRef.current = null;
    }
    if (sentenceTimerRef.current) {
      clearInterval(sentenceTimerRef.current);
      sentenceTimerRef.current = null;
    }
    setTypedCount(activeBodyLength);
    setForceFullText(true);
  };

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
    if (reduceMotion) {
      slideAnim.setValue(0);
      return;
    }
    slideAnim.setValue(36);
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 240,
      useNativeDriver: true,
    }).start();
  }, [locationId, slideAnim, reduceMotion]);

  const getImagesForInfoPoint = (infoPointId: string): ImageItem[] => {
    if (Array.isArray(images)) {
      return images.filter(img => img.infoPointId === infoPointId);
    }
    return images[infoPointId] ?? [];
  };

  const renderInfoPoint = ({item}: {item: InfoPoint}) => {
    const itemImages = getImagesForInfoPoint(item._id);
    const isSelected = activePoint?._id === item._id;
    const isSpeakingThis =
      ttsStatus === 'playing' && currentTtsInfoPointId === item._id;
    const isTtsControllingThis =
      currentTtsInfoPointId === item._id &&
      (ttsStatus === 'playing' || ttsStatus === 'paused');

    const fullBody = (item.body || '').replace(/\s+/g, ' ').trim();
    const sentences = splitSentences(item.body || '');

    const cardChunk = currentChunkText.trim();
    const cardExactIdx =
      isTtsControllingThis && cardChunk.length > 0
        ? sentences.findIndex(s => s.trim() === cardChunk)
        : -1;
    const activeSentenceIdx = !isTtsControllingThis || sentences.length === 0
      ? -1
      : cardExactIdx >= 0
        ? cardExactIdx
        : currentSentenceIndex > 0
          ? Math.min(currentSentenceIndex - 1, sentences.length - 1)
          : 0;

    const isIdleTypewriting =
      isSelected &&
      !forceFullText &&
      !isTtsControllingThis &&
      typedCount < fullBody.length;

    const isSentenceTyping =
      isSelected &&
      !forceFullText &&
      isTtsControllingThis &&
      activeSentenceIdx >= 0 &&
      (activeSentenceIdx < sentences.length - 1 ||
        sentenceTypedCount < (sentences[activeSentenceIdx]?.length ?? 0));

    return (
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => onInfoPointSelect(item)}
        style={[
          styles.card,
          isSelected && styles.cardSelected,
          isSpeakingThis && styles.cardPlaying,
        ]}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          {isIdleTypewriting || isSentenceTyping ? (
            <TouchableOpacity
              onPress={handleShowFullText}
              style={styles.showFullBtn}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Show full text immediately">
              <Text style={styles.showFullBtnText}>Show full text</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[
              styles.playButton,
              isSpeakingThis && styles.playButtonActive,
            ]}
            onPress={() => onTTSPlay(item)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Play narration for ${item.title}`}>
            <Text style={styles.playButtonText}>
              {isSpeakingThis ? '🔊 Playing' : '▶ Play'}
            </Text>
          </TouchableOpacity>
        </View>

        {isIdleTypewriting ? (
          <Text style={styles.cardBody}>
            {fullBody.slice(0, typedCount)}
            <Text style={styles.typewriterHiddenTail}>
              {fullBody.slice(typedCount)}
            </Text>
          </Text>
        ) : (
          <View style={styles.sentencesWrap}>
            {sentences.map((sentence, idx) => {
              const isHighlighted = activeSentenceIdx === idx;
              const isCompletedBefore =
                activeSentenceIdx >= 0 && idx < activeSentenceIdx;
              const isFutureUnreached =
                !forceFullText &&
                isTtsControllingThis &&
                activeSentenceIdx >= 0 &&
                idx > activeSentenceIdx;

              if (isHighlighted && !forceFullText && isSelected) {
                const visibleSlice = sentence.slice(0, sentenceTypedCount);
                const hiddenSlice = sentence.slice(sentenceTypedCount);
                return (
                  <View
                    key={idx}
                    style={[styles.sentenceRow, styles.sentenceHighlighted]}>
                    <Text style={[styles.cardBody, styles.sentenceHighlightedText]}>
                      {visibleSlice}
                      {hiddenSlice.length > 0 ? (
                        <Text style={styles.typewriterHiddenTail}>
                          {hiddenSlice}
                        </Text>
                      ) : null}
                    </Text>
                  </View>
                );
              }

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
                      isCompletedBefore && styles.sentenceCompleted,
                      isFutureUnreached && styles.typewriterHiddenTail,
                    ]}>
                    {sentence}
                  </Text>
                </View>
              );
            })}
          </View>
        )}

        {itemImages.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.thumbnailsScroll}
            contentContainerStyle={styles.thumbnailsContainer}>
            {itemImages.map((img, index) => (
              <TouchableOpacity
                key={img._id}
                style={styles.thumbWrapper}
                onPress={() => onImagePress(itemImages, index)}
                activeOpacity={0.8}>
                <Image
                  source={{uri: normalizeImageUri(img.localPath)}}
                  style={styles.thumbnail}
                  resizeMode="cover"
                />
                {img.caption ? (
                  <Text style={styles.thumbCaption} numberOfLines={1}>
                    {img.caption}
                  </Text>
                ) : null}
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <Animated.View
      style={[
        styles.container,
        {transform: [{translateX: slideAnim}]},
      ]}>
      <View style={styles.headerBlock}>
        <Text style={styles.locationTitle}>
          {locationTitle || locationId.toUpperCase()}
        </Text>
        {locationIntro ? (
          <Text style={styles.locationIntro} numberOfLines={2}>
            {locationIntro}
          </Text>
        ) : null}
      </View>

      <View style={styles.tabsWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsContent}>
          {sections.map(section => {
            const isActive = section._id === selectedSectionId;
            return (
              <TouchableOpacity
                key={section._id}
                onPress={() => handleSectionPillPress(section._id)}
                activeOpacity={0.8}
                style={[styles.tabPill, isActive && styles.tabPillActive]}>
                <Text
                  style={[
                    styles.tabLabel,
                    isActive && styles.tabLabelActive,
                  ]}>
                  {section.title}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={displayedPoints}
        keyExtractor={item => item._id}
        renderItem={renderInfoPoint}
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
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(242, 246, 252, 0.78)',
    padding: spacing.md,
  },
  headerBlock: {
    marginBottom: spacing.sm,
  },
  locationTitle: {
    color: colors.accent,
    fontSize: typography.headingLG,
    fontWeight: typography.fontWeightBold,
    marginBottom: 4,
  },
  locationIntro: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
    lineHeight: 20,
  },
  tabsWrapper: {
    marginBottom: spacing.md,
    minHeight: 44,
  },
  tabsContent: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.md,
  },
  tabPill: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    minHeight: 40,
    justifyContent: 'center',
  },
  tabPillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accentGlow,
  },
  tabLabel: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  tabLabelActive: {
    color: '#FFFFFF',
  },
  listContent: {
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.md,
  },
  cardSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.surfaceAlt,
  },
  cardPlaying: {
    borderColor: colors.highlight,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardTitle: {
    flex: 1,
    color: colors.text,
    fontSize: typography.bodyLG,
    fontWeight: typography.fontWeightBold,
  },
  showFullBtn: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 34,
    justifyContent: 'center',
  },
  showFullBtnText: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: typography.fontWeightSemibold,
  },
  playButton: {
    backgroundColor: colors.accent,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
  },
  playButtonActive: {
    backgroundColor: colors.highlight,
  },
  playButtonText: {
    color: '#FFFFFF',
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  cardBody: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
    lineHeight: 24,
  },
  typewriterHiddenTail: {
    color: 'transparent',
  },
  sentencesWrap: {
    gap: 4,
  },
  sentenceRow: {
    borderRadius: 4,
  },
  sentenceHighlighted: {
    backgroundColor: 'rgba(217, 119, 6, 0.12)',
    borderLeftWidth: 3,
    borderLeftColor: colors.highlight,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  sentenceHighlightedText: {
    color: colors.text,
    fontWeight: typography.fontWeightSemibold,
  },
  sentenceCompleted: {
    color: '#64748B',
  },
  thumbnailsScroll: {
    marginTop: spacing.md,
  },
  thumbnailsContainer: {
    gap: spacing.sm,
  },
  thumbWrapper: {
    width: 140,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: colors.headerBg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumbnail: {
    width: 140,
    height: 88,
  },
  thumbCaption: {
    color: colors.textMuted,
    fontSize: typography.label,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  emptyBox: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
  },
});

export default ContentPanel;
