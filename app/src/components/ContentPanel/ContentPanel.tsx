import React, {useEffect, useRef} from 'react';
import {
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
  const ttsStatus = useTtsStore(state => state.status);
  const currentTtsInfoPointId = useTtsStore(state => state.currentInfoPointId);
  const currentChunkText = useTtsStore(state => state.currentChunkText);
  const currentSentenceIndex = useTtsStore(state => state.currentSentenceIndex);

  useEffect(() => {
    slideAnim.setValue(50);
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 280,
      useNativeDriver: true,
    }).start();
  }, [locationId, slideAnim]);

  const getImagesForInfoPoint = (infoPointId: string): ImageItem[] => {
    if (Array.isArray(images)) {
      return images.filter(img => img.infoPointId === infoPointId);
    }
    return images[infoPointId] ?? [];
  };

  const displayedPoints = selectedSectionId
    ? infoPoints.filter(ip => ip.sectionId === selectedSectionId)
    : infoPoints;

  const renderInfoPoint = ({item}: {item: InfoPoint}) => {
    const itemImages = getImagesForInfoPoint(item._id);
    const isSelected = selectedInfoPointId === item._id;
    const isSpeakingThis =
      ttsStatus === 'playing' && currentTtsInfoPointId === item._id;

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

        {(() => {
          const sentences = splitSentences(item.body || '');
          const isSpeakingActive = isSpeakingThis && sentences.length > 0;
          const cleanChunk = currentChunkText.trim();
          const exactIdx = isSpeakingActive && cleanChunk.length > 0
            ? sentences.findIndex(s => s.trim() === cleanChunk)
            : -1;
          const activeSentenceIdx = !isSpeakingActive
            ? -1
            : exactIdx >= 0
              ? exactIdx
              : currentSentenceIndex > 0
                ? Math.min(currentSentenceIndex - 1, sentences.length - 1)
                : -1;

          return (
            <View style={styles.sentencesWrap}>
              {sentences.map((sentence, idx) => {
                const isHighlighted = activeSentenceIdx === idx;
                const isMuted = activeSentenceIdx >= 0 && !isHighlighted;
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
                        isMuted && styles.sentenceMuted,
                      ]}>
                      {sentence}
                    </Text>
                  </View>
                );
              })}
            </View>
          );
        })()}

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
    backgroundColor: 'rgba(242, 246, 252, 0.72)',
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
    borderRadius: 20,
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
    borderRadius: 12,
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
  playButton: {
    backgroundColor: colors.accent,
    borderRadius: 18,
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
  sentenceMuted: {
    color: '#94A3B8',
  },
  thumbnailsScroll: {
    marginTop: spacing.md,
  },
  thumbnailsContainer: {
    gap: spacing.sm,
  },
  thumbWrapper: {
    width: 140,
    borderRadius: 8,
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
    borderRadius: 12,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
  },
});

export default ContentPanel;
