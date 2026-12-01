import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, {Circle, Line, Polygon} from 'react-native-svg';
import {
  AnimaxxingPressable,
  DRAMATIC_OUT,
  SIGNATURE_EASING,
  USE_NATIVE_DRIVER,
  useReduceMotion,
} from '../../theme/motion';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

export interface ImageHighlightMark {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
}

export interface ImageViewerItem {
  _id?: string;
  localPath: string;
  caption?: string;
  autoCloseOnEnd?: boolean;
  highlightX?: number;
  highlightY?: number;
  highlightW?: number;
  highlightH?: number;
  highlightLabel?: string;
  highlightMarks?: ImageHighlightMark[];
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
  onDismissStart?: () => void;
  title?: string;
  stationLabel?: string;
  originPoint?: PopupOriginPoint | null;
  isAutoReading?: boolean;
  ttsStatus?: 'idle' | 'playing' | 'paused' | 'stopped';
  onTogglePauseAudio?: () => void;
  onStopAudio?: () => void;
  useModal?: boolean;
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

const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

/**
 * Fully transparent, frameless exhibit popup with Pinch-to-Zoom, Zoom In/Out
 * controls, admin-marked highlight box overlay, and animaxxing flight motion.
 */
const ImageViewer: React.FC<ImageViewerProps> = ({
  visible,
  images,
  initialIndex,
  onClose,
  onDismissStart,
  originPoint,
  isAutoReading = false,
  ttsStatus = 'idle',
  onTogglePauseAudio,
  onStopAudio,
  useModal = true,
}) => {
  const {width: windowWidth, height: windowHeight} = useWindowDimensions();
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [zoomPct, setZoomPct] = useState(100);
  const [isClosing, setIsClosing] = useState(false);
  const [mountSize, setMountSize] = useState({w: 600, h: 400});
  const [imgAspect, setImgAspect] = useState<{w: number; h: number} | null>(null);
  const reduceMotion = useReduceMotion();

  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const flightProgress = useRef(new Animated.Value(0)).current;
  const chromeProgress = useRef(new Animated.Value(0)).current;
  const ruleProgress = useRef(new Animated.Value(0)).current;
  const imageProgress = useRef(new Animated.Value(1)).current;
  const hlPulse = useRef(new Animated.Value(1)).current;
  const arrowBob = useRef(new Animated.Value(0)).current;
  const wasVisibleRef = useRef(false);
  const prevImgKeyRef = useRef('');
  const closingRef = useRef(false);
  const closeFailsafeRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Zoom + Pan interactive state
  const zoomScale = useRef(new Animated.Value(1)).current;
  const panX = useRef(new Animated.Value(0)).current;
  const panY = useRef(new Animated.Value(0)).current;
  const currentZoomRef = useRef(1);
  const currentPanRef = useRef({x: 0, y: 0});
  const gestureRef = useRef<{
    pinchStartDist: number;
    pinchStartZoom: number;
    panStartX: number;
    panStartY: number;
    lastTapAt: number;
  }>({
    pinchStartDist: 0,
    pinchStartZoom: 1,
    panStartX: 0,
    panStartY: 0,
    lastTapAt: 0,
  });

  const clampPan = useCallback(
    (nx: number, ny: number, scale: number) => {
      const maxX = Math.max(0, (mountSize.w * (scale - 1)) / 2);
      const maxY = Math.max(0, (mountSize.h * (scale - 1)) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nx)),
        y: Math.max(-maxY, Math.min(maxY, ny)),
      };
    },
    [mountSize.h, mountSize.w],
  );

  const applyZoomImmediate = useCallback(
    (targetZoom: number, targetX?: number, targetY?: number, animated = false) => {
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetZoom));
      const nextPan =
        nextZoom <= 1.02
          ? {x: 0, y: 0}
          : clampPan(
              targetX ?? currentPanRef.current.x,
              targetY ?? currentPanRef.current.y,
              nextZoom,
            );
      currentZoomRef.current = nextZoom;
      currentPanRef.current = nextPan;
      setZoomPct(Math.round(nextZoom * 100));

      if (!animated || reduceMotion) {
        zoomScale.setValue(nextZoom);
        panX.setValue(nextPan.x);
        panY.setValue(nextPan.y);
      } else {
        Animated.parallel([
          Animated.timing(zoomScale, {
            toValue: nextZoom,
            duration: 220,
            easing: SIGNATURE_EASING,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(panX, {
            toValue: nextPan.x,
            duration: 220,
            easing: SIGNATURE_EASING,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(panY, {
            toValue: nextPan.y,
            duration: 220,
            easing: SIGNATURE_EASING,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]).start();
      }
    },
    [clampPan, panX, panY, reduceMotion, zoomScale],
  );

  const resetZoom = useCallback(
    (animated = false) => {
      applyZoomImmediate(1, 0, 0, animated);
    },
    [applyZoomImmediate],
  );

  useEffect(() => {
    if (!visible) {
      wasVisibleRef.current = false;
      closingRef.current = false;
      setIsClosing(false);
      if (closeFailsafeRef.current) {
        clearTimeout(closeFailsafeRef.current);
        closeFailsafeRef.current = null;
      }
      return;
    }

    const clamped = Math.max(
      0,
      Math.min(initialIndex, Math.max(0, images.length - 1)),
    );
    setCurrentIndex(clamped);

    // If popup is ALREADY visible and images updated (e.g. switching from one highlighted phrase to next),
    // keep the outer backdrop & stage steady so there is zero collapse or blink!
    if (wasVisibleRef.current) {
      closingRef.current = false;
      setIsClosing(false);
      return;
    }
    wasVisibleRef.current = true;
    closingRef.current = false;
    setIsClosing(false);
    resetZoom(false);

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
        duration: 240,
        easing: SIGNATURE_EASING,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(flightProgress, {
        toValue: 1,
        duration: 360,
        easing: DRAMATIC_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(chromeProgress, {
        toValue: 1,
        duration: 300,
        delay: 70,
        easing: DRAMATIC_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(ruleProgress, {
        toValue: 1,
        duration: 380,
        delay: 100,
        easing: SIGNATURE_EASING,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [
    visible,
    initialIndex,
    images,
    backdropOpacity,
    flightProgress,
    chromeProgress,
    ruleProgress,
    reduceMotion,
    resetZoom,
  ]);

  const currentImage = images[currentIndex] || images[0];
  const activeImageKey = currentImage
    ? `${currentImage._id || ''}_${currentImage.localPath}`
    : '';

  useEffect(() => {
    if (!visible) {
      prevImgKeyRef.current = '';
      return;
    }
    if (prevImgKeyRef.current === activeImageKey) {
      return;
    }
    const isSwitchingInPlace = prevImgKeyRef.current !== '';
    prevImgKeyRef.current = activeImageKey;
    resetZoom(false);

    if (reduceMotion || !isSwitchingInPlace) {
      imageProgress.setValue(1);
      return;
    }

    // Smooth cross-glide transition when switching between consecutive highlighted text images
    imageProgress.stopAnimation();
    imageProgress.setValue(0.18);
    Animated.timing(imageProgress, {
      toValue: 1,
      duration: 260,
      easing: DRAMATIC_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [activeImageKey, visible, reduceMotion, imageProgress, resetZoom]);

  const activeMarks: ImageHighlightMark[] = useMemo(() => {
    if (
      Array.isArray(currentImage?.highlightMarks) &&
      currentImage.highlightMarks.length > 0
    ) {
      return currentImage.highlightMarks.filter(
        m =>
          typeof m?.x === 'number' &&
          typeof m?.y === 'number' &&
          typeof m?.w === 'number' &&
          typeof m?.h === 'number' &&
          m.w > 0 &&
          m.h > 0,
      );
    }
    if (
      typeof currentImage?.highlightX === 'number' &&
      typeof currentImage?.highlightY === 'number' &&
      typeof currentImage?.highlightW === 'number' &&
      typeof currentImage?.highlightH === 'number' &&
      currentImage.highlightW > 0 &&
      currentImage.highlightH > 0
    ) {
      return [
        {
          x: currentImage.highlightX,
          y: currentImage.highlightY,
          w: currentImage.highlightW,
          h: currentImage.highlightH,
          label: currentImage.highlightLabel,
        },
      ];
    }
    return [];
  }, [currentImage]);

  const hasHighlight = activeMarks.length > 0;

  useEffect(() => {
    if (!visible || !hasHighlight || reduceMotion) {
      hlPulse.setValue(1);
      arrowBob.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(hlPulse, {
            toValue: 0.45,
            duration: 720,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(hlPulse, {
            toValue: 1,
            duration: 720,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.sequence([
          Animated.timing(arrowBob, {
            toValue: 1,
            duration: 720,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(arrowBob, {
            toValue: 0,
            duration: 720,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [arrowBob, hlPulse, hasHighlight, reduceMotion, visible]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: evt => {
          const touches = evt.nativeEvent.touches;
          return touches.length >= 2 || currentZoomRef.current > 1.02;
        },
        onMoveShouldSetPanResponder: (evt, gs) => {
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            return true;
          }
          return (
            currentZoomRef.current > 1.02 &&
            (Math.abs(gs.dx) > 3 || Math.abs(gs.dy) > 3)
          );
        },
        onPanResponderGrant: evt => {
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            gestureRef.current.pinchStartDist = Math.max(1, Math.hypot(dx, dy));
            gestureRef.current.pinchStartZoom = currentZoomRef.current;
          } else {
            gestureRef.current.panStartX = currentPanRef.current.x;
            gestureRef.current.panStartY = currentPanRef.current.y;
          }
        },
        onPanResponderMove: (evt, gs) => {
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            const dist = Math.max(1, Math.hypot(dx, dy));
            if (gestureRef.current.pinchStartDist <= 1) {
              gestureRef.current.pinchStartDist = dist;
              gestureRef.current.pinchStartZoom = currentZoomRef.current;
              return;
            }
            const nextScale =
              gestureRef.current.pinchStartZoom *
              (dist / gestureRef.current.pinchStartDist);
            applyZoomImmediate(nextScale);
          } else if (currentZoomRef.current > 1.02) {
            applyZoomImmediate(
              currentZoomRef.current,
              gestureRef.current.panStartX + gs.dx,
              gestureRef.current.panStartY + gs.dy,
            );
          }
        },
        onPanResponderRelease: () => {
          gestureRef.current.pinchStartDist = 0;
        },
      }),
    [applyZoomImmediate],
  );

  const handleImageDoubleTap = () => {
    const now = Date.now();
    if (now - gestureRef.current.lastTapAt < 320) {
      gestureRef.current.lastTapAt = 0;
      if (currentZoomRef.current > 1.2) {
        resetZoom(true);
      } else {
        applyZoomImmediate(2, 0, 0, true);
      }
    } else {
      gestureRef.current.lastTapAt = now;
    }
  };

  const handleAnimatedClose = useCallback(() => {
    if (closingRef.current) {
      return;
    }
    closingRef.current = true;
    setIsClosing(true);
    onDismissStart?.();

    const finishClose = () => {
      if (closeFailsafeRef.current) {
        clearTimeout(closeFailsafeRef.current);
        closeFailsafeRef.current = null;
      }
      onClose();
    };

    if (reduceMotion) {
      finishClose();
      return;
    }
    backdropOpacity.stopAnimation();
    flightProgress.stopAnimation();
    chromeProgress.stopAnimation();

    closeFailsafeRef.current = setTimeout(finishClose, 150);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 110,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(flightProgress, {
        toValue: 0,
        duration: 115,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(chromeProgress, {
        toValue: 0,
        duration: 95,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(() => finishClose());
  }, [backdropOpacity, chromeProgress, flightProgress, onClose, onDismissStart, reduceMotion]);

  const handleStep = (delta: -1 | 1) => {
    const next = currentIndex + delta;
    if (next < 0 || next >= images.length) {
      return;
    }
    setSlideDir(delta);
    setCurrentIndex(next);
  };

  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < images.length - 1;

  // Compute exact rendered rect for contain-fit image so highlight box stays dead-on
  const renderedRect = useMemo(() => {
    if (!imgAspect || imgAspect.w <= 0 || imgAspect.h <= 0) {
      return {w: mountSize.w, h: mountSize.h};
    }
    const ratio = Math.min(mountSize.w / imgAspect.w, mountSize.h / imgAspect.h);
    return {
      w: Math.max(1, imgAspect.w * ratio),
      h: Math.max(1, imgAspect.h * ratio),
    };
  }, [imgAspect, mountSize.h, mountSize.w]);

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

  const webWheelProp =
    Platform.OS === 'web'
      ? {
          onWheel: (e: {nativeEvent?: {deltaY?: number}; deltaY?: number}) => {
            const dy = e?.nativeEvent?.deltaY ?? e?.deltaY ?? 0;
            if (dy !== 0) {
              applyZoomImmediate(
                currentZoomRef.current + (dy < 0 ? 0.2 : -0.2),
                undefined,
                undefined,
                false,
              );
            }
          },
        }
      : {};

  if (!useModal && !visible) {
    return null;
  }

  const viewerContent = (
    <Animated.View
      pointerEvents={isClosing ? 'none' : 'auto'}
      style={[
        useModal ? styles.overlay : styles.inlineOverlay,
        {opacity: backdropOpacity},
      ]}>
      {/* Full-bleed backdrop dismisses immediately on any touch outside the image */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={handleAnimatedClose}
        accessibilityRole="button"
        accessibilityLabel="Close exhibit popup"
      />

      {/* Fully Transparent Floating Stage (box-none so taps outside image fall through to backdrop!) */}
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.transparentStage,
          {
            opacity: stageOpacity,
            transform: [{translateX}, {translateY}, {scale: stageScale}],
          },
        ]}>
        <View pointerEvents="box-none" style={styles.viewerRow}>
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

          <View
            pointerEvents="box-none"
            onLayout={e => {
              const {width, height} = e.nativeEvent.layout;
              if (width > 0 && height > 0) {
                setMountSize({w: width, h: height});
              }
            }}
            style={styles.imageMount}>
            {currentImage ? (
              <Animated.View
                {...panResponder.panHandlers}
                {...(webWheelProp as object)}
                style={[
                  {
                    width: renderedRect.w,
                    height: renderedRect.h,
                    opacity: imageProgress,
                    transform: [
                      {translateX: slideOffsetX},
                      {translateX: panX},
                      {translateY: panY},
                      {scale: slideScale},
                      {scale: zoomScale},
                    ],
                  },
                ]}>
                <Pressable
                  onPress={handleImageDoubleTap}
                  style={{width: '100%', height: '100%'}}>
                  <Image
                    source={{uri: normalizeImageUri(currentImage.localPath)}}
                    onLoad={e => {
                      const src = e.nativeEvent?.source;
                      if (src?.width && src?.height) {
                        setImgAspect({w: src.width, h: src.height});
                      }
                    }}
                    style={styles.image}
                    resizeMode="contain"
                  />
                  {hasHighlight ? (
                    <>
                      {activeMarks.map((mark, idx) => (
                        <Animated.View
                          key={`hlbox_${idx}_${mark.x}_${mark.y}`}
                          pointerEvents="none"
                          style={[
                            styles.highlightBox,
                            {
                              left: `${mark.x * 100}%`,
                              top: `${mark.y * 100}%`,
                              width: `${mark.w * 100}%`,
                              height: `${mark.h * 100}%`,
                              opacity: hlPulse,
                            },
                          ]}
                        />
                      ))}
                      {(() => {
                        const rw = Math.max(1, renderedRect.w);
                        const rh = Math.max(1, renderedRect.h);
                        const geometries = activeMarks.map((mark, idx) => {
                          const cx = (mark.x + mark.w / 2) * rw;
                          const cy = (mark.y + mark.h / 2) * rh;
                          const fromBelow = mark.y < 0.24;
                          const tipY = fromBelow
                            ? Math.min(rh - 8, (mark.y + mark.h) * rh + 3)
                            : Math.max(8, mark.y * rh - 3);
                          const tailY = fromBelow
                            ? Math.min(rh - 10, tipY + 46)
                            : Math.max(10, tipY - 46);
                          const tailX =
                            cx < rw / 2
                              ? Math.min(rw - 16, cx + 22)
                              : Math.max(16, cx - 22);
                          const angle = Math.atan2(tipY - tailY, cx - tailX);
                          const headLen = 14;
                          const p1x = cx - headLen * Math.cos(angle - Math.PI / 6);
                          const p1y = tipY - headLen * Math.sin(angle - Math.PI / 6);
                          const p2x = cx - headLen * Math.cos(angle + Math.PI / 6);
                          const p2y = tipY - headLen * Math.sin(angle + Math.PI / 6);
                          const badgeText = mark.label
                            ? activeMarks.length > 1
                              ? `${idx + 1}. ${mark.label}`
                              : mark.label
                            : activeMarks.length > 1
                              ? `#${idx + 1}`
                              : '';
                          return {
                            idx,
                            cx,
                            cy,
                            fromBelow,
                            tipY,
                            tailY,
                            tailX,
                            p1x,
                            p1y,
                            p2x,
                            p2y,
                            badgeText,
                          };
                        });

                        return (
                          <Animated.View
                            pointerEvents="none"
                            style={[
                              StyleSheet.absoluteFill,
                              {
                                transform: [
                                  {
                                    translateY: arrowBob.interpolate({
                                      inputRange: [0, 1],
                                      outputRange: [-3, 3],
                                    }),
                                  },
                                ],
                              },
                            ]}>
                            <Svg width={rw} height={rh}>
                              {geometries.map(g => (
                                <React.Fragment key={`svg_arrow_${g.idx}`}>
                                  <Line
                                    x1={g.tailX}
                                    y1={g.tailY}
                                    x2={g.cx}
                                    y2={g.tipY}
                                    stroke="#0B1F3A"
                                    strokeWidth={7}
                                    strokeLinecap="round"
                                  />
                                  <Line
                                    x1={g.tailX}
                                    y1={g.tailY}
                                    x2={g.cx}
                                    y2={g.tipY}
                                    stroke="#F59E0B"
                                    strokeWidth={3.5}
                                    strokeLinecap="round"
                                  />
                                  <Polygon
                                    points={`${g.cx},${g.tipY} ${g.p1x},${g.p1y} ${g.p2x},${g.p2y}`}
                                    fill="#F59E0B"
                                    stroke="#0B1F3A"
                                    strokeWidth={2}
                                  />
                                  <Circle
                                    cx={g.cx}
                                    cy={g.cy}
                                    r={5}
                                    fill="#F59E0B"
                                    stroke="#0B1F3A"
                                    strokeWidth={2}
                                  />
                                </React.Fragment>
                              ))}
                            </Svg>
                            {geometries.map(g =>
                              g.badgeText ? (
                                <View
                                  key={`badge_${g.idx}`}
                                  style={[
                                    styles.highlightBadge,
                                    {
                                      left: Math.max(
                                        8,
                                        Math.min(rw - 180, g.tailX - 60),
                                      ),
                                      top: g.fromBelow
                                        ? Math.min(rh - 28, g.tailY + 6)
                                        : Math.max(4, g.tailY - 28),
                                    },
                                  ]}>
                                  <Text style={styles.highlightBadgeText}>
                                    {g.badgeText}
                                  </Text>
                                </View>
                              ) : null,
                            )}
                          </Animated.View>
                        );
                      })()}
                    </>
                  ) : null}
                </Pressable>
              </Animated.View>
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
          pointerEvents="box-none"
          style={[
            styles.bottomSection,
            {
              opacity: chromeOpacity,
              transform: [{translateY: chromeTranslateY}],
            },
          ]}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.captionRule,
              {transform: [{scaleX: ruleProgress}]},
            ]}
          />

          <View pointerEvents="none" style={styles.captionRow}>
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

      {/* Floating Top Bar rendered AFTER stage as direct native View with high elevation so Pause / Stop / Close ALWAYS respond on Android */}
      <View pointerEvents="box-none" style={styles.floatingTopBar}>
        <View style={styles.zoomPill}>
          <TouchableOpacity
            onPress={() =>
              applyZoomImmediate(
                currentZoomRef.current - 0.35,
                undefined,
                undefined,
                true,
              )
            }
            disabled={zoomPct <= 100}
            activeOpacity={0.72}
            hitSlop={{top: 10, bottom: 10, left: 6, right: 6}}
            style={[styles.zoomBtn, zoomPct <= 100 && styles.ctrlDisabled]}
            accessibilityRole="button"
            accessibilityLabel="Zoom out image">
            <Text style={styles.zoomBtnText}>−</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => resetZoom(true)}
            activeOpacity={0.72}
            hitSlop={{top: 10, bottom: 10, left: 4, right: 4}}
            style={styles.zoomPctBtn}
            accessibilityRole="button"
            accessibilityLabel="Reset image zoom">
            <Text style={styles.zoomPctText}>{zoomPct}%</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              applyZoomImmediate(
                currentZoomRef.current + 0.35,
                undefined,
                undefined,
                true,
              )
            }
            disabled={zoomPct >= 350}
            activeOpacity={0.72}
            hitSlop={{top: 10, bottom: 10, left: 6, right: 6}}
            style={[styles.zoomBtn, zoomPct >= 350 && styles.ctrlDisabled]}
            accessibilityRole="button"
            accessibilityLabel="Zoom in image">
            <Text style={styles.zoomBtnText}>+</Text>
          </TouchableOpacity>
        </View>

        {onTogglePauseAudio && (ttsStatus === 'playing' || ttsStatus === 'paused') ? (
          <TouchableOpacity
            onPress={onTogglePauseAudio}
            activeOpacity={0.75}
            hitSlop={{top: 10, bottom: 10, left: 6, right: 6}}
            style={styles.pauseAudioBtn}
            accessibilityRole="button"
            accessibilityLabel={
              ttsStatus === 'paused' ? 'Resume audio' : 'Pause audio'
            }>
            <Text style={styles.pauseAudioText}>
              {ttsStatus === 'paused' ? '▶ RESUME' : '⏸ PAUSE'}
            </Text>
          </TouchableOpacity>
        ) : null}

        {isAutoReading && onStopAudio ? (
          <TouchableOpacity
            onPress={onStopAudio}
            activeOpacity={0.75}
            hitSlop={{top: 10, bottom: 10, left: 6, right: 6}}
            style={styles.stopAudioBtn}
            accessibilityRole="button"
            accessibilityLabel="Stop audio narration">
            <Text style={styles.stopAudioText}>■ STOP</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          onPress={handleAnimatedClose}
          activeOpacity={0.75}
          hitSlop={{top: 12, bottom: 12, left: 8, right: 8}}
          style={styles.closeButton}
          accessibilityRole="button"
          accessibilityLabel="Close image viewer">
          <Text style={styles.closeIcon}>CLOSE  ✕</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );

  if (!useModal) {
    return viewerContent;
  }

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      supportedOrientations={['landscape']}
      statusBarTranslucent={true}
      onRequestClose={handleAnimatedClose}>
      {viewerContent}
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 11, 22, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  inlineOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 80,
    elevation: 80,
    backgroundColor: 'rgba(5, 11, 22, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  floatingTopBar: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.lg,
    zIndex: 120,
    elevation: 120,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  ctrlDisabled: {
    opacity: 0.4,
  },
  pauseAudioBtn: {
    backgroundColor: 'rgba(217, 119, 6, 0.28)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pauseAudioText: {
    color: '#FEF3C7',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.0,
  },
  zoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderColor: 'rgba(255, 255, 255, 0.36)',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 4,
  },
  zoomBtn: {
    width: 28,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomBtnText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
  },
  zoomPctBtn: {
    paddingHorizontal: 8,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomPctText: {
    color: '#FBBF24',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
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
    paddingTop: 34,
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
  pinchSurface: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },
  highlightBox: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderRadius: 6,
  },
  highlightBadge: {
    position: 'absolute',
    backgroundColor: 'rgba(11, 31, 58, 0.94)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  highlightBadgeText: {
    color: '#FBBF24',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: typography.fontWeightBold,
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
