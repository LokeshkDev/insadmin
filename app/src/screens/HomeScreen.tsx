import React, {useCallback, useRef, useState} from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import NavalJetBackdrop from '../components/NavalJetBackdrop/NavalJetBackdrop';
import NavyRajaliLogo from '../components/NavyRajaliLogo/NavyRajaliLogo';
import {openRealm} from '../services/db/realmConfig';
import {getLocationById, seedInitialData} from '../services/db/realmQueries';
import {useContentStore} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Home'>;

const HomeScreen: React.FC<Props> = ({navigation}) => {
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const contentRevision = useContentStore(state => state.contentRevision);
  const [stationTitle, setStationTitle] = useState('Flight Cockpit');
  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const loadStation = async () => {
        try {
          await openRealm();
          seedInitialData();
          const loc = getLocationById(assignedLocation || 'cockpit');
          if (active && loc) {
            setStationTitle(loc.title);
          }
        } catch {
          // Keep default title
        }
      };
      loadStation();
      return () => {
        active = false;
      };
    }, [assignedLocation, contentRevision]),
  );

  const handleAdminSecret = () => {
    navigation.navigate('AdminLogin');
  };

  const handleLogoTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 800) {
      tapCountRef.current += 1;
    } else {
      tapCountRef.current = 1;
    }
    lastTapRef.current = now;
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      handleAdminSecret();
    }
  };

  return (
    <View style={styles.container}>
      <NavalJetBackdrop opacity={0.1} />

      <View style={styles.topRow}>
        <View style={styles.stationPill}>
          <View style={styles.stationDot} />
          <Text style={styles.stationText}>
            ASSIGNED STATION: {stationTitle.toUpperCase()}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => navigation.navigate('Language')}
          style={styles.langBtn}
          activeOpacity={0.8}>
          <Text style={styles.langBtnText}>🌐 Language</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.centerCard}>
        <TouchableOpacity
          onPress={handleLogoTap}
          onLongPress={handleAdminSecret}
          delayLongPress={1000}
          activeOpacity={0.95}
          accessibilityRole="button"
          accessibilityLabel="Navy Rajali Logo">
          <NavyRajaliLogo size="large" />
        </TouchableOpacity>

        <View style={styles.divider} />

        <Text style={styles.welcomeText}>
          Interactive 4-Engine Maritime Patrol Aircraft Guide · Tap below to
          explore stations, specifications, and offline audio narration.
        </Text>

        <TouchableOpacity
          style={styles.flyNowButton}
          onPress={() => navigation.navigate('Main')}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Fly Now to open the aircraft explorer">
          <Text style={styles.flyNowText}>✈ FLY NOW</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.bottomHint}>
        <Text style={styles.bottomHintText}>
          INS RAJALI NAVAL MUSEUM · TOUCHSCREEN KIOSK
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'space-between',
    padding: spacing.lg,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  stationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  stationDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.success,
  },
  stationText: {
    color: colors.text,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  langBtn: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  langBtnText: {
    color: colors.accent,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  centerCard: {
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 24,
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xl,
    maxWidth: 740,
    elevation: 6,
    shadowColor: '#0B3D91',
    shadowOpacity: 0.12,
    shadowRadius: 20,
    zIndex: 2,
  },
  divider: {
    width: 160,
    height: 3,
    backgroundColor: colors.highlight,
    borderRadius: 2,
    marginVertical: spacing.md,
  },
  welcomeText: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: spacing.lg,
    maxWidth: 560,
  },
  flyNowButton: {
    backgroundColor: colors.accent,
    borderColor: colors.highlight,
    borderWidth: 2,
    borderRadius: 34,
    paddingHorizontal: 52,
    paddingVertical: 16,
    elevation: 5,
    shadowColor: '#0B3D91',
    shadowOpacity: 0.28,
    shadowRadius: 12,
  },
  flyNowText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 2.2,
  },
  bottomHint: {
    alignItems: 'center',
    zIndex: 2,
  },
  bottomHintText: {
    color: colors.textMuted,
    fontSize: typography.label,
    fontWeight: typography.fontWeightSemibold,
    letterSpacing: 1.5,
  },
});

export default HomeScreen;
