import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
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
  const pulseDotAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => setReduceMotion(v))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (ttsStatus !== 'playing' || reduceMotion) {
      pulseDotAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseDotAnim, {
          toValue: 0.25,
          duration: 450,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseDotAnim, {
          toValue: 1,
          duration: 450,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [ttsStatus, reduceMotion, pulseDotAnim]);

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
    if (reduceMotion) {
      slideAnim.setValue(0);
      return;
    }
    slideAnim.setValue(32);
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
    const isPausedThis =
      ttsStatus === 'paused' && currentTtsInfoPointId === item._id;
    const isTtsControllingThis = isSpeakingThis || isPausedThis;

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

    return (
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={() => onInfoPointSelect(item)}
        style={[
          styles.card,
          isSelected && styles.cardSelected,
          isSpeakingThis && styles.cardPlaying,
        ]}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardTitleWrap}>
            {isSpeakingThis ? (
              <Animated.View
                style={[styles.liveVoiceDot, {opacity: pulseDotAnim}]}
              />
            ) : null}
            <Text style={styles.cardTitle}>{item.title}</Text>
          </View>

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

        {/* Always show full text cleanly with zero hiding or collapsing, highlighting active spoken sentence */}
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
                  {sentence}
                </Text>
              </View>
            );
          })}
        </View>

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
                activeOpacity={0.85}>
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
      <View style={styles.headerCard}>
        <Text style={styles.locationTitle}>
          {locationTitle || locationId.toUpperCase()}
        </Text>
        {locationIntro ? (
          <Text style={styles.locationIntro}>{locationIntro}</Text>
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
                activeOpacity={0.85}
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
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  headerCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderColor: 'rgba(11, 31, 58, 0.14)',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    marginBottom: spacing.sm,
  },
  locationTitle: {
    color: '#0B1F3A',
    fontSize: 22,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  locationIntro: {
    color: '#334155',
    fontSize: 14,
    lineHeight: 20,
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
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  cardBody: {
    color: '#1E293B',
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
    fontSize: typography.label,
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
