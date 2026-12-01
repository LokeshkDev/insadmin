import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewStyle,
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

interface ScalePressableProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityRole?: 'button';
  accessibilityLabel?: string;
  reduceMotion: boolean;
}

const ScalePressable: React.FC<ScalePressableProps> = ({
  children,
  style,
  onPress,
  disabled,
  accessibilityRole,
  accessibilityLabel,
  reduceMotion,
}) => {
  const scale = useRef(new Animated.Value(1)).current;

  const animateScale = (toValue: number) => {
    if (reduceMotion) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, {
      toValue,
      speed: 40,
      bounciness: 0,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => animateScale(0.97)}
      onPressOut={() => animateScale(1)}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}>
      <Animated.View style={[style, {transform: [{scale}]}]}>
        {children}
      </Animated.View>
    </Pressable>
  );
};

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
  const imageProgress = useRef(new Animated.Value(1)).current;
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
            duration: 200,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(flightProgress, {
            toValue: 1,
            duration: 260,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]).start();
      }
    }
  }, [visible, initialIndex, images.length, backdropOpacity, flightProgress, reduceMotion]);

  useEffect(() => {
    if (!visible || reduceMotion) {
      imageProgress.setValue(1);
      return;
    }
    imageProgress.setValue(0.5);
    Animated.timing(imageProgress, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [currentIndex, visible, reduceMotion, imageProgress]);

  const handleAnimatedClose = () => {
    if (reduceMotion) {
      onClose();
      return;
    }
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(flightProgress, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => onClose());
  };

  const currentImage = images[currentIndex];
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < images.length - 1;

  const maxOriginOffset = 28;
  const rawOriginX = (originPoint?.x ?? windowWidth / 2) - windowWidth / 2;
  const rawOriginY = (originPoint?.y ?? windowHeight / 2) - windowHeight / 2;
  const startOffsetX = Math.max(
    -maxOriginOffset,
    Math.min(maxOriginOffset, rawOriginX),
  );
  const startOffsetY = Math.max(
    -maxOriginOffset,
    Math.min(maxOriginOffset, rawOriginY),
  );

  const translateX = flightProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [startOffsetX, 0],
  });
  const translateY = flightProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [startOffsetY, 0],
  });
  const cardScale = flightProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1],
  });
  const cardOpacity = flightProgress.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [0.25, 0.92, 1],
  });
  const imageScale = imageProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [1.015, 1],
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
                <ScalePressable
                  onPress={onStopAudio}
                  style={styles.stopAudioBtn}
                  reduceMotion={reduceMotion}>
                  <Text style={styles.stopAudioText}>Stop Audio</Text>
                </ScalePressable>
              ) : null}
              <ScalePressable
                onPress={handleAnimatedClose}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Close image viewer"
                reduceMotion={reduceMotion}>
                <Text style={styles.closeIcon}>Close  ✕</Text>
              </ScalePressable>
            </View>
          </View>

          {/* Center Photo Frame */}
          <View style={styles.viewerRow}>
            {images.length > 1 ? (
              <ScalePressable
                onPress={() => hasPrev && setCurrentIndex(i => i - 1)}
                disabled={!hasPrev}
                style={[styles.navArrow, !hasPrev && styles.navArrowDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Previous image"
                reduceMotion={reduceMotion}>
                <Text style={styles.navArrowText}>←</Text>
              </ScalePressable>
            ) : null}

            <View style={styles.imageMount}>
              {currentImage ? (
                <Animated.Image
                  source={{uri: normalizeImageUri(currentImage.localPath)}}
                  style={[
                    styles.image,
                    {
                      opacity: imageProgress,
                      transform: [{scale: imageScale}],
                    },
                  ]}
                  resizeMode="contain"
                />
              ) : (
                <Text style={styles.emptyText}>Image unavailable</Text>
              )}
            </View>

            {images.length > 1 ? (
              <ScalePressable
                onPress={() => hasNext && setCurrentIndex(i => i + 1)}
                disabled={!hasNext}
                style={[styles.navArrow, !hasNext && styles.navArrowDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Next image"
                reduceMotion={reduceMotion}>
                <Text style={styles.navArrowText}>→</Text>
              </ScalePressable>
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
                    <ScalePressable
                      key={img._id || `${img.localPath}_${idx}`}
                      onPress={() => setCurrentIndex(idx)}
                      style={[
                        styles.thumbItem,
                        selected && styles.thumbItemSelected,
                      ]}
                      reduceMotion={reduceMotion}>
                      <Image
                        source={{uri: normalizeImageUri(img.localPath)}}
                        style={styles.thumbImg}
                        resizeMode="cover"
                      />
                    </ScalePressable>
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
    width: '88%',
    height: '86%',
    backgroundColor: '#FFFFFF',
    borderColor: '#D5E0EE',
    borderWidth: 1,
    borderTopWidth: 4,
    borderTopColor: '#D97706',
    borderRadius: 10,
    padding: spacing.md + 2,
    justifyContent: 'space-between',
    elevation: 16,
    shadowColor: '#0B1F3A',
    shadowOffset: {width: 0, height: 12},
    shadowOpacity: 0.24,
    shadowRadius: 24,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E5ECF5',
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
    marginVertical: 10,
  },
  navArrow: {
    width: 44,
    height: 54,
    borderRadius: 6,
    backgroundColor: '#F8FAFC',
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
    borderColor: '#D5E0EE',
    borderRadius: 6,
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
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
    width: 74,
    height: 48,
    borderRadius: 5,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    opacity: 0.72,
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
    backgroundColor: '#F8FAFC',
    borderColor: '#D5E0EE',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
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
