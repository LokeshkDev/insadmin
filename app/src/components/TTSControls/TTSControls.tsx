import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

export interface TTSControlsProps {
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onReplay?: () => void;
  onPrev: () => void;
  onNext: () => void;
  canPrev: boolean;
  canNext: boolean;
}

const TTSControls: React.FC<TTSControlsProps> = ({
  onPrev,
  onNext,
  canPrev,
  canNext,
}) => {
  return (
    <View style={styles.container}>
      <TouchableOpacity
        onPress={onPrev}
        disabled={!canPrev}
        activeOpacity={0.78}
        style={[styles.navBtn, !canPrev && styles.navBtnDisabled]}
        accessibilityRole="button"
        accessibilityLabel="Previous topic"
        accessibilityState={{disabled: !canPrev}}>
        <Text style={[styles.navBtnText, !canPrev && styles.navBtnTextDisabled]}>
          ← Prev
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={onNext}
        disabled={!canNext}
        activeOpacity={0.78}
        style={[
          styles.navBtn,
          styles.navBtnPrimary,
          !canNext && styles.navBtnDisabled,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Next topic"
        accessibilityState={{disabled: !canNext}}>
        <Text
          style={[
            styles.navBtnText,
            styles.navBtnPrimaryText,
            !canNext && styles.navBtnTextDisabled,
          ]}>
          Next →
        </Text>
      </TouchableOpacity>
    </View>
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
  navBtnDisabled: {
    opacity: 0.35,
  },
  navBtnText: {
    color: '#0B1F3A',
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  navBtnPrimaryText: {
    color: '#FFFFFF',
  },
  navBtnTextDisabled: {
    color: '#64748B',
  },
});

export default TTSControls;
