import React, {useCallback, useState} from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {CommonActions, useFocusEffect} from '@react-navigation/native';
import {
  StackNavigationProp,
  StackScreenProps,
} from '@react-navigation/stack';
import {AdminStackParamList} from '../navigation/AdminNavigator';
import NavalJetBackdrop from '../components/NavalJetBackdrop/NavalJetBackdrop';
import {
  RootStackParamList,
  useAdminAuth,
} from '../navigation/RootNavigator';
import {openRealm} from '../services/db/realmConfig';
import {
  getContentVersion,
  seedInitialData,
} from '../services/db/realmQueries';
import {formatVersion} from '../services/sync/onlineSyncService';
import {useContentStore} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<AdminStackParamList, 'AdminDashboard'>;

interface DashboardTile {
  key: string;
  icon: string;
  label: string;
  onPress: () => void;
}

const AdminDashboardScreen: React.FC<Props> = ({navigation}) => {
  const {clearAdminToken} = useAdminAuth();
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const lastSyncAt = useSettingsStore(state => state.lastSyncAt);
  const contentRevision = useContentStore(state => state.contentRevision);

  const [version, setVersion] = useState('1.0.0');
  const [appliedAt, setAppliedAt] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const loadMeta = async () => {
        try {
          await openRealm();
          seedInitialData();
          const ver = getContentVersion();
          if (active && ver) {
            setVersion(ver.version);
            setAppliedAt(ver.appliedAt);
          }
        } catch {
          // Keep existing display state on read error
        }
      };
      loadMeta();
      return () => {
        active = false;
      };
    }, [contentRevision]),
  );

  const handleLogout = async () => {
    await clearAdminToken();
    const rootNav =
      navigation.getParent<StackNavigationProp<RootStackParamList>>();
    if (rootNav) {
      rootNav.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [
            {
              name: 'VisitorNavigator',
              params: {screen: 'Home'},
            },
          ],
        }),
      );
    }
  };

  const handlePreviewApp = () => {
    const rootNav =
      navigation.getParent<StackNavigationProp<RootStackParamList>>();
    if (rootNav) {
      rootNav.navigate('VisitorNavigator', {screen: 'Main'});
    }
  };

  const tiles: DashboardTile[] = [
    {
      key: 'locations',
      icon: '📍',
      label: 'Manage Locations',
      onPress: () => navigation.navigate('AdminLocation'),
    },
    {
      key: 'content',
      icon: '📝',
      label: 'Manage Content',
      onPress: () =>
        navigation.navigate('AdminSection', {locationId: assignedLocation}),
    },
    {
      key: 'guidance',
      icon: '🧭',
      label: 'Manage Guidance',
      onPress: () =>
        navigation.navigate('AdminGuidance', {locationId: assignedLocation}),
    },
    {
      key: 'images',
      icon: '🖼️',
      label: 'Manage Images',
      onPress: () => navigation.navigate('AdminImages', {}),
    },
    {
      key: 'sync',
      icon: '☁️',
      label: 'Online Sync',
      onPress: () => navigation.navigate('SyncStatus'),
    },
    {
      key: 'usb',
      icon: '🔌',
      label: 'USB Import',
      onPress: () => navigation.navigate('UsbImport'),
    },
    {
      key: 'settings',
      icon: '⚙️',
      label: 'Device Settings',
      onPress: () => navigation.navigate('KioskInfo'),
    },
    {
      key: 'kiosk',
      icon: '🖥️',
      label: 'Kiosk Info',
      onPress: () => navigation.navigate('KioskInfo'),
    },
    {
      key: 'preview',
      icon: '✈️',
      label: 'Preview App',
      onPress: handlePreviewApp,
    },
  ];

  const displayTimestamp = lastSyncAt || appliedAt || 'Initial seed';

  return (
    <View style={styles.container}>
      <NavalJetBackdrop opacity={0.075} />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>⚓ INS RAJALI · ADMIN PANEL</Text>
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.versionBadge}
            onPress={() => navigation.navigate('AdminLocation')}>
            <Text style={styles.versionText}>
              Default: {assignedLocation}
            </Text>
          </TouchableOpacity>
          <View style={styles.versionBadge}>
            <Text style={styles.versionText}>
              Version {formatVersion(version)}
            </Text>
          </View>
          <Text style={styles.syncTimestamp} numberOfLines={1}>
            Last Sync: {displayTimestamp}
          </Text>
          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={handleLogout}
            activeOpacity={0.8}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.gridWrapper}>
        <View style={styles.grid}>
          {tiles.map(tile => (
            <TouchableOpacity
              key={tile.key}
              style={styles.card}
              onPress={tile.onPress}
              activeOpacity={0.8}>
              <Text style={styles.cardIcon}>{tile.icon}</Text>
              <Text style={styles.cardLabel}>{tile.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    height: 60,
    backgroundColor: colors.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: colors.accent,
    fontSize: typography.headingMD,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  versionBadge: {
    backgroundColor: 'rgba(30, 144, 255, 0.18)',
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  versionText: {
    color: colors.accentGlow,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightBold,
  },
  syncTimestamp: {
    color: colors.textMuted,
    fontSize: typography.caption,
    maxWidth: 260,
  },
  logoutBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderColor: colors.error,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  logoutText: {
    color: colors.error,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  gridWrapper: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  grid: {
    width: 600,
    maxWidth: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.md,
  },
  card: {
    width: 176,
    minWidth: 150,
    height: 110,
    minHeight: 100,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardIcon: {
    fontSize: 30,
  },
  cardLabel: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
    textAlign: 'center',
  },
});

export default AdminDashboardScreen;
