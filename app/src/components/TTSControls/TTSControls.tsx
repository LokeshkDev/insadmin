import React from 'react';
import {Animated, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useTtsStore} from '../../store/ttsStore';
import {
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
  onPlay,
  onPause,
  onPrev,
  onNext,
  onHome,
  canPrev,
  canNext,
}) => {
  const ttsStatus = useTtsStore(state => state.status);
  const reduceMotion = useReduceMotion();
  const barEnterStyle = useRiseIn({
    delay: 140,
    duration: 420,
    distance: 18,
    reduceMotion,
  });

  const isReadingOrPaused =
    ttsStatus === 'playing' || ttsStatus === 'paused';
  const isPaused = ttsStatus === 'paused';

  return (
    <Animated.View style={[styles.container, barEnterStyle]}>
      <TouchableOpacity
        onPress={onPrev}
        disabled={!canPrev}
        activeOpacity={0.76}
        hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
        style={[styles.navBtn, !canPrev && styles.navBtnDisabled]}
        accessibilityRole="button"
        accessibilityLabel="Previous section">
        <Text style={[styles.navBtnText, !canPrev && styles.navBtnTextDisabled]}>
          ← PREV
        </Text>
      </TouchableOpacity>

      <View style={styles.centerCluster}>
        <TouchableOpacity
          onPress={onHome}
          activeOpacity={0.76}
          hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
          style={styles.homeBtn}
          accessibilityRole="button"
          accessibilityLabel="Return to home screen">
          <Text style={styles.homeBtnText}>⌂ HOME</Text>
        </TouchableOpacity>

        {isReadingOrPaused ? (
          <TouchableOpacity
            onPress={() => (isPaused ? onPlay?.() : onPause?.())}
            activeOpacity={0.8}
            hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
            style={[
              styles.roundTtsBtn,
              isPaused ? styles.roundTtsBtnResume : styles.roundTtsBtnPause,
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              isPaused ? 'Resume screen reader' : 'Pause screen reader'
            }>
            <Text style={styles.roundTtsBtnIcon}>{isPaused ? '▶' : '⏸'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <TouchableOpacity
        onPress={onNext}
        disabled={!canNext}
        activeOpacity={0.76}
        hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
        style={[
          styles.navBtn,
          styles.navBtnPrimary,
          !canNext && styles.navBtnDisabled,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Next section">
        <Text
          style={[
            styles.navBtnText,
            styles.navBtnPrimaryText,
            !canNext && styles.navBtnTextDisabled,
          ]}>
          NEXT →
        </Text>
      </TouchableOpacity>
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
  centerCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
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
  roundTtsBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  roundTtsBtnPause: {
    backgroundColor: '#D97706',
    borderColor: '#F59E0B',
  },
  roundTtsBtnResume: {
    backgroundColor: '#0B3D91',
    borderColor: '#2563EB',
  },
  roundTtsBtnIcon: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: typography.fontWeightBold,
    lineHeight: 18,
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
