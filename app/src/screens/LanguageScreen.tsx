import React, {useEffect, useState} from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {StackScreenProps} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import {useSettingsStore} from '../store/settingsStore';
import {ttsService} from '../services/tts/ttsService';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Language'>;

interface LanguageOption {
  code: string;
  flag: string;
  name: string;
}

const LANGUAGES: LanguageOption[] = [
  {code: 'en', flag: '🇬🇧', name: 'English'},
  {code: 'hi', flag: '🇮🇳', name: 'Hindi'},
  {code: 'ar', flag: '🇸🇦', name: 'Arabic'},
  {code: 'fr', flag: '🇫🇷', name: 'French'},
  {code: 'de', flag: '🇩🇪', name: 'German'},
  {code: 'ja', flag: '🇯🇵', name: 'Japanese'},
];

const LanguageScreen: React.FC<Props> = ({navigation}) => {
  const currentLanguage = useSettingsStore(state => state.language);
  const setLanguage = useSettingsStore(state => state.setLanguage);

  const [selectedLang, setSelectedLang] = useState(currentLanguage);
  const [voiceInstalled, setVoiceInstalled] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const checkVoice = async () => {
      const available = await ttsService.isLanguageAvailableOffline(selectedLang);
      if (active) {
        setVoiceInstalled(available);
      }
    };
    checkVoice();
    return () => {
      active = false;
    };
  }, [selectedLang]);

  const handleSave = () => {
    setLanguage(selectedLang);
    navigation.goBack();
  };

  return (
    <View style={styles.overlay}>
      <View style={styles.card}>
        <Text style={styles.title}>Select Narration & Display Language</Text>

        <View style={styles.grid}>
          {LANGUAGES.map(item => {
            const isSelected = selectedLang === item.code;
            return (
              <TouchableOpacity
                key={item.code}
                style={[styles.tile, isSelected && styles.tileActive]}
                onPress={() => setSelectedLang(item.code)}
                activeOpacity={0.8}>
                <Text style={styles.flag}>{item.flag}</Text>
                <Text style={styles.langName}>{item.name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {voiceInstalled === false ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>
              Offline TTS voice pack for "{selectedLang.toUpperCase()}" was not
              detected on this tablet. Install the offline language pack in
              Android Text-to-Speech Settings for offline spoken audio.
            </Text>
          </View>
        ) : null}

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={() => navigation.goBack()}
            activeOpacity={0.8}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.saveBtn}
            onPress={handleSave}
            activeOpacity={0.8}>
            <Text style={styles.saveText}>Save Language</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 16, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: 600,
    maxWidth: '92%',
    minHeight: 400,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.lg,
    justifyContent: 'space-between',
  },
  title: {
    color: colors.text,
    fontSize: typography.headingMD,
    fontWeight: typography.fontWeightBold,
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.md,
    marginVertical: spacing.md,
  },
  tile: {
    width: 120,
    height: 80,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  tileActive: {
    borderColor: colors.accent,
    borderWidth: 2.5,
    backgroundColor: 'rgba(30, 144, 255, 0.16)',
  },
  flag: {
    fontSize: 26,
  },
  langName: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  noticeBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: colors.warning,
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  noticeText: {
    color: colors.warning,
    fontSize: typography.caption,
    textAlign: 'center',
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
  },
  cancelBtn: {
    minWidth: 120,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  cancelText: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightSemibold,
  },
  saveBtn: {
    minWidth: 150,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  saveText: {
    color: '#FFFFFF',
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
});

export default LanguageScreen;
