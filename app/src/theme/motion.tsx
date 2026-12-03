import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';

/**
 * Motion tokens and choreography helpers derived from `.agents/skills/animaxxing`.
 * Cross-platform implementation for React Native Android and react-native-web.
 */
export const MOTION_TOKENS = {
  duration: {
    micro: 160,
    component: 320,
    page: 460,
    sweep: 520,
    shake: 400,
    ping: 1800,
  },
  distance: {
    micro: 6,
    component: 16,
    page: 26,
    shake: 10,
  },
  scale: {
    press: 0.96,
    enter: 0.92,
  },
} as const;

export const SIGNATURE_EASING = Easing.bezier(0.2, 0, 0.1, 1);
export const DRAMATIC_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const ENTER_EASING = Easing.out(Easing.cubic);
export const EXIT_EASING = Easing.in(Easing.cubic);
export const USE_NATIVE_DRIVER = Platform.OS !== 'web';

/** Subscribes to OS reduced-motion preference. */
export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (mounted) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => undefined);

    const subscription = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      enabled => {
        if (mounted) {
          setReduceMotion(enabled);
        }
      },
    );

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  return reduceMotion;
}

export interface RiseInOptions {
  delay?: number;
  duration?: number;
  distance?: number;
  fromX?: number;
  reduceMotion?: boolean;
  triggerKey?: string | number | null;
}

/**
 * Animaxxing `riseIn` entrance hook (opacity 0->1 paired with translateY/X->0).
 */
export function useRiseIn({
  delay = 0,
  duration = MOTION_TOKENS.duration.component,
  distance = MOTION_TOKENS.distance.component,
  fromX = 0,
  reduceMotion = false,
  triggerKey = 'mount',
}: RiseInOptions = {}) {
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    progress.stopAnimation();
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }

    progress.setValue(0);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration,
      delay,
      easing: DRAMATIC_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();

    return () => {
      anim.stop();
    };
  }, [delay, duration, progress, reduceMotion, triggerKey]);

  const transform: Animated.WithAnimatedValue<ViewStyle>['transform'] = [
    {
      translateY: progress.interpolate({
        inputRange: [0, 1],
        outputRange: [distance, 0],
      }),
    },
  ];
  if (fromX !== 0) {
    transform.push({
      translateX: progress.interpolate({
        inputRange: [0, 1],
        outputRange: [fromX, 0],
      }),
    });
  }

  return {
    opacity: progress,
    transform,
  };
}

export interface ScaleInOptions {
  delay?: number;
  duration?: number;
  fromScale?: number;
  reduceMotion?: boolean;
  triggerKey?: string | number | null;
}

/**
 * Animaxxing `scaleIn` entrance hook for emblems, crests, and focal media.
 */
export function useScaleIn({
  delay = 0,
  duration = MOTION_TOKENS.duration.page,
  fromScale = 0.84,
  reduceMotion = false,
  triggerKey = 'mount',
}: ScaleInOptions = {}) {
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    progress.stopAnimation();
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }

    progress.setValue(0);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration,
      delay,
      easing: DRAMATIC_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();

    return () => {
      anim.stop();
    };
  }, [delay, duration, progress, reduceMotion, triggerKey]);

  return {
    opacity: progress,
    transform: [
      {
        scale: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [fromScale, 1],
        }),
      },
    ],
  };
}

/**
 * Animaxxing hairline rule draw (`scaleX: 0 -> 1`).
 */
export function useSweepRule({
  delay = 180,
  duration = MOTION_TOKENS.duration.sweep,
  reduceMotion = false,
  triggerKey = 'mount',
}: {
  delay?: number;
  duration?: number;
  reduceMotion?: boolean;
  triggerKey?: string | number | null;
} = {}) {
  const scaleX = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    scaleX.stopAnimation();
    if (reduceMotion) {
      scaleX.setValue(1);
      return;
    }
    scaleX.setValue(0);
    const anim = Animated.timing(scaleX, {
      toValue: 1,
      duration,
      delay,
      easing: SIGNATURE_EASING,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();
    return () => anim.stop();
  }, [delay, duration, reduceMotion, scaleX, triggerKey]);

  return {
    opacity: scaleX.interpolate({
      inputRange: [0, 0.15, 1],
      outputRange: [0, 1, 1],
    }),
    transform: [{scaleX}],
  };
}

/**
 * Animaxxing damped error `shake` accent (~400ms horizontal swings).
 */
