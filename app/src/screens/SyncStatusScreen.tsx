import React, {useCallback, useEffect, useState} from 'react';
import {
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import {StackScreenProps} from '@react-navigation/stack';
import {AdminStackParamList} from '../navigation/AdminNavigator';
import {getRealm} from '../services/db/realmConfig';
import {getContentVersion} from '../services/db/realmQueries';
import {
  appendSyncLog,
  checkForUpdates,
  formatVersion,
  SYNC_LOG_KEY,
  SyncLogEntry,
  syncNow,
} from '../services/sync/onlineSyncService';
import {
  hasContentBackup,
  rollbackContent,
} from '../services/sync/packageValidator';
import {useContentStore} from '../store/contentStore';
import {useSettingsStore} from '../store/settingsStore';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<AdminStackParamList, 'SyncStatus'>;

const SyncStatusScreen: React.FC<Props> = () => {
  const serverUrl = useSettingsStore(state => state.serverUrl);
  const setServerUrl = useSettingsStore(state => state.setServerUrl);
  const setLastSyncAt = useSettingsStore(state => state.setLastSyncAt);
  const contentRevision = useContentStore(state => state.contentRevision);
  const isAutoSyncing = useContentStore(state => state.isAutoSyncing);

  const [urlInput, setUrlInput] = useState(serverUrl);
  const [installedVersion, setInstalledVersion] = useState('1.0.0');
  const [latestVersion, setLatestVersion] = useState('Unknown');
  const [hasUpdate, setHasUpdate] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [noInternet, setNoInternet] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [backupExists, setBackupExists] = useState(false);
  const [logs, setLogs] = useState<SyncLogEntry[]>([]);

  const appendLog = useCallback(
    async (event: string, status: SyncLogEntry['status']) => {
      const next = await appendSyncLog(event, status);
      setLogs(next);
    },
    [],
  );

  const refreshMetadata = useCallback(async () => {
    const ver = getContentVersion();
    if (ver) {
      setInstalledVersion(ver.version);
    }
    const backup = await hasContentBackup();
    setBackupExists(backup);
    return ver?.version ?? '1.0.0';
  }, []);

  const handleCheckUpdates = useCallback(
    async (overrideUrl?: string) => {
      const targetUrl = (overrideUrl ?? urlInput).trim();
      setServerUrl(targetUrl);
      const currentVer = await refreshMetadata();
      try {
        const net = await NetInfo.fetch();
        setIsOnline(Boolean(net.isConnected));
        setNoInternet(
          Boolean(net.isConnected) && net.isInternetReachable === false,
        );
        if (!net.isConnected) {
          setLatestVersion('Offline');
          await appendLog('Skipped update check: device is offline.', 'info');
          return;
        }
        const res = await checkForUpdates(targetUrl, currentVer);
        setNoInternet(false);
        setLatestVersion(res.latestVersion);
        setHasUpdate(res.hasUpdate);
        await appendLog(
          res.hasUpdate
            ? `Update ${formatVersion(res.latestVersion)} available.`
            : `Already on latest version ${formatVersion(currentVer)}.`,
          'info',
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to reach sync server.';
        setNoInternet(true);
        setLatestVersion('Unreachable');
        await appendLog(`Check failed: ${msg}`, 'error');
      }
    },
    [appendLog, refreshMetadata, setServerUrl, urlInput],
  );

  useEffect(() => {
    AsyncStorage.getItem(SYNC_LOG_KEY)
      .then(raw => {
        if (raw) {
          setLogs(JSON.parse(raw) as SyncLogEntry[]);
        }
      })
      .catch(() => undefined);

    const unsub = NetInfo.addEventListener(state => {
      setIsOnline(Boolean(state.isConnected));
      setNoInternet(
        Boolean(state.isConnected) && state.isInternetReachable === false,
      );
      if (state.isConnected) {
        const targetUrl = useSettingsStore.getState().serverUrl;
        refreshMetadata().then(currentVer => {
          checkForUpdates(targetUrl, currentVer)
            .then(res => {
              setNoInternet(false);
              setLatestVersion(res.latestVersion);
              setHasUpdate(res.hasUpdate);
            })
            .catch(() => {
              setNoInternet(true);
              setLatestVersion('Unreachable');
            });
        });
      } else {
        setNoInternet(false);
        setLatestVersion('Offline');
      }
    });

    const initialUrl = useSettingsStore.getState().serverUrl;
    refreshMetadata().then(async currentVer => {
      try {
        const net = await NetInfo.fetch();
        setIsOnline(Boolean(net.isConnected));
        setNoInternet(
          Boolean(net.isConnected) && net.isInternetReachable === false,
        );
        if (!net.isConnected) {
          setLatestVersion('Offline');
          return;
        }
        const res = await checkForUpdates(initialUrl, currentVer);
        setNoInternet(false);
        setLatestVersion(res.latestVersion);
        setHasUpdate(res.hasUpdate);
      } catch {
        setNoInternet(true);
        setLatestVersion('Unreachable');
      }
    });

    return () => {
      unsub();
    };
  }, [refreshMetadata, contentRevision]);

  const handleDownloadAndInstall = async () => {
    if (isSyncing) {
      return;
    }
    const targetUrl = urlInput.trim();
    setServerUrl(targetUrl);
    setIsSyncing(true);
    setProgress(0);

    await appendLog(`Starting sync from ${targetUrl}...`, 'info');
    const result = await syncNow(targetUrl, pct => setProgress(pct));
    setIsSyncing(false);

    if (result.success) {
      setNoInternet(false);
      const now = new Date().toISOString();
      setLastSyncAt(now);
      await refreshMetadata();
      setHasUpdate(false);
      setLatestVersion(result.version || installedVersion);
      await appendLog(
        result.message || `Installed v${result.version}.`,
        'success',
      );
      Alert.alert(
        'Sync Complete',
        result.message || 'Content and images updated for offline playback.',
      );
    } else {
      await appendLog(result.error || 'Sync failed.', 'error');
      Alert.alert('Sync Failed', result.error || 'Unable to sync from URL.');
    }
  };

  const handleRollback = () => {
    Alert.alert(
      'Rollback Content',
      'Restore the previous content package backup?',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Restore Backup',
          style: 'destructive',
          onPress: async () => {
            const res = await rollbackContent(getRealm());
            if (res.success) {
              await refreshMetadata();
              await appendLog(
                `Rolled back to content v${res.version}.`,
                'success',
              );
            } else {
              await appendLog(res.error || 'Rollback failed.', 'error');
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.leftCol}>
        <View style={styles.card}>
          <View style={styles.statusRow}>
            <Text style={styles.cardHeading}>Synchronization Status</Text>
            <View
              style={[
                styles.badge,
                isOnline && !noInternet
                  ? styles.badgeOnline
                  : styles.badgeOffline,
              ]}>
              <Text style={styles.badgeText}>
                {!isOnline
                  ? 'OFFLINE'
                  : noInternet
                    ? 'WI-FI (NO INTERNET)'
                    : 'ONLINE'}
              </Text>
            </View>
          </View>

          <View style={styles.versionsGrid}>
            <View style={styles.versionBox}>
              <Text style={styles.versionLabel}>Installed Version</Text>
              <Text style={styles.versionValue}>
                {formatVersion(installedVersion)}
              </Text>
            </View>
            <View style={styles.versionBox}>
              <Text style={styles.versionLabel}>Latest Server Version</Text>
              <Text style={styles.versionValue}>
                {formatVersion(latestVersion)}
              </Text>
            </View>
          </View>

          <Text style={styles.fieldLabel}>Public / Local Sync Server URL</Text>
          <TextInput
            value={urlInput}
            onChangeText={setUrlInput}
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Paste public URL (e.g. https://xxx.ngrok-free.app)"
            placeholderTextColor={colors.textMuted}
          />

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, {width: `${progress}%`}]} />
          </View>
          <Text style={styles.progressLabel}>
            {isAutoSyncing
              ? 'Auto-syncing update from server...'
              : isSyncing
                ? `Syncing... ${progress}%`
                : `Progress: ${progress}%`}
          </Text>

          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.secondaryBtn}
              disabled={isSyncing}
              onPress={() => handleCheckUpdates()}>
              <Text style={styles.secondaryBtnText}>Check Updates</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.primaryBtn,
                isSyncing && styles.btnDisabled,
              ]}
              disabled={isSyncing}
              onPress={handleDownloadAndInstall}>
              <Text style={styles.primaryBtnText}>
                {hasUpdate ? 'Download & Install' : 'Sync Now'}
              </Text>
            </TouchableOpacity>
          </View>

          {backupExists ? (
            <TouchableOpacity
              style={styles.rollbackBtn}
              disabled={isSyncing}
              onPress={handleRollback}>
              <Text style={styles.rollbackText}>
                ↺ Rollback to Previous Version
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.rightCol}>
        <View style={styles.cardFlex}>
          <Text style={styles.cardHeading}>Sync Log (Last 10 Events)</Text>
          <FlatList
            data={logs}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.logList}
            ListEmptyComponent={
              <Text style={styles.emptyLog}>No sync events recorded yet.</Text>
            }
            renderItem={({item}) => (
              <View style={styles.logRow}>
                <Text style={styles.logTime}>{item.timestamp}</Text>
                <Text
                  style={[
                    styles.logMsg,
                    item.status === 'success' && {color: colors.success},
                    item.status === 'error' && {color: colors.error},
                  ]}>
                  {item.event}
                </Text>
              </View>
            )}
          />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
    flexDirection: 'row',
    padding: spacing.lg,
    gap: spacing.lg,
  },
  leftCol: {
    flex: 1.1,
  },
  rightCol: {
    flex: 0.9,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardFlex: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.lg,
    gap: spacing.md,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardHeading: {
    color: colors.accent,
    fontSize: typography.headingMD,
    fontWeight: typography.fontWeightBold,
  },
  badge: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
  },
  badgeOnline: {
    backgroundColor: 'rgba(34, 197, 94, 0.14)',
    borderColor: colors.success,
  },
  badgeOffline: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: colors.warning,
  },
  badgeText: {
    color: colors.text,
    fontSize: typography.label,
    fontWeight: typography.fontWeightBold,
  },
  versionsGrid: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  versionBox: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.md,
    gap: 4,
  },
  versionLabel: {
    color: colors.textMuted,
    fontSize: typography.caption,
  },
  versionValue: {
    color: colors.text,
    fontSize: typography.headingSM,
    fontWeight: typography.fontWeightBold,
  },
  fieldLabel: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    fontSize: typography.bodyMD,
  },
  progressTrack: {
    height: 12,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.accent,
  },
  progressLabel: {
    color: colors.textMuted,
    fontSize: typography.caption,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  secondaryBtn: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: colors.text,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightSemibold,
  },
  primaryBtn: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  rollbackBtn: {
    height: 44,
    borderRadius: 22,
    borderColor: colors.warning,
    borderWidth: 1,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rollbackText: {
    color: colors.warning,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  logList: {
    gap: spacing.sm,
  },
  emptyLog: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
  },
  logRow: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: 8,
    padding: spacing.sm,
    gap: 2,
  },
  logTime: {
    color: colors.textMuted,
    fontSize: typography.label,
  },
  logMsg: {
    color: colors.text,
    fontSize: typography.bodySM,
  },
});

export default SyncStatusScreen;
