import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import AircraftOutline from '../components/AircraftOutline/AircraftOutline';
import ScreenBackground from '../components/ScreenBackground/ScreenBackground';
import TTSControls from '../components/TTSControls/TTSControls';
import {getGuidanceSteps, getLocationById} from '../services/db/realmQueries';
import {ttsService} from '../services/tts/ttsService';
import {GuidanceStep, useContentStore} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {useTtsStore} from '../store/ttsStore';
import {colors, getLocationColor} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Guidance'>;

const REGION_TITLES: Record<string, string> = {
  nose: 'Nose & Radar',
  cockpit: 'Flight Cockpit',
  wingPort: 'Port Wing & Engines 1-2',
  wingStbd: 'Starboard Wing & Engines 3-4',
  fuselage: 'Centre Fuselage',
  tail: 'Tail & Empennage',
};

const GuidanceScreen: React.FC<Props> = ({navigation}) => {
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const language = useSettingsStore(state => state.language);
  const selectedLocationId = useContentStore(state => state.selectedLocationId);
  const ttsStatus = useTtsStore(state => state.status);

  const activeLocationId = selectedLocationId || assignedLocation || 'cockpit';
  const [steps, setSteps] = useState<GuidanceStep[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [locationTitle, setLocationTitle] = useState('Flight Cockpit');

  const autoAdvanceRef = useRef(true);
  const indexRef = useRef(0);
  const stepsRef = useRef<GuidanceStep[]>([]);

  indexRef.current = currentIndex;
  stepsRef.current = steps;

  const speakStep = useCallback(
    (step: GuidanceStep) => {
      autoAdvanceRef.current = true;
      ttsService.speak(step.narrationText, language);
    },
    [language],
  );

  useEffect(() => {
    const loc = getLocationById(activeLocationId);
    if (loc) {
      setLocationTitle(loc.title);
    }
    const loadedSteps = getGuidanceSteps(activeLocationId);
    setSteps(loadedSteps);
    setCurrentIndex(0);

    if (loadedSteps.length > 0) {
      speakStep(loadedSteps[0]);
    }

    const unsubscribeFinish = ttsService.onFinish(() => {
      if (!autoAdvanceRef.current) {
        return;
      }
      const nextIdx = indexRef.current + 1;
      const list = stepsRef.current;
      if (nextIdx < list.length) {
        setCurrentIndex(nextIdx);
        speakStep(list[nextIdx]);
      }
    });

    return () => {
      autoAdvanceRef.current = false;
      unsubscribeFinish();
      ttsService.stop();
    };
  }, [activeLocationId, speakStep]);

  const selectStep = (idx: number) => {
    if (idx < 0 || idx >= steps.length) {
      return;
    }
    setCurrentIndex(idx);
    speakStep(steps[idx]);
  };

  const currentStep = steps[currentIndex] || null;
  const highlightTarget = currentStep?.highlightTarget || activeLocationId;
  const regionColor = getLocationColor(highlightTarget);

  const handlePlay = () => {
    if (ttsStatus === 'paused') {
      autoAdvanceRef.current = true;
      ttsService.resume();
      return;
    }
    if (currentStep) {
      speakStep(currentStep);
    }
  };

  const handlePause = () => {
    autoAdvanceRef.current = false;
    ttsService.pause();
  };

  const handleStop = () => {
    autoAdvanceRef.current = false;
    ttsService.stop();
  };

  const handleReplay = () => {
    if (currentStep) {
      speakStep(currentStep);
    }
  };

  return (
    <ScreenBackground style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => {
            autoAdvanceRef.current = false;
            ttsService.stop();
            navigation.goBack();
          }}
          activeOpacity={0.75}>
          <Text style={styles.backButtonText}>← Back to Exhibit</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>DIRECTIONAL GUIDANCE</Text>
        <Text style={styles.stationSubtitle}>{locationTitle}</Text>
      </View>

      <View style={styles.splitRow}>
        <View style={styles.leftPanel}>
          <AircraftOutline
            selectedLocation={highlightTarget}
            assignedLocation={assignedLocation}
            isSpeaking={ttsStatus === 'playing'}
            onLocationPress={locId => {
              const matchingIdx = steps.findIndex(
                s => s.highlightTarget === locId,
              );
              if (matchingIdx >= 0) {
                selectStep(matchingIdx);
              }
            }}
          />
        </View>

        <View style={styles.rightPanel}>
          <View style={styles.guidanceHeader}>
            <Text style={styles.sectionHeading}>DIRECTIONAL GUIDANCE</Text>
            <Text style={styles.stepCounter}>
              {steps.length > 0
                ? `Step ${currentIndex + 1} of ${steps.length}`
                : 'No steps configured'}
            </Text>
          </View>

          {currentStep ? (
            <View style={styles.stepCard}>
              <View
                style={[
                  styles.regionPill,
                  {
                    borderColor: regionColor,
                    backgroundColor: 'rgba(30, 144, 255, 0.12)',
                  },
                ]}>
                <View
                  style={[styles.regionDot, {backgroundColor: regionColor}]}
                />
                <Text style={styles.regionLabel}>
                  Target Region:{' '}
                  {REGION_TITLES[highlightTarget] || highlightTarget}
                </Text>
              </View>

              <Text style={styles.narrationText}>
                {currentStep.narrationText}
              </Text>
            </View>
          ) : (
            <View style={styles.stepCard}>
              <Text style={styles.emptyText}>
                No directional guidance steps have been added for this location.
              </Text>
            </View>
          )}

          <View style={styles.stepNavigationRow}>
            <TouchableOpacity
              style={[
                styles.stepBtn,
                currentIndex <= 0 && styles.stepBtnDisabled,
              ]}
              disabled={currentIndex <= 0}
              onPress={() => selectStep(currentIndex - 1)}
              activeOpacity={0.8}>
              <Text style={styles.stepBtnText}>◀ Previous Step</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.stepBtn,
                styles.stepBtnPrimary,
                currentIndex >= steps.length - 1 && styles.stepBtnDisabled,
              ]}
              disabled={currentIndex >= steps.length - 1}
              onPress={() => selectStep(currentIndex + 1)}
              activeOpacity={0.8}>
              <Text style={[styles.stepBtnText, styles.stepBtnPrimaryText]}>
                Next Step ▶
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.dotsRow}>
            {steps.map((step, idx) => (
              <TouchableOpacity
                key={step._id}
                onPress={() => selectStep(idx)}
                style={[
                  styles.progressDot,
                  idx === currentIndex && styles.progressDotActive,
                ]}
              />
            ))}
          </View>
        </View>
      </View>

      <TTSControls
        onPlay={handlePlay}
        onPause={handlePause}
        onStop={handleStop}
        onReplay={handleReplay}
        onPrev={() => selectStep(currentIndex - 1)}
        onNext={() => selectStep(currentIndex + 1)}
        onHome={() => {
          handleStop();
          navigation.navigate('Home');
        }}
        canPrev={currentIndex > 0}
        canNext={currentIndex < steps.length - 1}
      />
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    height: 56,
    backgroundColor: colors.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  backButtonText: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  headerTitle: {
    color: colors.accent,
    fontSize: typography.headingSM,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1,
  },
  stationSubtitle: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  splitRow: {
    flex: 1,
    flexDirection: 'row',
  },
  leftPanel: {
    width: '37%',
    height: '100%',
  },
  rightPanel: {
    flex: 1,
    padding: spacing.lg,
    justifyContent: 'space-between',
  },
  guidanceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionHeading: {
    color: colors.accent,
    fontSize: typography.headingMD,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  stepCounter: {
    color: colors.highlight,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  stepCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.xl,
    marginVertical: spacing.md,
    justifyContent: 'center',
    gap: spacing.lg,
  },
  regionPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    gap: 8,
  },
  regionDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  regionLabel: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  narrationText: {
    color: colors.text,
    fontSize: typography.headingMD,
    lineHeight: 34,
    fontWeight: typography.fontWeightRegular,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: typography.bodyLG,
    textAlign: 'center',
  },
  stepNavigationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  stepBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnPrimary: {
    backgroundColor: colors.accent,
    borderColor: colors.accentGlow,
  },
  stepBtnDisabled: {
    opacity: 0.4,
  },
  stepBtnText: {
    color: colors.text,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  stepBtnPrimaryText: {
    color: '#FFFFFF',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingTop: spacing.md,
  },
  progressDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.border,
  },
  progressDotActive: {
    width: 28,
    backgroundColor: colors.highlight,
  },
});

export default GuidanceScreen;
