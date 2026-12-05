import React, {useCallback, useState} from 'react';
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {AdminStackParamList} from '../navigation/AdminNavigator';
import {getRealm} from '../services/db/realmConfig';
import {
  getContentVersion,
  getDeviceConfig,
  getLocations,
  resetAndReseedDatabase,
  setDeviceConfig,
} from '../services/db/realmQueries';
import {Location} from '../store/contentStore';
import {formatVersion} from '../services/sync/onlineSyncService';
import {
  DEFAULT_ADMIN_PIN,
  sanitizeAdminPinInput,
  useSettingsStore,
} from '../store/settingsStore';
import {useTtsStore} from '../store/ttsStore';
import {
  FREE_INDIAN_MALE_VOICES,
  resolveSelectedIndianVoiceId,
} from '../services/tts/narrationConfig';
import {
  TtsEngineInfo,
  TtsVoiceInfo,
  ttsService,
} from '../services/tts/ttsService';
import {colors, getLocationColor} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<AdminStackParamList, 'KioskInfo'>;

function dedupeEnglishVoices(voices: TtsVoiceInfo[]): TtsVoiceInfo[] {
  const seen = new Set<string>();
  const unique: TtsVoiceInfo[] = [];
  for (const v of voices) {
    if (v.notInstalled || !(v.language || '').toLowerCase().startsWith('en')) {
      continue;
    }
    const key = `${v.id || ''}::${(v.language || '').toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(v);
    if (unique.length >= 12) {
      break;
    }
  }
  return unique;
}

const KioskInfoScreen: React.FC<Props> = () => {
  const assignedLocation = useSettingsStore(state => state.assignedLocation);
  const deviceName = useSettingsStore(state => state.deviceName);
  const kioskMode = useSettingsStore(state => state.kioskMode);
  const adminPin = useSettingsStore(state => state.adminPin);
  const voiceoverEffectsEnabled = useSettingsStore(
    state => state.voiceoverEffectsEnabled,
  );
  const sentencePauseMs = useSettingsStore(state => state.sentencePauseMs);
  const idleTimeoutMinutes = useSettingsStore(
    state => state.idleTimeoutMinutes,
  );
  const voicePreference = useSettingsStore(state => state.voicePreference);
  const speechRate = useTtsStore(state => state.speechRate);
  const setAssignedLocation = useSettingsStore(
    state => state.setAssignedLocation,
  );
  const setDeviceNameStore = useSettingsStore(state => state.setDeviceName);
  const setKioskModeStore = useSettingsStore(state => state.setKioskMode);
  const setAdminPinStore = useSettingsStore(state => state.setAdminPin);
  const resetAdminPin = useSettingsStore(state => state.resetAdminPin);
  const setVoiceoverEffectsEnabled = useSettingsStore(
    state => state.setVoiceoverEffectsEnabled,
  );
  const setSentencePauseMs = useSettingsStore(
    state => state.setSentencePauseMs,
  );
  const setIdleTimeoutMinutes = useSettingsStore(
    state => state.setIdleTimeoutMinutes,
  );
  const setVoicePreference = useSettingsStore(
    state => state.setVoicePreference,
  );
  const resetSettings = useSettingsStore(state => state.resetSettings);

  const [locations, setLocations] = useState<Location[]>([]);
  const [deviceNameInput, setDeviceNameInput] = useState(deviceName);
  const [pinInput, setPinInput] = useState('');
  const [contentVersion, setContentVersion] = useState('1.0.0');
  const [lastUpdated, setLastUpdated] = useState('N/A');
  const [realmPath, setRealmPath] = useState('');
  const [installedVoices, setInstalledVoices] = useState<TtsVoiceInfo[]>([]);
  const [ttsEngines, setTtsEngines] = useState<TtsEngineInfo[]>([]);
  const [activeVoiceLabel, setActiveVoiceLabel] = useState(
    ttsService.getActiveVoiceLabel(),
  );
  const [packDownloadPct, setPackDownloadPct] = useState<number | null>(null);
  const [offlinePackCount, setOfflinePackCount] = useState<number>(0);

  const serverUrl = useSettingsStore(state => state.serverUrl);
  const selectedNeuralVoiceId = resolveSelectedIndianVoiceId(voicePreference);

  const loadInfo = useCallback(() => {
    setLocations(getLocations());
    const cfg = getDeviceConfig();
    if (cfg) {
      setAssignedLocation(cfg.assignedLocation);
      if (cfg.deviceName) {
        setDeviceNameInput(cfg.deviceName);
        setDeviceNameStore(cfg.deviceName);
      }
      setKioskModeStore(cfg.kioskMode);
    }
    const ver = getContentVersion();
    if (ver) {
      setContentVersion(ver.version);
      setLastUpdated(ver.appliedAt);
    }
    try {
      setRealmPath(getRealm().path);
    } catch {
      setRealmPath('Not initialized');
    }
    ttsService
      .init()
      .then(async () => {
        const [voices, engines, active] = await Promise.all([
          ttsService.getVoicesDetailed(),
          ttsService.getEngines(),
          ttsService.applyVoiceSettings('en'),
        ]);
        setInstalledVoices(dedupeEnglishVoices(voices));
        setTtsEngines(engines);
        setActiveVoiceLabel(active);
        const cnt = await ttsService.getOfflineVoicePackCount(selectedNeuralVoiceId);
        setOfflinePackCount(cnt);
      })
      .catch(() => undefined);
  }, [selectedNeuralVoiceId, setAssignedLocation, setDeviceNameStore, setKioskModeStore]);

  const handleSelectVoicePref = async (pref: string) => {
    setVoicePreference(pref);
    const label = await ttsService.applyVoiceSettings('en');
    setActiveVoiceLabel(label);
    const nextId = resolveSelectedIndianVoiceId(pref);
    const cnt = await ttsService.getOfflineVoicePackCount(nextId);
    setOfflinePackCount(cnt);

    // Automatically download free offline clips when switching to a neural profile
    // that isn't cached yet on this device, so selecting it changes playback immediately.
    if (pref.startsWith('neural:') && cnt === 0 && packDownloadPct === null) {
      setPackDownloadPct(0);
      const res = await ttsService.downloadIndianVoicePack(
        nextId,
        serverUrl,
        pct => setPackDownloadPct(pct),
      );
      setPackDownloadPct(null);
      if (res.success && res.clipCount > 0) {
        setOfflinePackCount(res.clipCount);
        const refreshed = await ttsService.applyVoiceSettings('en');
        setActiveVoiceLabel(refreshed);
      }
    }
  };

  const handleDownloadSelectedEnInVoicePack = async () => {
    if (packDownloadPct !== null) {
      return;
    }
    setPackDownloadPct(0);
    const res = await ttsService.downloadIndianVoicePack(
      selectedNeuralVoiceId,
      serverUrl,
      pct => setPackDownloadPct(pct),
    );
    setPackDownloadPct(null);
    if (res.success) {
      setOfflinePackCount(res.clipCount);
      const label = await ttsService.applyVoiceSettings('en');
      setActiveVoiceLabel(label);
      Alert.alert(
        'Voice Pack Ready Offline',
        `Downloaded ${res.clipCount} offline narration clips for ${selectedNeuralVoiceId}.`,
      );
    } else {
      Alert.alert(
        'Download Failed',
        res.error || 'Could not reach server to download the en-IN voice pack.',
      );
    }
  };

  const handleDownloadIndianVoice = async () => {
    const opened = await ttsService.openVoiceDownloadInstaller();
    if (!opened) {
      Alert.alert(
        'Install Indian Female Voice',
        'Open Android Settings → Accessibility / System → Text-to-speech output → Preferred engine: Speech Recognition & Synthesis by Google → Install voice data → English (India). Would you like to open Google Speech Services page?',
        [
          {text: 'Cancel', style: 'cancel'},
          {
            text: 'Open Play Store',
            onPress: () =>
              Linking.openURL(
                'https://play.google.com/store/apps/details?id=com.google.android.tts',
              ).catch(() => undefined),
          },
        ],
      );
    }
  };

  const handleUseGoogleEngine = async () => {
    const googleEngine = ttsEngines.find(e =>
      (e.name || '').toLowerCase().includes('google'),
    );
    if (!googleEngine) {
      handleDownloadIndianVoice();
      return;
    }
    const ok = await ttsService.setDefaultEngine(googleEngine.name);
    if (ok) {
      const [voices, active] = await Promise.all([
        ttsService.getVoicesDetailed(),
        ttsService.applyVoiceSettings('en'),
      ]);
      setInstalledVoices(dedupeEnglishVoices(voices));
      setActiveVoiceLabel(active);
      Alert.alert('Engine Switched', `Now using ${googleEngine.label}.`);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadInfo();
    }, [loadInfo]),
  );

  const handleAssignLocation = (locId: string) => {
    setAssignedLocation(locId);
    setDeviceConfig(locId, deviceNameInput.trim() || deviceName, kioskMode);
  };

  const handleSaveDeviceName = () => {
    const clean = deviceNameInput.trim() || 'Kiosk-Station-01';
    setDeviceNameStore(clean);
    setDeviceConfig(assignedLocation, clean, kioskMode);
    Alert.alert('Saved', `Device name updated to "${clean}".`);
  };

  const handleToggleKiosk = (value: boolean) => {
    setKioskModeStore(value);
    setDeviceConfig(
      assignedLocation,
      deviceNameInput.trim() || deviceName,
      value,
    );
  };

  const handleResetDefaults = () => {
    Alert.alert(
      'Reset to Defaults',
      'This will clear all custom Realm edits and re-seed the default museum exhibits. Continue?',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Reset Database',
          style: 'destructive',
          onPress: () => {
            resetAndReseedDatabase();
            resetSettings();
            setPinInput('');
            loadInfo();
            Alert.alert(
              'Reset Complete',
              'Database and station settings restored to factory defaults.',
            );
          },
        },
      ],
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.columns}>
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Tablet Assignment & Identity</Text>

          <Text style={styles.fieldLabel}>Assigned Aircraft Location</Text>
          <View style={styles.locationGrid}>
            {locations.map(loc => {
              const active = loc._id === assignedLocation;
              return (
                <TouchableOpacity
                  key={loc._id}
                  style={[
                    styles.locChip,
                    active && {
                      borderColor: getLocationColor(loc._id),
                      backgroundColor: 'rgba(30, 144, 255, 0.18)',
                    },
                  ]}
                  onPress={() => handleAssignLocation(loc._id)}>
                  <Text style={styles.locChipText}>{loc.title}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Device Name</Text>
          <View style={styles.nameRow}>
            <TextInput
              value={deviceNameInput}
              onChangeText={setDeviceNameInput}
              style={styles.input}
              placeholder="e.g. Kiosk-Cockpit-01"
              placeholderTextColor={colors.textMuted}
            />
            <TouchableOpacity
              style={styles.saveBtn}
              onPress={handleSaveDeviceName}>
              <Text style={styles.saveBtnText}>Save</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchInfo}>
              <Text style={styles.fieldLabel}>Kiosk Mode</Text>
              <Text style={styles.subText}>
                Restricts navigation for unattended museum display stations.
              </Text>
            </View>
            <Switch
              value={kioskMode}
              onValueChange={handleToggleKiosk}
              trackColor={{false: colors.border, true: colors.accent}}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchInfo}>
              <Text style={styles.fieldLabel}>Voiceover Jet Effects (HUD)</Text>
              <Text style={styles.subText}>
                Radar sonar ping, engine afterburner glow, and equalizer bars during narration.
              </Text>
            </View>
            <Switch
              value={voiceoverEffectsEnabled}
              onValueChange={setVoiceoverEffectsEnabled}
              trackColor={{false: colors.border, true: colors.accent}}
              thumbColor="#FFFFFF"
            />
          </View>

          <Text style={styles.fieldLabel}>Voiceover Speech Speed</Text>
          <View style={styles.locationGrid}>
            {[
              {label: 'Slow (0.38x)', rate: 0.38},
              {label: 'Normal (0.45x)', rate: 0.45},
              {label: 'Mild Normal (0.50x)', rate: 0.50},
              {label: 'Mild Speed (0.55x)', rate: 0.55},
              {label: 'Fast (0.65x)', rate: 0.65},
            ].map(opt => {
              const active = Math.abs(speechRate - opt.rate) < 0.015;
              return (
                <TouchableOpacity
                  key={opt.label}
                  style={[
                    styles.locChip,
                    active && {
                      borderColor: colors.accent,
                      backgroundColor: 'rgba(30, 144, 255, 0.22)',
                    },
                  ]}
                  onPress={() => ttsService.setRate(opt.rate)}>
                  <Text style={styles.locChipText}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Pause Between Sentences (Voiceover)</Text>
          <View style={styles.locationGrid}>
            {[
              {label: 'Instant (0s)', ms: 0},
              {label: 'Natural (0.03s)', ms: 30},
              {label: '0.25s', ms: 250},
              {label: '0.5s', ms: 500},
              {label: '1s', ms: 1000},
              {label: '2s', ms: 2000},
            ].map(opt => {
              const active = sentencePauseMs === opt.ms;
              return (
                <TouchableOpacity
                  key={opt.label}
                  style={[
                    styles.locChip,
                    active && {
                      borderColor: colors.highlight,
                      backgroundColor: 'rgba(255, 179, 0, 0.2)',
                    },
                  ]}
                  onPress={() => setSentencePauseMs(opt.ms)}>
                  <Text style={styles.locChipText}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>
            Narrator Voice · Neerja (en-IN Free Default)
          </Text>
          <Text style={styles.subText}>
            Active: {activeVoiceLabel}
            {offlinePackCount > 0 ? ` · ${offlinePackCount} clips cached offline` : ''}
          </Text>
          <View style={styles.locationGrid}>
            {[
              ...FREE_INDIAN_MALE_VOICES.map(v => ({
                label: v.label,
                pref: v.prefKey,
              })),
              {label: 'System Default TTS', pref: 'system_default'},
            ].map(opt => {
              const active = voicePreference === opt.pref;
              return (
                <TouchableOpacity
                  key={opt.pref}
                  style={[
                    styles.locChip,
                    active && {
                      borderColor: colors.highlight,
                      backgroundColor: 'rgba(217, 119, 6, 0.16)',
                    },
                  ]}
                  onPress={() => handleSelectVoicePref(opt.pref)}>
                  <Text style={styles.locChipText}>
                    {active ? '✓ ' : ''}
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {installedVoices.length > 0 ? (
            <>
              <Text style={styles.subText}>
                Android System Fallback Voices (tap to override):
              </Text>
              <View style={styles.locationGrid}>
                {installedVoices.map((v, idx) => {
                  const prefKey = `voice:${v.id}`;
                  const active = voicePreference === prefKey;
                  return (
                    <TouchableOpacity
                      key={`${v.id}_${v.language}_${idx}`}
                      style={[
                        styles.locChip,
                        active && {
                          borderColor: colors.accent,
                          backgroundColor: 'rgba(30, 144, 255, 0.22)',
                        },
                      ]}
                      onPress={() => handleSelectVoicePref(prefKey)}>
                      <Text style={styles.locChipText}>
                        {v.language} · {v.name || v.id}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : null}

          <View style={styles.locationGrid}>
            <TouchableOpacity
              style={styles.locChip}
              onPress={() => ttsService.previewIndianVoice()}>
              <Text style={styles.locChipText}>▶ Test Voice Sample</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.locChip,
                {borderColor: colors.accent, backgroundColor: 'rgba(11, 61, 145, 0.12)'},
              ]}
              disabled={packDownloadPct !== null}
              onPress={handleDownloadSelectedEnInVoicePack}>
              <Text style={styles.locChipText}>
                {packDownloadPct !== null
                  ? `⬇ Downloading (${packDownloadPct}%)...`
                  : `⬇ Download ${selectedNeuralVoiceId.replace(/^en-(?:IN|US)-|Neural$/g, '')} Offline Pack`}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.locChip}
              onPress={handleDownloadIndianVoice}>
              <Text style={styles.locChipText}>
                📱 Android System Voice Data (en-US / en-IN)
              </Text>
            </TouchableOpacity>
            {ttsEngines.some(e =>
              (e.name || '').toLowerCase().includes('google'),
            ) ? (
              <TouchableOpacity
                style={styles.locChip}
                onPress={handleUseGoogleEngine}>
                <Text style={styles.locChipText}>⚡ Use Google TTS</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <Text style={styles.fieldLabel}>
            Idle Auto-Return Screen (Before Homepage)
          </Text>
          <View style={styles.locationGrid}>
            {[
              {label: '1 Min', mins: 1},
              {label: '2 Mins', mins: 2},
              {label: '5 Mins', mins: 5},
              {label: '15 Mins', mins: 15},
              {label: '30 Mins', mins: 30},
              {label: '60 Mins', mins: 60},
            ].map(opt => {
              const active = idleTimeoutMinutes === opt.mins;
              return (
                <TouchableOpacity
                  key={opt.label}
                  style={[
                    styles.locChip,
                    active && {
                      borderColor: colors.accent,
                      backgroundColor: 'rgba(11, 61, 145, 0.16)',
                    },
                  ]}
                  onPress={() => setIdleTimeoutMinutes(opt.mins)}>
                  <Text style={styles.locChipText}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Offline Admin PIN</Text>
          <Text style={styles.subText}>
            {adminPin && adminPin !== DEFAULT_ADMIN_PIN
              ? 'Custom PIN is active (hidden). Enter a new 4–12 digit PIN to change it or reset to default.'
              : 'Factory default PIN is active (hidden). Enter a new 4–12 digit PIN to customize it.'}
          </Text>
          <View style={styles.nameRow}>
            <TextInput
              value={pinInput}
              onChangeText={val => setPinInput(val.replace(/\D+/g, '').slice(0, 12))}
              style={styles.input}
              keyboardType="numeric"
              secureTextEntry={true}
              maxLength={12}
              placeholder="Enter new PIN (4–12 digits)"
              placeholderTextColor={colors.textMuted}
            />
            <TouchableOpacity
              style={styles.saveBtn}
              onPress={() => {
                const clean = sanitizeAdminPinInput(pinInput);
                if (!clean) {
                  Alert.alert(
                    'Invalid PIN',
                    'PIN must be 4 to 12 digits (numbers only).',
                  );
                  return;
                }
                setAdminPinStore(clean);
                setPinInput('');
                Alert.alert('Saved', 'Offline Admin PIN updated.');
              }}>
              <Text style={styles.saveBtnText}>Save PIN</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, styles.pinResetInlineBtn]}
              onPress={() => {
                Alert.alert(
                  'Reset Admin PIN',
                  'Restore Offline Admin PIN to the factory default?',
                  [
                    {text: 'Cancel', style: 'cancel'},
                    {
                      text: 'Reset PIN',
                      style: 'destructive',
                      onPress: () => {
                        resetAdminPin();
                        setPinInput('');
                        Alert.alert(
                          'PIN Reset',
                          'Offline Admin PIN restored to factory default.',
                        );
                      },
                    },
                  ],
                );
              }}>
              <Text style={styles.pinResetInlineBtnText}>Reset PIN</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardHeading}>System Diagnostics</Text>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Assigned Station ID</Text>
            <Text style={styles.infoValue}>{assignedLocation}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Device Name</Text>
            <Text style={styles.infoValue}>{deviceName}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Content Version</Text>
            <Text style={styles.infoValue}>{formatVersion(contentVersion)}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Last Updated</Text>
            <Text style={styles.infoValue}>{lastUpdated}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Realm Database Path</Text>
            <Text style={styles.infoValueSmall} selectable={true}>
              {realmPath}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.resetBtn}
            onPress={handleResetDefaults}>
            <Text style={styles.resetBtnText}>Reset to Defaults</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: 'transparent',
    padding: spacing.lg,
  },
  columns: {
    flexDirection: 'row',
    gap: spacing.lg,
    alignItems: 'flex-start',
  },
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardHeading: {
    color: colors.accent,
    fontSize: typography.headingMD,
    fontWeight: typography.fontWeightBold,
  },
  fieldLabel: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  subText: {
    color: colors.textMuted,
    fontSize: typography.caption,
  },
  locationGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  locChip: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  locChipText: {
    color: colors.text,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightSemibold,
  },
  nameRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    height: 46,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    color: colors.text,
    fontSize: typography.bodyMD,
  },
  saveBtn: {
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  pinResetInlineBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: colors.error,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
  },
  pinResetInlineBtnText: {
    color: colors.error,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: spacing.md,
    gap: spacing.md,
  },
  switchInfo: {
    flex: 1,
    gap: 2,
  },
  infoRow: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: spacing.md,
    gap: 4,
  },
  infoLabel: {
    color: colors.textMuted,
    fontSize: typography.caption,
  },
  infoValue: {
    color: colors.text,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightSemibold,
  },
  infoValueSmall: {
    color: colors.text,
    fontSize: typography.caption,
  },
  resetBtn: {
    height: 46,
    borderRadius: 23,
    borderColor: colors.error,
    borderWidth: 1,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  resetBtnText: {
    color: colors.error,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
});

export default KioskInfoScreen;
