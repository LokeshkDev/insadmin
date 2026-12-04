import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  Image,
  ImageSourcePropType,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {Circle, Line, Polygon} from 'react-native-svg';
import {ImageItem} from '../../store/contentStore';
import {computeHighlightArrowGeometry} from '../../utils/arrowGeometry';
import {
  DRAMATIC_OUT,
  PingBeacon,
  SIGNATURE_EASING,
  USE_NATIVE_DRIVER,
  useReduceMotion,
} from '../../theme/motion';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';
import {
  getCachedImageAspect,
  loadImageAspect,
  normalizeImageUri,
  prefetchImageWindow,
  setCachedImageAspect,
} from '../../utils/imageCache';

export interface SectionMediaPanelProps {
  images: ImageItem[];
  index: number;
  stationLabel?: string;
  title?: string;
  fallbackSource?: ImageSourcePropType;
  isAutoReading?: boolean;
  onIndexChange?: (index: number) => void;
}

const SectionMediaPanel: React.FC<SectionMediaPanelProps> = ({
  images,
  index,
  stationLabel,
  fallbackSource,
  isAutoReading = false,
}) => {
  const reduceMotion = useReduceMotion();
  const [stage, setStage] = useState({w: 1, h: 1});
  const [aspect, setAspect] = useState<{uri: string; w: number; h: number} | null>(
    null,
  );
  const [failedUri, setFailedUri] = useState<string | null>(null);

  // 3-stage succession pop animation: image -> highlight box(es) -> pointing SVG arrow(s) & label(s)
  const stage1Opacity = useRef(new Animated.Value(1)).current;
  const stage1Scale = useRef(new Animated.Value(1)).current;
  const stage2Opacity = useRef(new Animated.Value(1)).current;
  const stage2Scale = useRef(new Animated.Value(1)).current;
  const stage3Opacity = useRef(new Animated.Value(1)).current;
  const stage3Scale = useRef(new Animated.Value(1)).current;

  const pulse = useRef(new Animated.Value(1)).current;
  const arrowThrust = useRef(new Animated.Value(0)).current;

  // Pinch-to-zoom + pan for the exhibit image (replaces the old popup viewer)
  const zoomScale = useRef(new Animated.Value(1)).current;
  const zoomX = useRef(new Animated.Value(0)).current;
  const zoomY = useRef(new Animated.Value(0)).current;
  const zoomRectRef = useRef({w: 1, h: 1});
  const zoomRef = useRef({
    scale: 1,
    x: 0,
    y: 0,
    startScale: 1,
    startX: 0,
    startY: 0,
    startDist: 0,
  });
  const [zoomPct, setZoomPct] = useState(100);
  const zoomPctRef = useRef(100);

  const safeIndex = images.length > 0 ? Math.min(index, images.length - 1) : 0;
  const current = images[safeIndex] ?? images[0] ?? null;
  const currentUri = current ? normalizeImageUri(current.localPath) : '';
  const hasDisplayableImage = Boolean(
    current && currentUri && failedUri !== currentUri,
  );
  const isStageReady = stage.w > 1 && stage.h > 1;

  const marks = useMemo(() => {
    if (!current) {
      return [];
    }
    if (current.highlightMarks && current.highlightMarks.length > 0) {
      return current.highlightMarks.filter(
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
      typeof current.highlightX === 'number' &&
      typeof current.highlightY === 'number' &&
      typeof current.highlightW === 'number' &&
      typeof current.highlightH === 'number' &&
      current.highlightW > 0 &&
      current.highlightH > 0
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

  useEffect(() => {
    if (!currentUri) {
      return;
    }
    const cached = getCachedImageAspect(currentUri);
    if (cached) {
      setAspect({uri: currentUri, w: cached.w, h: cached.h});
      return;
    }
    let mounted = true;
    loadImageAspect(currentUri).then(dims => {
      if (mounted && dims) {
        setAspect({uri: currentUri, w: dims.w, h: dims.h});
      }
    });
    return () => {
      mounted = false;
    };
  }, [currentUri]);

  useEffect(() => {
    if (images.length <= 1) {
      return;
    }
    return prefetchImageWindow(images, safeIndex, 1, 2);
  }, [images, safeIndex]);

  const renderedRect = useMemo(() => {
    if (
      !aspect ||
      aspect.uri !== currentUri ||
      stage.w <= 1 ||
      stage.h <= 1
    ) {
      return {left: 0, top: 0, w: stage.w, h: stage.h};
    }
    const scale = Math.min(stage.w / aspect.w, stage.h / aspect.h);
    const w = aspect.w * scale;
    const h = aspect.h * scale;
    return {left: (stage.w - w) / 2, top: (stage.h - h) / 2, w, h};
  }, [aspect, currentUri, stage.h, stage.w]);

  useEffect(() => {
    zoomRectRef.current = {w: renderedRect.w, h: renderedRect.h};
  }, [renderedRect.h, renderedRect.w]);

  const zoomPanResponder = useMemo(() => {
    const MAX_ZOOM = 4;
    const clampPan = (x: number, y: number, scale: number) => {
      const {w, h} = zoomRectRef.current;
      const maxX = Math.max(0, (w * (scale - 1)) / 2);
      const maxY = Math.max(0, (h * (scale - 1)) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    };
    const apply = (scale: number, x: number, y: number) => {
      zoomScale.setValue(scale);
      zoomX.setValue(x);
      zoomY.setValue(y);
      const nextPct = Math.round(scale * 100);
      if (nextPct !== zoomPctRef.current) {
        zoomPctRef.current = nextPct;
        setZoomPct(nextPct);
      }
    };
    const applyScale = (scale: number) => {
      const clamped = clampPan(zoomRef.current.x, zoomRef.current.y, scale);
      zoomRef.current.scale = scale;
      zoomRef.current.x = clamped.x;
      zoomRef.current.y = clamped.y;
      apply(scale, clamped.x, clamped.y);
    };
    const reset = () => {
      zoomRef.current = {
        ...zoomRef.current,
        scale: 1,
        x: 0,
        y: 0,
        startScale: 1,
        startX: 0,
        startY: 0,
        startDist: 0,
      };
      apply(1, 0, 0);
    };
    const touchDistance = (touches: ReadonlyArray<{pageX: number; pageY: number}>) => {
      if (touches.length < 2) {
        return 0;
      }
      return Math.max(
        1,
        Math.hypot(
          touches[0].pageX - touches[1].pageX,
          touches[0].pageY - touches[1].pageY,
        ),
      );
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: evt =>
        evt.nativeEvent.touches.length >= 2 || zoomRef.current.scale > 1.01,
      onMoveShouldSetPanResponder: (evt, gs) =>
        evt.nativeEvent.touches.length >= 2 ||
        (zoomRef.current.scale > 1.01 &&
          (Math.abs(gs.dx) > 2 || Math.abs(gs.dy) > 2)),
      onPanResponderGrant: evt => {
        const z = zoomRef.current;
        z.startScale = z.scale;
        z.startX = z.x;
        z.startY = z.y;
        z.startDist = touchDistance(evt.nativeEvent.touches);
      },
      onPanResponderMove: (evt, gs) => {
        const z = zoomRef.current;
        const touches = evt.nativeEvent.touches;
        if (touches.length >= 2) {
          const dist = touchDistance(touches);
          if (z.startDist <= 1) {
            z.startDist = dist;
            z.startScale = z.scale;
          }
          const next = Math.max(
            1,
            Math.min(MAX_ZOOM, z.startScale * (dist / z.startDist)),
          );
          applyScale(next);
          return;
        }
        if (z.scale > 1.01) {
          const clamped = clampPan(
            z.startX + gs.dx,
            z.startY + gs.dy,
            z.scale,
          );
          z.x = clamped.x;
          z.y = clamped.y;
          apply(z.scale, z.x, z.y);
        }
      },
      onPanResponderRelease: () => {
        const z = zoomRef.current;
        z.startDist = 0;
        if (z.scale < 1.05) {
          reset();
        } else {
          const clamped = clampPan(z.x, z.y, z.scale);
          z.x = clamped.x;
          z.y = clamped.y;
          apply(z.scale, z.x, z.y);
        }
      },
      onPanResponderTerminate: () => {
        zoomRef.current.startDist = 0;
      },
    });
  }, [zoomScale, zoomX, zoomY]);

  const resetZoom = () => {
    zoomRef.current = {
      ...zoomRef.current,
      scale: 1,
      x: 0,
      y: 0,
      startScale: 1,
      startX: 0,
      startY: 0,
      startDist: 0,
    };
    zoomScale.setValue(1);
    zoomX.setValue(0);
    zoomY.setValue(0);
    if (zoomPctRef.current !== 100) {
      zoomPctRef.current = 100;
      setZoomPct(100);
    }
  };

  useEffect(() => {
    setFailedUri(null);
    zoomRef.current = {
      scale: 1,
      x: 0,
      y: 0,
      startScale: 1,
      startX: 0,
      startY: 0,
      startDist: 0,
    };
    zoomScale.setValue(1);
    zoomX.setValue(0);
    zoomY.setValue(0);
    if (zoomPctRef.current !== 100) {
      zoomPctRef.current = 100;
      setZoomPct(100);
    }
  }, [currentUri, zoomScale, zoomX, zoomY]);

  const marksSignature = useMemo(
    () =>
      marks
        .map(
          m =>
            `${m.x.toFixed(3)}:${m.y.toFixed(3)}:${m.w.toFixed(3)}:${m.h.toFixed(3)}:${m.label || ''}:${typeof m.arrowAngle === 'number' ? m.arrowAngle : 'auto'}`,
        )
        .join('|'),
    [marks],
  );

  const successionKey = hasDisplayableImage && current
    ? `${current._id}_${currentUri}_${marksSignature}`
    : 'empty';

  useEffect(() => {
    stage1Opacity.stopAnimation();
    stage1Scale.stopAnimation();
    stage2Opacity.stopAnimation();
    stage2Scale.stopAnimation();
    stage3Opacity.stopAnimation();
    stage3Scale.stopAnimation();

    if (!hasDisplayableImage || reduceMotion || !isStageReady || marks.length === 0) {
      stage1Opacity.setValue(1);
      stage1Scale.setValue(1);
      stage2Opacity.setValue(1);
      stage2Scale.setValue(1);
      stage3Opacity.setValue(1);
      stage3Scale.setValue(1);
      return;
    }

    stage1Opacity.setValue(0);
    stage1Scale.setValue(0.76);
    stage2Opacity.setValue(0);
    stage2Scale.setValue(0.84);
    stage3Opacity.setValue(0);
    stage3Scale.setValue(0.78);

    const anim = Animated.parallel([
      // Stage 1: Image container pops in immediately (0ms)
      Animated.timing(stage1Opacity, {
        toValue: 1,
        duration: 190,
        easing: DRAMATIC_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.sequence([
        Animated.timing(stage1Scale, {
          toValue: 1.04,
          duration: 190,
          easing: DRAMATIC_OUT,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(stage1Scale, {
          toValue: 1,
          duration: 130,
          easing: SIGNATURE_EASING,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
      // Stage 2: Highlight bounding box(es) pop at +100ms
      Animated.sequence([
        Animated.delay(100),
        Animated.parallel([
          Animated.timing(stage2Opacity, {
            toValue: 1,
            duration: 160,
            easing: DRAMATIC_OUT,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.sequence([
            Animated.timing(stage2Scale, {
              toValue: 1.06,
              duration: 150,
              easing: DRAMATIC_OUT,
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(stage2Scale, {
              toValue: 1,
              duration: 110,
              easing: SIGNATURE_EASING,
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]),
        ]),
      ]),
      // Stage 3: Pointing SVG arrow(s) & label badge(s) pop at +190ms
      Animated.sequence([
        Animated.delay(190),
        Animated.parallel([
          Animated.timing(stage3Opacity, {
            toValue: 1,
            duration: 170,
            easing: DRAMATIC_OUT,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.sequence([
            Animated.timing(stage3Scale, {
              toValue: 1.06,
              duration: 150,
              easing: DRAMATIC_OUT,
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(stage3Scale, {
              toValue: 1,
              duration: 120,
              easing: SIGNATURE_EASING,
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]),
        ]),
      ]),
    ]);

    anim.start();
    return () => anim.stop();
  }, [
    hasDisplayableImage,
    isStageReady,
    marks.length,
    reduceMotion,
    stage1Opacity,
    stage1Scale,
    stage2Opacity,
    stage2Scale,
    stage3Opacity,
    stage3Scale,
    successionKey,
  ]);

  useEffect(() => {
    if (reduceMotion || marks.length === 0) {
      pulse.setValue(1);
      arrowThrust.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 0.5,
            duration: 560,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(pulse, {
            toValue: 1,
            duration: 560,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.sequence([
          Animated.timing(arrowThrust, {
            toValue: 1,
            duration: 560,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(arrowThrust, {
            toValue: 0,
            duration: 560,
            easing: Easing.in(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [arrowThrust, marks.length, pulse, reduceMotion]);

  const boxCombinedOpacity = useMemo(
    () => Animated.multiply(stage2Opacity, pulse),
    [pulse, stage2Opacity],
  );

  const arrowGeometries = useMemo(() => {
    if (marks.length === 0 || renderedRect.w <= 4 || renderedRect.h <= 4) {
      return [];
    }
    const rw = renderedRect.w;
    const rh = renderedRect.h;
    return marks.map((mark, idx) =>
      computeHighlightArrowGeometry(mark, idx, marks.length, rw, rh, {
        headLen: 15,
      }),
    );
  }, [marks, renderedRect.h, renderedRect.w]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.kicker}>
          {(stationLabel || 'Station').toUpperCase()} · VISUAL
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
      </View>

      <View
        style={styles.imageStage}
        onLayout={e => {
          const {width, height} = e.nativeEvent.layout;
          if (width > 0 && height > 0) {
            setStage({w: width, h: height});
          }
        }}
        {...zoomPanResponder.panHandlers}>
        {hasDisplayableImage && current ? (
          <Animated.View
            style={[
              styles.imageMount,
              isStageReady
                ? {
                    left: renderedRect.left,
                    top: renderedRect.top,
                    width: renderedRect.w,
                    height: renderedRect.h,
                  }
                : StyleSheet.absoluteFillObject,
              {
                opacity: stage1Opacity,
                transform: [
                  {translateX: zoomX},
                  {translateY: zoomY},
                  {scale: stage1Scale},
                  {scale: zoomScale},
                ],
              },
            ]}>
            <Image
              key={`${current._id}_${currentUri}`}
              source={{uri: currentUri}}
              onLoad={e => {
                if (failedUri === currentUri) {
                  setFailedUri(null);
                }
                const src = e.nativeEvent?.source;
                if (src?.width && src?.height) {
                  setCachedImageAspect(currentUri, src.width, src.height);
                  setAspect({uri: currentUri, w: src.width, h: src.height});
                }
              }}
              onError={() => {
                setFailedUri(currentUri);
              }}
              style={styles.image}
              resizeMode="contain"
              resizeMethod="resize"
            />
            {marks.map((mark, idx) => (
              <Animated.View
                key={`${current._id}_mark_box_${idx}_${mark.x}_${mark.y}`}
                pointerEvents="none"
                style={[
                  styles.highlightBox,
                  {
                    left: `${mark.x * 100}%`,
                    top: `${mark.y * 100}%`,
                    width: `${mark.w * 100}%`,
                    height: `${mark.h * 100}%`,
                    opacity: boxCombinedOpacity,
                    transform: [{scale: stage2Scale}],
                  },
                ]}
              />
            ))}

            {arrowGeometries.length > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    opacity: stage3Opacity,
                    transform: [{scale: stage3Scale}],
                  },
                ]}>
                {arrowGeometries.map(g => (
                  <React.Fragment key={`${current._id}_arrow_group_${g.idx}`}>
                    {/* Expanding beacon ring right on target spot inside box */}
                    <Animated.View
                      style={[
                        styles.targetBeaconRing,
                        {
                          left: g.cx - 14,
                          top: g.cy - 14,
                          opacity: arrowThrust.interpolate({
                            inputRange: [0, 0.7, 1],
                            outputRange: [0.25, 0.95, 0.15],
                          }),
                          transform: [
                            {
                              scale: arrowThrust.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.65, 1.55],
                              }),
                            },
                          ],
                        },
                      ]}
                    />

                    {/* Directional pointing arrow animating along its exact pointing vector */}
                    <Animated.View
                      style={[
                        StyleSheet.absoluteFill,
                        {
                          transform: [
                            {
                              translateX: arrowThrust.interpolate({
                                inputRange: [0, 1],
                                outputRange: [-g.ux * 10, g.ux * 3],
                              }),
                            },
                            {
                              translateY: arrowThrust.interpolate({
                                inputRange: [0, 1],
                                outputRange: [-g.uy * 10, g.uy * 3],
                              }),
                            },
                          ],
                        },
                      ]}>
                      <Svg
                        width={renderedRect.w}
                        height={renderedRect.h}
                        viewBox={`0 0 ${renderedRect.w} ${renderedRect.h}`}>
                        <Line
                          x1={g.tailX}
                          y1={g.tailY}
                          x2={g.tipX}
                          y2={g.tipY}
                          stroke="#0B1F3A"
                          strokeWidth={7}
                          strokeLinecap="round"
                        />
                        <Line
                          x1={g.tailX}
                          y1={g.tailY}
                          x2={g.tipX}
                          y2={g.tipY}
                          stroke="#F59E0B"
                          strokeWidth={3.6}
                          strokeLinecap="round"
                        />
                        <Polygon
                          points={`${g.tipX},${g.tipY} ${g.p1x},${g.p1y} ${g.p2x},${g.p2y}`}
                          fill="#F59E0B"
                          stroke="#0B1F3A"
                          strokeWidth={1.8}
                        />
                        <Circle
                          cx={g.cx}
                          cy={g.cy}
                          r={4.5}
                          fill="#F59E0B"
                          stroke="#0B1F3A"
                          strokeWidth={1.8}
                        />
                      </Svg>
                    </Animated.View>

                    {g.badgeText ? (
                      <View
                        style={[
                          styles.highlightBadge,
                          {
                            left: g.badgeLeft,
                            top: g.badgeTop,
                          },
                        ]}>
                        <Text style={styles.highlightBadgeText} numberOfLines={1}>
                          {g.badgeText}
                        </Text>
                      </View>
                    ) : null}
                  </React.Fragment>
                ))}
              </Animated.View>
            ) : null}
          </Animated.View>
        ) : fallbackSource ? (
          <View style={styles.fallbackWrap}>
            <Image
              source={fallbackSource}
              style={styles.fallbackImage}
              resizeMode="contain"
            />
          </View>
        ) : (
          <View style={styles.emptyWhite} />
        )}

        {hasDisplayableImage && zoomPct > 100 ? (
          <TouchableOpacity
            style={styles.zoomReset}
            onPress={resetZoom}
            accessibilityRole="button"
            accessibilityLabel="Reset image zoom">
            <Text style={styles.zoomResetText}>{zoomPct}% · RESET</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {current?.caption ? (
        <Text style={styles.caption} numberOfLines={2}>
          {current.caption.toUpperCase()}
        </Text>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  kicker: {
    color: '#B45309',
    fontFamily: typography.fontMono,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.4,
  },
  readingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 4,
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
  imageStage: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  imageMount: {
    position: 'absolute',
  },
  zoomReset: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    backgroundColor: 'rgba(11, 31, 58, 0.92)',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  zoomResetText: {
    color: '#FEF3C7',
    fontFamily: typography.fontMono,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.6,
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
  targetBeaconRing: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  highlightBadge: {
    position: 'absolute',
    maxWidth: 190,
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
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.4,
  },
  emptyWhite: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  fallbackWrap: {
    flex: 1,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackImage: {
    width: '100%',
    height: '100%',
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
});

export default SectionMediaPanel;
