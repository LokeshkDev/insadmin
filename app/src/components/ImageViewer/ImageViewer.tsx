import React, {useEffect, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  AnimaxxingPressable,
  DRAMATIC_OUT,
  SIGNATURE_EASING,
  USE_NATIVE_DRIVER,
  useReduceMotion,
} from '../../theme/motion';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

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
    localPath.startsWith('https://') ||
    localPath.startsWith('data:') ||
    localPath.startsWith('blob:')
  ) {
    return localPath;
  }
  return `file://${localPath}`;
}

/**
 * Fully transparent, frameless exhibit popup driven by animaxxing flight,
 * staggered caption rise, and hairline sweep choreography.
 */
const ImageViewer: React.FC<ImageViewerProps> = ({
  visible,
  images,
  initialIndex,
  onClose,
  originPoint,
  isAutoReading = false,
  onStopAudio,
}) => {
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const reduceMotion = useReduceMotion();

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const flightProgress = useRef(new Animated.Value(0)).current;
  const chromeProgress = useRef(new Animated.Value(0)).current;
  const ruleProgress = useRef(new Animated.Value(0)).current;
  const imageProgress = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) {
      return;
    }

    const clamped = Math.max(
      0,
      Math.min(initialIndex, Math.max(0, images.length - 1)),
    );
    setCurrentIndex(clamped);

    backdropOpacity.stopAnimation();
    flightProgress.stopAnimation();
    chromeProgress.stopAnimation();
    ruleProgress.stopAnimation();

    if (reduceMotion) {
      backdropOpacity.setValue(1);
      flightProgress.setValue(1);
      chromeProgress.setValue(1);
      ruleProgress.setValue(1);
      return;
    }

    backdropOpacity.setValue(0);
    flightProgress.setValue(0);
    chromeProgress.setValue(0);
    ruleProgress.setValue(0);

    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 280,
        easing: SIGNATURE_EASING,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(flightProgress, {
        toValue: 1,
        duration: 440,
        easing: DRAMATIC_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(chromeProgress, {
        toValue: 1,
        duration: 360,
        delay: 110,
        easing: DRAMATIC_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(ruleProgress, {
        toValue: 1,
        duration: 480,
        delay: 150,
        easing: SIGNATURE_EASING,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [
    visible,
    initialIndex,
    images.length,
    backdropOpacity,
    flightProgress,
    chromeProgress,
    ruleProgress,
    reduceMotion,
  ]);

  useEffect(() => {
    imageProgress.stopAnimation();
    if (!visible || reduceMotion) {
      imageProgress.setValue(1);
      return;
    }
    imageProgress.setValue(0);
    Animated.timing(imageProgress, {
      toValue: 1,
      duration: 320,
      easing: DRAMATIC_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [currentIndex, visible, reduceMotion, imageProgress]);

  const handleAnimatedClose = () => {
    if (reduceMotion) {
      onClose();
      return;
    }
    backdropOpacity.stopAnimation();
    flightProgress.stopAnimation();
    chromeProgress.stopAnimation();

    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(flightProgress, {
        toValue: 0,
        duration: 240,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(chromeProgress, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(() => onClose());
  };

  const handleStep = (delta: -1 | 1) => {
    const next = currentIndex + delta;
    if (next < 0 || next >= images.length) {
      return;
    }
    setSlideDir(delta);
    setCurrentIndex(next);
  };

  const currentImage = images[currentIndex];
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < images.length - 1;

  const maxOriginOffset = 84;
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
  const stageScale = flightProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.78, 1],
  });
  const stageOpacity = flightProgress.interpolate({
    inputRange: [0, 0.25, 1],
    outputRange: [0, 0.9, 1],
  });

  const chromeOpacity = chromeProgress;
  const chromeTranslateY = chromeProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });

  const slideOffsetX = imageProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [slideDir * 28, 0],
  });
  const slideScale = imageProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1],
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

        {/* Floating Top-Right Action Bar (No card background, no logo, no title/section) */}
        <Animated.View
          style={[
            styles.floatingTopBar,
            {
              opacity: chromeOpacity,
              transform: [{translateY: chromeTranslateY}],
            },
          ]}>
          {isAutoReading && onStopAudio ? (
            <AnimaxxingPressable
              onPress={onStopAudio}
              style={styles.stopAudioBtn}
              reduceMotion={reduceMotion}
              accessibilityRole="button"
              accessibilityLabel="Stop audio narration">
              <Text style={styles.stopAudioText}>STOP AUDIO</Text>
            </AnimaxxingPressable>
          ) : null}

          <AnimaxxingPressable
            onPress={handleAnimatedClose}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close image viewer"
            reduceMotion={reduceMotion}>
            <Text style={styles.closeIcon}>CLOSE  ✕</Text>
          </AnimaxxingPressable>
        </Animated.View>

        {/* Fully Transparent Floating Stage */}
        <Animated.View
          style={[
            styles.transparentStage,
            {
              opacity: stageOpacity,
              transform: [{translateX}, {translateY}, {scale: stageScale}],
            },
          ]}>
          <View style={styles.viewerRow}>
            {images.length > 1 ? (
              <AnimaxxingPressable
                onPress={() => handleStep(-1)}
                disabled={!hasPrev}
                style={[styles.navArrow, !hasPrev && styles.navArrowDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Previous image"
                reduceMotion={reduceMotion}>
                <Text style={styles.navArrowText}>←</Text>
              </AnimaxxingPressable>
            ) : null}

            <View style={styles.imageMount}>
              {currentImage ? (
                <Animated.Image
                  source={{uri: normalizeImageUri(currentImage.localPath)}}
                  style={[
                    styles.image,
                    {
                      opacity: imageProgress,
                      transform: [
                        {translateX: slideOffsetX},
                        {scale: slideScale},
                      ],
                    },
                  ]}
                  resizeMode="contain"
                />
              ) : (
                <Text style={styles.emptyText}>Image unavailable</Text>
              )}
            </View>

            {images.length > 1 ? (
              <AnimaxxingPressable
                onPress={() => handleStep(1)}
                disabled={!hasNext}
                style={[styles.navArrow, !hasNext && styles.navArrowDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Next image"
                reduceMotion={reduceMotion}>
                <Text style={styles.navArrowText}>→</Text>
              </AnimaxxingPressable>
            ) : null}
          </View>

          {/* Transparent Floating Caption + Counter Strip */}
          <Animated.View
            style={[
              styles.bottomSection,
              {
                opacity: chromeOpacity,
                transform: [{translateY: chromeTranslateY}],
              },
            ]}>
            <Animated.View
              style={[
                styles.captionRule,
                {transform: [{scaleX: ruleProgress}]},
              ]}
            />

            <View style={styles.captionRow}>
              <Text style={styles.captionText} numberOfLines={2}>
                {currentImage?.caption ||
                  'INS Rajali Naval Aviation Archival Photograph'}
              </Text>
              {images.length > 1 ? (
                <Text style={styles.counterText}>
                  {currentIndex + 1} / {images.length}
                </Text>
              ) : null}
            </View>

            {images.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbStrip}>
                {images.map((img, idx) => {
                  const selected = idx === currentIndex;
                  return (
                    <AnimaxxingPressable
                      key={img._id || `${img.localPath}_${idx}`}
                      onPress={() => {
                        setSlideDir(idx >= currentIndex ? 1 : -1);
                        setCurrentIndex(idx);
                      }}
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
                    </AnimaxxingPressable>
                  );
                })}
              </ScrollView>
            ) : null}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 11, 22, 0.80)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  floatingTopBar: {
    position: 'absolute',
    top: spacing.lg,
    right: spacing.xl,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stopAudioBtn: {
    backgroundColor: 'rgba(185, 28, 28, 0.28)',
    borderColor: 'rgba(248, 113, 113, 0.65)',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  stopAudioText: {
    color: '#FEE2E2',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.1,
  },
  closeButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderColor: 'rgba(255, 255, 255, 0.42)',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.2,
  },
  transparentStage: {
    width: '92%',
    height: '86%',
    backgroundColor: 'transparent',
    justifyContent: 'space-between',
    paddingTop: 32,
  },
  viewerRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: 'transparent',
  },
  navArrow: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowDisabled: {
    opacity: 0.25,
  },
  navArrowText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
  },
  imageMount: {
    flex: 1,
    height: '100%',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },
  emptyText: {
    color: '#CBD5E1',
    fontFamily: typography.fontSans,
    fontSize: typography.bodyMD,
  },
  bottomSection: {
    paddingTop: spacing.sm,
    gap: spacing.xs,
    backgroundColor: 'transparent',
    alignItems: 'center',
  },
  captionRule: {
    width: '68%',
    height: 1,
    backgroundColor: 'rgba(245, 158, 11, 0.72)',
    marginBottom: 4,
  },
  captionRow: {
    width: '84%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: 4,
  },
  captionText: {
    flexShrink: 1,
    color: '#F8FAFC',
    fontFamily: typography.fontSansMedium,
    fontSize: 15,
    fontWeight: typography.fontWeightSemibold,
    letterSpacing: 0.3,
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: {width: 0, height: 1},
    textShadowRadius: 4,
  },
  counterText: {
    color: '#FBBF24',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.1,
  },
  thumbStrip: {
    gap: spacing.sm,
    paddingTop: 4,
    justifyContent: 'center',
  },
  thumbItem: {
    width: 68,
    height: 44,
    borderRadius: 4,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.32)',
    opacity: 0.65,
    backgroundColor: 'transparent',
  },
  thumbItemSelected: {
    borderColor: '#F59E0B',
    borderWidth: 2,
    opacity: 1,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
});

export default ImageViewer;
