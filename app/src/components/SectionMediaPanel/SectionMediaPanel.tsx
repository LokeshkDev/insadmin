import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {ImageItem} from '../../store/contentStore';
import {
  PingBeacon,
  USE_NATIVE_DRIVER,
  useReduceMotion,
} from '../../theme/motion';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

export interface SectionMediaPanelProps {
  images: ImageItem[];
  index: number;
  stationLabel?: string;
  title?: string;
  isAutoReading?: boolean;
  onIndexChange: (index: number) => void;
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

const SectionMediaPanel: React.FC<SectionMediaPanelProps> = ({
  images,
  index,
  stationLabel,
  title,
  isAutoReading = false,
  onIndexChange,
}) => {
  const reduceMotion = useReduceMotion();
  const [stage, setStage] = useState({w: 1, h: 1});
  const [aspect, setAspect] = useState<{w: number; h: number} | null>(null);
  const pulse = useRef(new Animated.Value(1)).current;

  const safeIndex = images.length > 0 ? Math.min(index, images.length - 1) : 0;
  const current = images[safeIndex] ?? null;

  const marks = useMemo(() => {
    if (!current) {
      return [];
    }
    if (current.highlightMarks && current.highlightMarks.length > 0) {
      return current.highlightMarks;
    }
    if (
      typeof current.highlightX === 'number' &&
      typeof current.highlightY === 'number' &&
      typeof current.highlightW === 'number' &&
      typeof current.highlightH === 'number'
    ) {
      return [
        {
          x: current.highlightX,
          y: current.highlightY,
          w: current.highlightW,
          h: current.highlightH,
          label: current.highlightLabel,
        },
      ];
    }
    return [];
  }, [current]);

  const renderedRect = useMemo(() => {
    if (!aspect || stage.w <= 1 || stage.h <= 1) {
      return {left: 0, top: 0, w: stage.w, h: stage.h};
    }
    const scale = Math.min(stage.w / aspect.w, stage.h / aspect.h);
    const w = aspect.w * scale;
    const h = aspect.h * scale;
    return {left: (stage.w - w) / 2, top: (stage.h - h) / 2, w, h};
  }, [aspect, stage.h, stage.w]);

  useEffect(() => {
    if (reduceMotion || marks.length === 0) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 900,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [marks.length, pulse, reduceMotion]);

  const handleStep = (direction: -1 | 1) => {
    if (images.length <= 1) {
      return;
    }
    const next = (safeIndex + direction + images.length) % images.length;
    onIndexChange(next);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.kicker}>
          {(stationLabel || 'Station').toUpperCase()} · VISUAL
        </Text>
        <Text style={styles.title} numberOfLines={2}>
          {title || current?.caption || 'Exhibit Visual'}
        </Text>
        {isAutoReading ? (
          <View style={styles.readingPill}>
            <PingBeacon
              color="#F97316"
              size={8}
              reduceMotion={reduceMotion}
              active={true}
            />
            <Text style={styles.readingText}>FOLLOWING NARRATION</Text>
          </View>
        ) : null}
        <View style={styles.hairline} />
      </View>

      <View
        style={styles.imageStage}
        onLayout={e => {
          const {width, height} = e.nativeEvent.layout;
          if (width > 0 && height > 0) {
            setStage({w: width, h: height});
          }
        }}>
        {current ? (
          <View
            style={[
              styles.imageMount,
              {
                left: renderedRect.left,
                top: renderedRect.top,
                width: renderedRect.w,
                height: renderedRect.h,
              },
            ]}>
            <Image
              source={{uri: normalizeImageUri(current.localPath)}}
              onLoad={e => {
                const src = e.nativeEvent?.source;
                if (src?.width && src?.height) {
                  setAspect({w: src.width, h: src.height});
                }
              }}
              style={styles.image}
              resizeMode="contain"
            />
            {marks.map((mark, idx) => (
              <React.Fragment key={`mark_${idx}_${mark.x}_${mark.y}`}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.highlightBox,
                    {
                      left: `${mark.x * 100}%`,
                      top: `${mark.y * 100}%`,
                      width: `${mark.w * 100}%`,
                      height: `${mark.h * 100}%`,
                      opacity: pulse,
                    },
                  ]}
                />
                {mark.label ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.highlightBadge,
                      {
                        left: `${Math.min(92, mark.x * 100)}%`,
                        top: `${Math.max(0, mark.y * 100)}%`,
                      },
                    ]}>
                    <Text style={styles.highlightBadgeText} numberOfLines={1}>
                      {mark.label}
                    </Text>
                  </View>
                ) : null}
              </React.Fragment>
            ))}
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyGlyph}>▦</Text>
            <Text style={styles.emptyTitle}>NO EXHIBIT IMAGE</Text>
            <Text style={styles.emptyHint}>
              Images linked to this section will appear here while the story is
              read.
            </Text>
          </View>
        )}
      </View>

      {current?.caption ? (
        <Text style={styles.caption} numberOfLines={2}>
          {current.caption}
        </Text>
      ) : null}

      {images.length > 1 ? (
        <View style={styles.navRow}>
          <TouchableOpacity
            onPress={() => handleStep(-1)}
            activeOpacity={0.8}
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel="Previous exhibit image">
            <Text style={styles.navButtonText}>←</Text>
          </TouchableOpacity>
          <Text style={styles.counter}>
            {safeIndex + 1} / {images.length}
          </Text>
          <TouchableOpacity
            onPress={() => handleStep(1)}
            activeOpacity={0.8}
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel="Next exhibit image">
            <Text style={styles.navButtonText}>→</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    marginHorizontal: spacing.sm,
    marginVertical: spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderColor: 'rgba(11, 31, 58, 0.18)',
    borderWidth: 1,
    borderRadius: 6,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  kicker: {
    color: '#B45309',
    fontFamily: typography.fontMono,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.4,
    marginBottom: 3,
  },
  title: {
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
    lineHeight: 22,
  },
  readingPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.55)',
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
  },
  readingText: {
    color: '#9A3412',
    fontFamily: typography.fontMono,
    fontSize: 9,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.9,
  },
  hairline: {
    height: 1,
    marginTop: spacing.sm,
    backgroundColor: 'rgba(180, 83, 9, 0.35)',
  },
  imageStage: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#0B1F3A',
    overflow: 'hidden',
  },
  imageMount: {
    position: 'absolute',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  highlightBox: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: '#F59E0B',
    borderRadius: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    shadowColor: '#F59E0B',
    shadowOffset: {width: 0, height: 0},
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 6,
  },
  highlightBadge: {
    position: 'absolute',
    maxWidth: '80%',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 3,
    backgroundColor: 'rgba(11, 31, 58, 0.94)',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  highlightBadgeText: {
    color: '#FEF3C7',
    fontFamily: typography.fontMono,
    fontSize: 9,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.5,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    gap: 8,
  },
  emptyGlyph: {
    color: 'rgba(254, 243, 199, 0.7)',
    fontSize: 40,
    lineHeight: 44,
  },
  emptyTitle: {
    color: '#FEF3C7',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.3,
  },
  emptyHint: {
    color: 'rgba(254, 243, 199, 0.72)',
    fontFamily: typography.fontSans,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  caption: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: '#334155',
    fontFamily: typography.fontSans,
    fontSize: 12,
    lineHeight: 17,
    borderTopWidth: 1,
    borderTopColor: 'rgba(11, 31, 58, 0.12)',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(11, 31, 58, 0.12)',
  },
  navButton: {
    width: 36,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    backgroundColor: '#0B3D91',
  },
  navButtonText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
  },
  counter: {
    color: '#0B1F3A',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1,
  },
});

export default SectionMediaPanel;
