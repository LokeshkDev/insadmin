import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Animated, StyleSheet, Text, View} from 'react-native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import ScreenBackground from '../components/ScreenBackground/ScreenBackground';
import NavyRajaliLogo from '../components/NavyRajaliLogo/NavyRajaliLogo';
import {openRealm} from '../services/db/realmConfig';
import {getDeviceConfig, seedInitialData} from '../services/db/realmQueries';
import {contentService} from '../services/content/contentService';
import {ttsService} from '../services/tts/ttsService';
import {useSettingsStore} from '../store/settingsStore';
import {useContentStore} from '../store/contentStore';
import {colors} from '../theme/colors';
import {useReduceMotion, useRiseIn, useSweepRule} from '../theme/motion';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Splash'>;

const SplashScreen: React.FC<Props> = ({navigation}) => {
  const [statusMessage, setStatusMessage] = useState(
    'Loading assigned station...',
  );
  const reduceMotion = useReduceMotion();
  const dividerRuleAnim = useSweepRule({
    delay: 300,
    duration: 520,
    reduceMotion,
  });
  const loaderAnim = useRiseIn({
    delay: 420,
    duration: 420,
    distance: 14,
    reduceMotion,
  });

  useEffect(() => {
    let active = true;

    const initializeApp = async () => {
      const minDelay = new Promise<void>(resolve =>
        setTimeout(resolve, 2500),
      );

      const bootstrap = (async () => {
        try {
          await openRealm();
          seedInitialData();

          const deviceConfig = getDeviceConfig();
          const settings = useSettingsStore.getState();

          if (deviceConfig) {
            settings.setAssignedLocation(deviceConfig.assignedLocation);
            if (deviceConfig.deviceName) {
              settings.setDeviceName(deviceConfig.deviceName);
            }
            settings.setKioskMode(deviceConfig.kioskMode);
          }

          const effectiveLocation =
            deviceConfig?.assignedLocation || settings.assignedLocation;
          const allLocations = contentService.getAllLocations(
            settings.language,
          );
          const contentStore = useContentStore.getState();
          contentStore.setLocations(allLocations);
          contentStore.setSelectedLocation(effectiveLocation);

          await ttsService.init();

          if (active) {
            const matchedLoc = allLocations.find(
              l => l._id === effectiveLocation,
            );
            if (matchedLoc) {
              setStatusMessage(`Station ready: ${matchedLoc.title}`);
            }
          }
        } catch (err) {
          if (active) {
            setStatusMessage('Continuing in offline recovery mode...');
          }
        }
      })();

      await Promise.all([minDelay, bootstrap]);
      if (active) {
        navigation.replace('Entry');
      }
    };

    initializeApp();

    return () => {
      active = false;
    };
  }, [navigation]);

  return (
    <ScreenBackground style={styles.container}>
      <View style={styles.centerBox}>
        <NavyRajaliLogo size="large" animate={true} />
        <Animated.View style={[styles.divider, dividerRuleAnim]} />
        <Animated.View style={[styles.loaderRow, loaderAnim]}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={styles.loadingText}>{statusMessage}</Text>
        </Animated.View>
      </View>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  centerBox: {
    alignItems: 'center',
    maxWidth: 640,
  },
  divider: {
    width: 210,
    height: 2,
    backgroundColor: colors.accent,
    marginVertical: spacing.lg,
    borderRadius: 1,
  },
  loaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    color: colors.textMuted,
    fontFamily: typography.fontMono,
    fontSize: 12,
    letterSpacing: 0.8,
  },
});

export default SplashScreen;
