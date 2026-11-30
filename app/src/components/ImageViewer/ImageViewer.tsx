import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {colors} from '../../theme/colors';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

const RAJALI_CREST = require('../../assets/crest_312.png');
const AIRCRAFT_SIDEVIEW = require('../../assets/aircraft_sideview.png');

export interface ImageViewerItem {
  _id?: string;
  localPath: string;
  caption?: string;
}

export interface PopupOriginPoint {
  x: number;
  y: number;
}

export interface ImageViewerProps {
  visible: boolean;
  images: ImageViewerItem[];
  initialIndex: number;
  onClose: () => void;
  title?: string;
  stationLabel?: string;
  originPoint?: PopupOriginPoint | null;
  isAutoReading?: boolean;
  onStopAudio?: () => void;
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

const ImageViewer: React.FC<ImageViewerProps> = ({
  visible,
  images,
  initialIndex,
  onClose,
  title,
  stationLabel,
  originPoint,
  isAutoReading = false,
  onStopAudio,
}) => {
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const flightProgress = useRef(new Animated.Value(0)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => setReduceMotion(v))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (visible) {
      const clamped = Math.max(
        0,
        Math.min(initialIndex, Math.max(0, images.length - 1)),
      );
      setCurrentIndex(clamped);

      if (reduceMotion) {
        backdropOpacity.setValue(1);
        flightProgress.setValue(1);
      } else {
        backdropOpacity.setValue(0);
        flightProgress.setValue(0);
        Animated.parallel([
          Animated.timing(backdropOpacity, {
            toValue: 1,
            duration: 240,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(flightProgress, {
            toValue: 1,
            duration: 340,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]).start();
      }
    }
  }, [visible, initialIndex, images.length, backdropOpacity, flightProgress, reduceMotion]);

  const handleAnimatedClose = () => {
    if (reduceMotion) {
      onClose();
      return;
    }
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 210,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(flightProgress, {
        toValue: 0,
        duration: 230,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => onClose());
  };

  const currentImage = images[currentIndex];
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < images.length - 1;

  // Origin offset so popup launches directly from the marked aircraft station on screen
  const defaultOriginX = windowWidth * 0.22;
  const defaultOriginY = windowHeight * 0.48;
  const startOffsetX = (originPoint?.x ?? defaultOriginX) - windowWidth / 2;
  const startOffsetY = (originPoint?.y ?? defaultOriginY) - windowHeight / 2;

  const translateX = flightProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [startOffsetX, 0],
  });
  const translateY = flightProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [startOffsetY, startOffsetY * 0.35 - 18, 0],
  });
  const cardScale = flightProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.24, 1],
  });
  const cardOpacity = flightProgress.interpolate({
    inputRange: [0, 0.25, 1],
    outputRange: [0.15, 0.9, 1],
  });

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      supportedOrientations={['landscape']}
      statusBarTranslucent={true}
      onRequestClose={handleAnimatedClose}>
      <Animated.View style={[styles.overlay, {opacity: backdropOpacity}]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleAnimatedClose}
          accessibilityLabel="Close exhibit popup"
        />

        <Animated.View
          style={[
            styles.formalCard,
            {
              opacity: cardOpacity,
              transform: [{translateX}, {translateY}, {scale: cardScale}],
            },
          ]}>
          {/* Top Accent Bar & Header */}
          <View style={styles.topHeader}>
            <View style={styles.headerLeft}>
              <Image
                source={RAJALI_CREST}
                style={styles.crestEmblem}
                resizeMode="contain"
              />
              <View style={styles.headerTextBlock}>
                <View style={styles.stationMetaRow}>
                  {stationLabel ? (
                    <View style={styles.stationTag}>
                      <Image
                        source={AIRCRAFT_SIDEVIEW}
                        style={styles.stationMiniJet}
                        resizeMode="contain"
                      />
                      <Text style={styles.stationTagText} numberOfLines={1}>
                        {stationLabel.toUpperCase()}
                      </Text>
                    </View>
                  ) : null}
                  {isAutoReading ? (
                    <View style={styles.autoReadPill}>
                      <Text style={styles.autoReadText}>
                        NARRATING · AUTO-CLOSES WHEN COMPLETE
                      </Text>
                    </View>
                  ) : null}
                </View>

                {title ? (
                  <View style={styles.breadcrumbRow}>
                    {title.split(' › ').map((segment, idx, arr) => (
                      <React.Fragment key={`${segment}_${idx}`}>
                        <Text
                          style={[
                            styles.breadcrumbSegment,
                            idx === arr.length - 1 && styles.breadcrumbLast,
                          ]}
                          numberOfLines={1}>
                          {segment}
                        </Text>
                        {idx < arr.length - 1 ? (
                          <Text style={styles.breadcrumbSep}> › </Text>
                        ) : null}
                      </React.Fragment>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.topActions}>
              {isAutoReading && onStopAudio ? (
                <TouchableOpacity
                  onPress={onStopAudio}
                  style={styles.stopAudioBtn}
                  activeOpacity={0.78}>
                  <Text style={styles.stopAudioText}>Stop Audio</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={handleAnimatedClose}
                style={styles.closeButton}
                activeOpacity={0.78}
                accessibilityRole="button"
                accessibilityLabel="Close image viewer">
                <Text style={styles.closeIcon}>Close  ✕</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Center Photo Frame */}
          <View style={styles.viewerRow}>
            {images.length > 1 ? (
              <TouchableOpacity
                onPress={() => hasPrev && setCurrentIndex(i => i - 1)}
                disabled={!hasPrev}
                style={[styles.navArrow, !hasPrev && styles.navArrowDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Previous image">
                <Text style={styles.navArrowText}>←</Text>
              </TouchableOpacity>
            ) : null}

            <View style={styles.imageMount}>
              {currentImage ? (
                <Image
                  source={{uri: normalizeImageUri(currentImage.localPath)}}
                  style={styles.image}
                  resizeMode="contain"
                />
              ) : (
                <Text style={styles.emptyText}>Image unavailable</Text>
              )}
            </View>

            {images.length > 1 ? (
              <TouchableOpacity
                onPress={() => hasNext && setCurrentIndex(i => i + 1)}
                disabled={!hasNext}
                style={[styles.navArrow, !hasNext && styles.navArrowDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Next image">
                <Text style={styles.navArrowText}>→</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Bottom Formal Caption & Thumbnails */}
          <View style={styles.bottomSection}>
            {images.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbStrip}>
                {images.map((img, idx) => {
                  const selected = idx === currentIndex;
                  return (
                    <TouchableOpacity
                      key={img._id || `${img.localPath}_${idx}`}
                      onPress={() => setCurrentIndex(idx)}
                      style={[
                        styles.thumbItem,
                        selected && styles.thumbItemSelected,
                      ]}>
                      <Image
                        source={{uri: normalizeImageUri(img.localPath)}}
                        style={styles.thumbImg}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}

            <View style={styles.captionBar}>
              <Text style={styles.captionText} numberOfLines={2}>
                {currentImage?.caption || 'INS Rajali Naval Museum Archival Photograph'}
              </Text>
              {images.length > 1 ? (
                <Text style={styles.counterText}>
                  {currentIndex + 1} / {images.length}
                </Text>
              ) : null}
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(11, 24, 48, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  formalCard: {
    width: '86%',
    height: '86%',
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderTopWidth: 4,
    borderTopColor: '#D97706',
    borderRadius: 6,
    padding: spacing.md,
    justifyContent: 'space-between',
    elevation: 12,
    shadowColor: '#0B1F3A',
    shadowOpacity: 0.28,
    shadowRadius: 20,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  crestEmblem: {
    width: 34,
    height: 42,
  },
  headerTextBlock: {
    flex: 1,
    gap: 3,
  },
  stationMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  stationTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(11, 61, 145, 0.08)',
    borderColor: 'rgba(11, 61, 145, 0.24)',
    borderWidth: 1,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  stationMiniJet: {
    width: 24,
    height: 10,
  },
  stationTagText: {
    color: '#0B3D91',
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  autoReadPill: {
    backgroundColor: 'rgba(217, 119, 6, 0.14)',
    borderColor: '#D97706',
    borderWidth: 1,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  autoReadText: {
    color: '#B45309',
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.5,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  breadcrumbSegment: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '500',
  },
  breadcrumbLast: {
    color: '#0B1F3A',
    fontSize: 14,
    fontWeight: '700',
  },
  breadcrumbSep: {
    color: '#D97706',
    fontSize: 13,
    fontWeight: '700',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stopAudioBtn: {
    backgroundColor: 'rgba(220, 38, 38, 0.1)',
    borderColor: 'rgba(220, 38, 38, 0.35)',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stopAudioText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
  },
  closeButton: {
    backgroundColor: '#0B1F3A',
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.5,
  },
  viewerRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginVertical: spacing.sm,
  },
  navArrow: {
    width: 42,
    height: 52,
    borderRadius: 4,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowDisabled: {
    opacity: 0.3,
  },
  navArrowText: {
    color: '#0B1F3A',
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
  },
  imageMount: {
    flex: 1,
    height: '100%',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 4,
    padding: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
  },
  bottomSection: {
    gap: spacing.xs,
  },
  thumbStrip: {
    gap: spacing.sm,
    paddingBottom: 4,
  },
  thumbItem: {
    width: 72,
    height: 46,
    borderRadius: 4,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    opacity: 0.7,
  },
  thumbItemSelected: {
    borderColor: '#D97706',
    borderWidth: 2,
    opacity: 1,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  captionBar: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  captionText: {
    flex: 1,
    color: '#0B1F3A',
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  counterText: {
    color: '#0B3D91',
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
  },
});

export default ImageViewer;
