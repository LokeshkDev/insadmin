import React, {useEffect, useRef} from 'react';
import {ActivityIndicator, Animated, Easing, StyleSheet, View} from 'react-native';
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
import {USE_NATIVE_DRIVER, useReduceMotion, useRiseIn} from '../theme/motion';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Splash'>;

const SplashScreen: React.FC<Props> = ({navigation}) => {
  const reduceMotion = useReduceMotion();
  const loaderAnim = useRiseIn({
    delay: 260,
    duration: 440,
    distance: 16,
    reduceMotion,
  });
  const loaderPulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      loaderPulse.setValue(1);
      return;
    }
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(loaderPulse, {
          toValue: 1.12,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(loaderPulse, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    pulseLoop.start();
    return () => pulseLoop.stop();
  }, [loaderPulse, reduceMotion]);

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
        } catch {
          // Continue in offline recovery mode seamlessly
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
        <NavyRajaliLogo size="large" animate={true} showText={false} />
        <Animated.View
          style={[
            styles.loaderBadge,
            loaderAnim,
            {transform: [...(loaderAnim.transform || []), {scale: loaderPulse}]},
          ]}>
          <ActivityIndicator
            size="large"
            color="#F59E0B"
            accessibilityLabel="Loading museum archive"
          />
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
    justifyContent: 'center',
    gap: 28,
  },
  loaderBadge: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(11, 31, 58, 0.86)',
    borderWidth: 2,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default SplashScreen;