export function useShake(reduceMotion = false) {
  const translateX = useRef(new Animated.Value(0)).current;

  const triggerShake = useCallback(() => {
    translateX.stopAnimation();
    if (reduceMotion) {
      translateX.setValue(0);
      return;
    }

    const d = MOTION_TOKENS.distance.shake;
    Animated.sequence([
      Animated.timing(translateX, {
        toValue: d,
        duration: 65,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateX, {
        toValue: -d * 0.8,
        duration: 65,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateX, {
        toValue: d * 0.55,
        duration: 65,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateX, {
        toValue: -d * 0.35,
        duration: 65,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateX, {
        toValue: d * 0.15,
        duration: 65,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateX, {
        toValue: 0,
        duration: 75,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [reduceMotion, translateX]);

  return {translateX, triggerShake};
}

export interface StaggerRevealProps {
  children: React.ReactNode;
  index: number;
  baseDelay?: number;
  stepMs?: number;
  duration?: number;
  distance?: number;
  scaleFrom?: number;
  startOpacity?: number;
  reduceMotion?: boolean;
  triggerKey?: string | number | null;
  style?: StyleProp<ViewStyle>;
}

/**
 * Staggered entrance wrapper for cards, timeline rows, and exhibit grid plates.
 */
export const StaggerReveal: React.FC<StaggerRevealProps> = ({
  children,
  index,
  baseDelay = 80,
  stepMs = 70,
  duration = 420,
  distance = 24,
  scaleFrom = 0.94,
  startOpacity = 0,
  reduceMotion = false,
  triggerKey = 'mount',
  style,
}) => {
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    progress.stopAnimation();
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }

    progress.setValue(0);
    const delay = baseDelay + Math.min(index, 8) * stepMs;
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration,
      delay,
      easing: DRAMATIC_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();

    return () => anim.stop();
  }, [baseDelay, duration, index, progress, reduceMotion, stepMs, triggerKey]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity:
            startOpacity >= 1
              ? 1
              : progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [startOpacity, 1],
                }),
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [distance, 0],
              }),
            },
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [scaleFrom, 1],
              }),
            },
          ],
        },
      ]}>
      {children}
    </Animated.View>
  );
};

export interface SplitHeadlineProps {
  text: string;
  textStyle?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  delay?: number;
  stepMs?: number;
  duration?: number;
  reduceMotion?: boolean;
  triggerKey?: string | number | null;
}

/**
 * Animaxxing masked word split entrance preserving kerning and layout stability.
 */
export const SplitHeadline: React.FC<SplitHeadlineProps> = ({
  text,
  textStyle,
  containerStyle,
  delay = 100,
  stepMs = 75,
  duration = 440,
  reduceMotion = false,
  triggerKey = 'mount',
}) => {
  const words = useMemo(() => text.trim().split(/\s+/).filter(Boolean), [text]);
  const anims = useRef<Animated.Value[]>([]);

  if (anims.current.length !== words.length) {
    anims.current = words.map(
      (_, i) => anims.current[i] || new Animated.Value(reduceMotion ? 1 : 0),
    );
  }

  useEffect(() => {
    const activeAnims = anims.current.slice(0, words.length);
    activeAnims.forEach(v => v.stopAnimation());

    if (reduceMotion) {
      activeAnims.forEach(v => v.setValue(1));
      return;
    }

    activeAnims.forEach(v => v.setValue(0));
    const animations = activeAnims.map((v, idx) =>
      Animated.timing(v, {
        toValue: 1,
        duration,
        delay: delay + idx * stepMs,
        easing: DRAMATIC_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    );
    Animated.parallel(animations).start();

    return () => {
      animations.forEach(a => a.stop());
    };
  }, [delay, duration, reduceMotion, stepMs, text, triggerKey, words.length]);

  return (
    <View style={[splitStyles.row, containerStyle]}>
      {words.map((word, idx) => {
        const val = anims.current[idx] || new Animated.Value(1);
        return (
          <View key={`${word}_${idx}`} style={splitStyles.wordMask}>
            <Animated.Text
              style={[
                textStyle,
                {
                  opacity: val,
                  transform: [
                    {
                      translateY: val.interpolate({
                        inputRange: [0, 1],
                        outputRange: [24, 0],
                      }),
                    },
                  ],
                },
              ]}>
              {word}
              {idx < words.length - 1 ? ' ' : ''}
            </Animated.Text>
          </View>
        );
      })}
    </View>
  );
};

const splitStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'baseline',
  },
  wordMask: {
    overflow: 'hidden',
  },
});

export interface AnimaxxingPressableProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  disabled?: boolean;
  reduceMotion?: boolean;
  pressedScale?: number;
  accessibilityRole?: 'button' | 'imagebutton';
  accessibilityLabel?: string;
}

/**
 * Squash-and-release press feedback wrapper following the animaxxing press-feedback contract.
 */
