import React, {useEffect, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import NavalJetBackdrop from '../components/NavalJetBackdrop/NavalJetBackdrop';
import NavyRajaliLogo from '../components/NavyRajaliLogo/NavyRajaliLogo';
import {openRealm} from '../services/db/realmConfig';
import {getDeviceConfig, seedInitialData} from '../services/db/realmQueries';
import {contentService} from '../services/content/contentService';
import {ttsService} from '../services/tts/ttsService';
import {useSettingsStore} from '../store/settingsStore';
import {useContentStore} from '../store/contentStore';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Splash'>;

const SplashScreen: React.FC<Props> = ({navigation}) => {
  const [statusMessage, setStatusMessage] = useState(
    'Loading assigned station...',
  );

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
        navigation.replace('Home');
      }
    };

    initializeApp();

    return () => {
      active = false;
    };
  }, [navigation]);

  return (
    <View style={styles.container}>
      <NavalJetBackdrop opacity={0.09} />
      <View style={styles.centerBox}>
        <NavyRajaliLogo size="large" />
        <View style={styles.divider} />
        <View style={styles.loaderRow}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={styles.loadingText}>{statusMessage}</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  centerBox: {
    alignItems: 'center',
    maxWidth: 640,
  },
  icon: {
    fontSize: 72,
    color: colors.accent,
    marginBottom: spacing.md,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 2,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 16,
    textAlign: 'center',
    letterSpacing: 0.8,
  },
  divider: {
    width: 180,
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
    fontSize: 14,
  },
});

export default SplashScreen;
