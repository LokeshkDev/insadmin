import React from 'react';
import {Animated, StyleSheet, Text} from 'react-native';
import {
  AnimaxxingPressable,
  useReduceMotion,
  useRiseIn,
} from '../../theme/motion';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

export interface TTSControlsProps {
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onReplay?: () => void;
  onPrev: () => void;
  onNext: () => void;
  onHome: () => void;
  canPrev: boolean;
  canNext: boolean;
}

const TTSControls: React.FC<TTSControlsProps> = ({
  onPrev,
  onNext,
  onHome,
  canPrev,
  canNext,
}) => {
  const reduceMotion = useReduceMotion();
  const barEnterStyle = useRiseIn({
    delay: 140,
    duration: 420,
    distance: 18,
    reduceMotion,
  });

  return (
    <Animated.View style={[styles.container, barEnterStyle]}>
      <AnimaxxingPressable
        onPress={onPrev}
        disabled={!canPrev}
        reduceMotion={reduceMotion}
        style={[styles.navBtn, !canPrev && styles.navBtnDisabled]}
        accessibilityRole="button"
        accessibilityLabel="Previous topic">
        <Text style={[styles.navBtnText, !canPrev && styles.navBtnTextDisabled]}>
          ← Prev
        </Text>
      </AnimaxxingPressable>

      <AnimaxxingPressable
        onPress={onHome}
        reduceMotion={reduceMotion}
        style={styles.homeBtn}
        accessibilityRole="button"
        accessibilityLabel="Return to home screen">
        <Text style={styles.homeBtnText}>⌂ Home</Text>
      </AnimaxxingPressable>

      <AnimaxxingPressable
        onPress={onNext}
        disabled={!canNext}
        reduceMotion={reduceMotion}
        style={[
          styles.navBtn,
          styles.navBtnPrimary,
          !canNext && styles.navBtnDisabled,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Next topic">
        <Text
          style={[
            styles.navBtnText,
            styles.navBtnPrimaryText,
            !canNext && styles.navBtnTextDisabled,
          ]}>
          Next →
        </Text>
      </AnimaxxingPressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 54,
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(11, 31, 58, 0.14)',
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    height: 38,
    minWidth: 120,
    paddingHorizontal: spacing.lg,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 61, 145, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(11, 61, 145, 0.25)',
  },
  navBtnPrimary: {
    backgroundColor: '#0B3D91',
    borderColor: '#0B3D91',
  },
  homeBtn: {
    height: 38,
    minWidth: 96,
    paddingHorizontal: spacing.md,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B1F3A',
    borderWidth: 1,
    borderColor: '#0B1F3A',
  },
  homeBtnText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  navBtnDisabled: {
    opacity: 0.35,
  },
  navBtnText: {
    color: '#0B1F3A',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.6,
  },
  navBtnPrimaryText: {
    color: '#FFFFFF',
  },
  navBtnTextDisabled: {
    color: '#64748B',
  },
});

export default TTSControls;