export const AnimaxxingPressable: React.FC<AnimaxxingPressableProps> = ({
  children,
  style,
  onPress,
  onLongPress,
  delayLongPress,
  disabled = false,
  reduceMotion = false,
  pressedScale = MOTION_TOKENS.scale.press,
  accessibilityRole = 'button',
  accessibilityLabel,
}) => {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = useCallback(
    (target: number) => {
      if (reduceMotion) {
        scale.setValue(1);
        return;
      }
      scale.stopAnimation();
      Animated.timing(scale, {
        toValue: target,
        duration: MOTION_TOKENS.duration.micro,
        easing: SIGNATURE_EASING,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    },
    [reduceMotion, scale],
  );

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      onPressIn={() => {
        if (!disabled) {
          animateTo(pressedScale);
        }
      }}
      onPressOut={() => {
        animateTo(1);
      }}
      style={disabled ? {opacity: 0.45} : undefined}>
      <Animated.View style={[style, {transform: [{scale}]}]}>
        {children}
      </Animated.View>
    </Pressable>
  );
};

export interface PingBeaconProps {
  color?: string;
  size?: number;
  reduceMotion?: boolean;
  active?: boolean;
}

/**
 * Dual-ring ambient radar ping beacon behind a live status indicator dot.
 */
export const PingBeacon: React.FC<PingBeaconProps> = ({
  color = '#F97316',
  size = 10,
  reduceMotion = false,
  active = true,
}) => {
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active || reduceMotion) {
      ring1.stopAnimation();
      ring2.stopAnimation();
      ring1.setValue(0);
      ring2.setValue(0);
      return;
    }

    const createLoop = (val: Animated.Value, initialDelay: number) =>
      Animated.loop(
        Animated.sequence([
          ...(initialDelay > 0 ? [Animated.delay(initialDelay)] : []),
          Animated.timing(val, {
            toValue: 1,
            duration: MOTION_TOKENS.duration.ping,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 0,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      );

    const loop1 = createLoop(ring1, 0);
    const loop2 = createLoop(ring2, MOTION_TOKENS.duration.ping * 0.45);
    loop1.start();
    loop2.start();

    return () => {
      loop1.stop();
      loop2.stop();
    };
  }, [active, reduceMotion, ring1, ring2]);

  const buildRingStyle = (val: Animated.Value) => ({
    width: size,
    height: size,
    borderRadius: size / 2,
    borderColor: color,
    borderWidth: 1.5,
    opacity:
      active && !reduceMotion
        ? val.interpolate({
            inputRange: [0, 0.15, 1],
            outputRange: [0, 0.65, 0],
          })
        : 0,
    transform: [
      {
        scale: val.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 2.35],
        }),
      },
    ],
  });

  return (
    <View
      pointerEvents="none"
      style={[beaconStyles.wrap, {width: size, height: size}]}>
      <Animated.View style={[beaconStyles.ring, buildRingStyle(ring1)]} />
      <Animated.View style={[beaconStyles.ring, buildRingStyle(ring2)]} />
      <View
        style={[
          beaconStyles.dot,
          {width: size, height: size, borderRadius: size / 2, backgroundColor: color},
        ]}
      />
    </View>
  );
};

export interface BlinkingDotProps {
  color?: string;
  size?: number;
  reduceMotion?: boolean;
  active?: boolean;
}

/**
 * Compact blinking indicator dot for active screen-reader highlighted rows.
 */
export const BlinkingDot: React.FC<BlinkingDotProps> = ({
  color = '#1D5FD1',
  size = 8,
  reduceMotion = false,
  active = true,
}) => {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!active || reduceMotion) {
      pulse.stopAnimation();
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.22,
          duration: 480,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 480,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [active, pulse, reduceMotion]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        opacity: pulse,
        transform: [
          {
            scale: pulse.interpolate({
              inputRange: [0.22, 1],
              outputRange: [0.78, 1.12],
            }),
          },
        ],
      }}
    />
  );
};

const beaconStyles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ring: {
    position: 'absolute',
  },
  dot: {
    zIndex: 1,
  },
});

export interface SlowBumpCardProps {
  children: React.ReactNode;
  active?: boolean;
  delayMs?: number;
  reduceMotion?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Gentle slow breathing/bumping scale loop (~2.4s cycle) to highlight
 * active "You Are Here" station exhibit cards without distraction.
 */
export const SlowBumpCard: React.FC<SlowBumpCardProps> = ({
  children,
  active = true,
  delayMs = 0,
  reduceMotion = false,
  style,
}) => {
  const bump = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    bump.stopAnimation();
    if (!active || reduceMotion) {
      bump.setValue(0);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        ...(delayMs > 0 ? [Animated.delay(delayMs)] : []),
        Animated.timing(bump, {
          toValue: 1,
          duration: 1200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(bump, {
          toValue: 0,
          duration: 1200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();

    return () => {
      loop.stop();
    };
  }, [active, bump, delayMs, reduceMotion]);

  return (
    <Animated.View
      style={[
        style,
        active && !reduceMotion
          ? {
              transform: [
                {
                  scale: bump.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 1.032],
                  }),
                },
                {
                  translateY: bump.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, -3],
                  }),
                },
              ],
            }
          : undefined,
      ]}>
      {children}
    </Animated.View>
  );
};
