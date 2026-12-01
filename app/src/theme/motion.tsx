import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';

/**
 * Motion tokens derived from `.agents/skills/animaxxing/references/motion-vocabulary.md`.
 * Cross-platform implementation for React Native Android and react-native-web.
 */
export const MOTION_TOKENS = {
  duration: {
    micro: 140,
    component: 200,
    page: 280,
    shake: 400,
    ping: 1800,
  },
  distance: {
    micro: 4,
    component: 8,
    page: 16,
    shake: 10,
  },
  scale: {
    press: 0.96,
    enter: 0.96,
  },
} as const;

export const SIGNATURE_EASING = Easing.bezier(0.2, 0, 0.1, 1);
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
  reduceMotion?: boolean;
  triggerKey?: string | number | null;
}

/**
 * Animaxxing `riseIn` entrance hook (opacity 0->1 paired with translateY distance->0).
 * Snaps straight to settled values when reduced motion is enabled.
 */
export function useRiseIn({
  delay = 0,
  duration = MOTION_TOKENS.duration.component,
  distance = MOTION_TOKENS.distance.component,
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
      easing: SIGNATURE_EASING,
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
        translateY: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [distance, 0],
        }),
      },
    ],
  };
}

/**
 * Animaxxing damped error `shake` accent (~400ms horizontal swings).
 * No-op when reduced motion is active.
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
      style={disabled ? {opacity: 0.5} : undefined}>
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
      style={[
        beaconStyles.wrap,
        {width: size, height: size},
      ]}>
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
