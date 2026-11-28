import React, {useEffect, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {useSettingsStore} from '../../store/settingsStore';
import {useTtsStore} from '../../store/ttsStore';
import {colors} from '../../theme/colors';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

export interface TTSControlsProps {
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onReplay: () => void;
  onPrev: () => void;
  onNext: () => void;
  canPrev: boolean;
  canNext: boolean;
}

const TTSControls: React.FC<TTSControlsProps> = ({
  onPlay,
  onPause,
  onStop,
  onReplay,
  onPrev,
  onNext,
  canPrev,
  canNext,
}) => {
  const status = useTtsStore(state => state.status);
  const currentText = useTtsStore(state => state.currentText);
  const currentSentenceIndex = useTtsStore(
    state => state.currentSentenceIndex,
  );
  const totalSentences = useTtsStore(state => state.totalSentences);
  const isBetweenSentences = useTtsStore(state => state.isBetweenSentences);
  const activePauseMs = useTtsStore(state => state.activePauseMs);
  const sentencePauseMs = useSettingsStore(state => state.sentencePauseMs);
  const setSentencePauseMs = useSettingsStore(
    state => state.setSentencePauseMs,
  );

  const cycleSentencePause = () => {
    const options = [1000, 2000, 3000, 0];
    const idx = options.indexOf(sentencePauseMs);
    const next = options[(idx + 1) % options.length];
    setSentencePauseMs(next);
  };

  const pauseLabel =
    sentencePauseMs === 0 ? '0s' : `${(sentencePauseMs / 1000).toFixed(0)}s`;
  const activePauseSec =
    activePauseMs > 0
      ? `${(activePauseMs / 1000).toFixed(activePauseMs % 1000 === 0 ? 0 : 1)}s`
      : pauseLabel;

  const [containerWidth, setContainerWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const marqueeX = useRef(new Animated.Value(0)).current;

  const displayText =
    currentText.trim().length > 0
      ? currentText
      : 'Tap Play or choose an exhibit topic to start audio narration.';

  useEffect(() => {
    marqueeX.stopAnimation();
    marqueeX.setValue(0);

    if (
      containerWidth <= 0 ||
      textWidth <= containerWidth - 32 ||
      status !== 'playing'
    ) {
      return;
    }

    const travelDistance = textWidth - containerWidth + 48;
    const durationMs = Math.max(4000, travelDistance * 22);

    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(800),
        Animated.timing(marqueeX, {
          toValue: -travelDistance,
          duration: durationMs,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.delay(800),
        Animated.timing(marqueeX, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();

    return () => {
      anim.stop();
    };
  }, [displayText, containerWidth, textWidth, status, marqueeX]);

  const handleContainerLayout = (e: LayoutChangeEvent) => {
    setContainerWidth(e.nativeEvent.layout.width);
  };

  const isPlaying = status === 'playing';
  const playDisabled = isPlaying;
  const pauseDisabled = !isPlaying;
  const stopDisabled = status === 'idle' || status === 'stopped';
  const replayDisabled = currentText.trim().length === 0 && status === 'idle';

  const renderControlButton = (
    label: string,
    onPress: () => void,
    disabled: boolean,
    primary?: boolean,
  ) => (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.75}
      style={[
        styles.button,
        primary && !disabled ? styles.buttonActive : styles.buttonSecondary,
        disabled && styles.buttonDisabled,
      ]}
      accessibilityRole="button"
      accessibilityState={{disabled}}>
      <Text
        style={[
          styles.buttonText,
          primary && !disabled && styles.buttonTextActive,
        ]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.marqueeRow} onLayout={handleContainerLayout}>
        {isPlaying ? (
          <View style={styles.liveTag}>
            <Text style={styles.liveTagText}>
              {isBetweenSentences
                ? `⏸ PAUSE ${activePauseSec}`
                : totalSentences > 1
                  ? `🎙️ ${currentSentenceIndex}/${totalSentences}`
                  : '🎙️ NARRATING'}
            </Text>
          </View>
        ) : null}
        <View style={styles.marqueeTrack}>
          <Animated.Text
            numberOfLines={1}
            onLayout={e => setTextWidth(e.nativeEvent.layout.width)}
            style={[
              styles.marqueeText,
              isPlaying && styles.marqueeTextActive,
              {transform: [{translateX: marqueeX}]},
            ]}>
            {displayText}
          </Animated.Text>
          <View pointerEvents="none" style={styles.fadeLeft} />
          <View pointerEvents="none" style={styles.fadeRight} />
        </View>
      </View>

      <View style={styles.controlsRow}>
        {renderControlButton('◀ Prev', onPrev, !canPrev)}
        {renderControlButton('▶ Play', onPlay, playDisabled, true)}
        {renderControlButton('⏸ Pause', onPause, pauseDisabled, isPlaying)}
        {renderControlButton('⏹ Stop', onStop, stopDisabled)}
        {renderControlButton('🔁 Replay', onReplay, replayDisabled)}
        {renderControlButton(`⏱ ${pauseLabel}`, cycleSentencePause, false)}
        {renderControlButton('Next ▶', onNext, !canNext)}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 80,
    width: '100%',
    backgroundColor: colors.ttsBg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    justifyContent: 'space-between',
  },
  marqueeRow: {
    height: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveTag: {
    backgroundColor: 'rgba(255, 179, 0, 0.18)',
    borderColor: colors.highlight,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  liveTagText: {
    color: colors.highlight,
    fontSize: 10,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.6,
  },
  marqueeTrack: {
    flex: 1,
    height: 22,
    overflow: 'hidden',
    justifyContent: 'center',
    position: 'relative',
  },
  marqueeText: {
    color: colors.textMuted,
    fontSize: 14,
    fontStyle: 'italic',
    alignSelf: 'flex-start',
  },
  marqueeTextActive: {
    color: colors.text,
    fontStyle: 'normal',
  },
  fadeLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 14,
    backgroundColor: 'rgba(234, 241, 250, 0.82)',
  },
  fadeRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 18,
    backgroundColor: 'rgba(234, 241, 250, 0.9)',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    gap: spacing.sm,
  },
  button: {
    height: 44,
    minWidth: 70,
    paddingHorizontal: spacing.md,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  buttonActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accentGlow,
  },
  buttonSecondary: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  buttonTextActive: {
    color: '#FFFFFF',
    fontWeight: typography.fontWeightBold,
  },
});

export default TTSControls;
