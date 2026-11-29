import React, {useEffect, useRef} from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {colors} from '../../theme/colors';
import {typography} from '../../theme/typography';

export interface LocationMarkerProps {
  id: string;
  label: string;
  x: number;
  y: number;
  isActive: boolean;
  isAssigned: boolean;
  onPress: (id: string) => void;
  regionColor?: string;
}

const DOT_SIZE = 28;
const ACTIVE_DOT_SIZE = 34;
const RING_SIZE = 54;

const LocationMarker: React.FC<LocationMarkerProps> = ({
  id,
  label,
  x,
  y,
  isActive,
  isAssigned,
  onPress,
  regionColor,
}) => {
  const ringOpacity = useRef(new Animated.Value(0.35)).current;
  const assignedPulse = useRef(new Animated.Value(1)).current;
  const blinkOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!isActive) {
      ringOpacity.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ringOpacity, {
          toValue: 0.95,
          duration: 850,
          useNativeDriver: true,
        }),
        Animated.timing(ringOpacity, {
          toValue: 0.25,
          duration: 850,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [isActive, ringOpacity]);

  useEffect(() => {
    if (!isAssigned) {
      assignedPulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(assignedPulse, {
          toValue: 0.55,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(assignedPulse, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [isAssigned, assignedPulse]);

  const handlePress = () => {
    onPress(id);
    Animated.sequence([
      Animated.timing(blinkOpacity, {
        toValue: 0.15,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(blinkOpacity, {
        toValue: 1,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(blinkOpacity, {
        toValue: 0.15,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(blinkOpacity, {
        toValue: 1,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(blinkOpacity, {
        toValue: 0.15,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(blinkOpacity, {
        toValue: 1,
        duration: 60,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const dotBackground = isActive
    ? colors.highlight
    : isAssigned
      ? regionColor || colors.accent
      : '#475569';

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.anchorWrapper,
        {
          left: x - RING_SIZE / 2,
          top: y - RING_SIZE / 2,
        },
      ]}>
      <TouchableOpacity
        onPress={handlePress}
        activeOpacity={0.8}
        hitSlop={{top: 12, bottom: 12, left: 12, right: 12}}
        style={styles.touchArea}
        accessibilityRole="button"
        accessibilityLabel={`Aircraft station ${label}${isAssigned ? ', assigned station' : ''}${isActive ? ', currently selected' : ''}`}>
        {(isActive || isAssigned) && (
          <Animated.View
            style={[
              styles.pulseRing,
              {
                borderColor: isActive
                  ? colors.highlight
                  : regionColor || colors.accent,
                opacity: isActive ? ringOpacity : assignedPulse,
              },
            ]}
          />
        )}
        <Animated.View
          style={[
            styles.dot,
            isActive && styles.dotActive,
            {
              backgroundColor: dotBackground,
              borderColor: isActive ? '#FFFFFF' : colors.text,
              opacity: isAssigned ? Animated.multiply(assignedPulse, blinkOpacity) : blinkOpacity,
            },
          ]}>
          <Text style={[styles.label, isActive && styles.labelActive]}>{label}</Text>
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  anchorWrapper: {
    position: 'absolute',
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  touchArea: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: 3.5,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  dotActive: {
    width: ACTIVE_DOT_SIZE,
    height: ACTIVE_DOT_SIZE,
    borderRadius: ACTIVE_DOT_SIZE / 2,
    borderWidth: 3,
    elevation: 8,
  },
  label: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.2,
  },
  labelActive: {
    fontSize: 9.5,
  },
});

export default LocationMarker;
