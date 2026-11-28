import React, {useState} from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {StackScreenProps} from '@react-navigation/stack';
import {AdminStackParamList} from '../navigation/AdminNavigator';
import {validatePackageFile} from '../services/sync/packageValidator';
import {
  importPackage,
  pickPackageFile,
} from '../services/sync/usbImportService';
import {useSettingsStore} from '../store/settingsStore';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<AdminStackParamList, 'UsbImport'>;

const UsbImportScreen: React.FC<Props> = () => {
  const setLastSyncAt = useSettingsStore(state => state.setLastSyncAt);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [validationStatus, setValidationStatus] = useState<
    'none' | 'valid' | 'invalid'
  >('none');
  const [validationMessage, setValidationMessage] = useState<string>('');
  const [detectedVersion, setDetectedVersion] = useState<string | undefined>(
    undefined,
  );
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState(0);
  const [installResult, setInstallResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  const handlePickFile = async () => {
    setInstallResult(null);
    setProgress(0);
    try {
      const path = await pickPackageFile();
      if (!path) {
        return;
      }
      setSelectedPath(path);
      const check = await validatePackageFile(path);
      if (check.valid) {
        setValidationStatus('valid');
        setDetectedVersion(check.version);
        setValidationMessage(
          `Package verified (Version v${check.version}). Ready to install.`,
        );
      } else {
        setValidationStatus('invalid');
        setDetectedVersion(undefined);
        setValidationMessage(check.error || 'Package validation failed.');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to pick package file.';
      setValidationStatus('invalid');
      setValidationMessage(msg);
    }
  };

  const handleInstall = async () => {
    if (!selectedPath || validationStatus !== 'valid' || installing) {
      return;
    }
    setInstalling(true);
    setProgress(0);
    setInstallResult(null);

    const res = await importPackage(selectedPath, pct => setProgress(pct));
    setInstalling(false);

    if (res.success) {
      setLastSyncAt(new Date().toISOString());
      setInstallResult({
        success: true,
        message: `Successfully installed museum content package v${res.version || detectedVersion || '1.0.0'}.`,
      });
    } else {
      setInstallResult({
        success: false,
        message: res.error || 'Installation failed. Previous content preserved.',
      });
    }
  };

  const fileName = selectedPath
    ? selectedPath.split('/').pop() || selectedPath
    : 'No package selected';

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>Offline USB / Local Storage Update</Text>
        <Text style={styles.instructions}>
          1. Insert a USB drive containing the museum content package (.json
          manifest or extracted bundle) or place it in tablet local storage.
          {'\n'}
          2. Tap "Pick File" to select and verify package integrity before
          installing.{'\n'}
          3. Existing content is automatically backed up prior to installation.
        </Text>

        <View style={styles.fileBox}>
          <View style={styles.fileInfo}>
            <Text style={styles.fileLabel}>Selected Package</Text>
            <Text style={styles.fileName} numberOfLines={1}>
              {fileName}
            </Text>
          </View>

          {validationStatus !== 'none' ? (
            <View
              style={[
                styles.validationBadge,
                validationStatus === 'valid'
                  ? styles.badgeValid
                  : styles.badgeInvalid,
              ]}>
              <Text style={styles.validationBadgeText}>
                {validationStatus === 'valid' ? 'Valid ✓' : 'Invalid ✗'}
              </Text>
            </View>
          ) : null}
        </View>

        {validationMessage ? (
          <Text
            style={[
              styles.validationMsg,
              validationStatus === 'invalid' && {color: colors.error},
              validationStatus === 'valid' && {color: colors.success},
            ]}>
            {validationMessage}
          </Text>
        ) : null}

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, {width: `${progress}%`}]} />
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.pickBtn}
            disabled={installing}
            onPress={handlePickFile}>
            <Text style={styles.pickBtnText}>🔌 Pick File</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.installBtn,
              (validationStatus !== 'valid' || installing) &&
                styles.btnDisabled,
            ]}
            disabled={validationStatus !== 'valid' || installing}
            onPress={handleInstall}>
            <Text style={styles.installBtnText}>
              {installing ? `Installing (${progress}%)...` : 'Install Package'}
            </Text>
          </TouchableOpacity>
        </View>

        {installResult ? (
          <View
            style={[
              styles.resultBanner,
              installResult.success ? styles.resultSuccess : styles.resultError,
            ]}>
            <Text style={styles.resultText}>{installResult.message}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: 720,
    maxWidth: '94%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    color: colors.accent,
    fontSize: typography.headingMD,
    fontWeight: typography.fontWeightBold,
  },
  instructions: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
    lineHeight: 22,
  },
  fileBox: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  fileInfo: {
    flex: 1,
    gap: 4,
  },
  fileLabel: {
    color: colors.textMuted,
    fontSize: typography.caption,
  },
  fileName: {
    color: colors.text,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightSemibold,
  },
  validationBadge: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
  },
  badgeValid: {
    backgroundColor: 'rgba(34, 197, 94, 0.16)',
    borderColor: colors.success,
  },
  badgeInvalid: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderColor: colors.error,
  },
  validationBadgeText: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightBold,
  },
  validationMsg: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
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
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  pickBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickBtnText: {
    color: colors.text,
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  installBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  installBtnText: {
    color: '#FFFFFF',
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  resultBanner: {
    borderRadius: 10,
    padding: spacing.md,
    borderWidth: 1,
  },
  resultSuccess: {
    backgroundColor: 'rgba(34, 197, 94, 0.14)',
    borderColor: colors.success,
  },
  resultError: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: colors.error,
  },
  resultText: {
    color: colors.text,
    fontSize: typography.bodyMD,
    textAlign: 'center',
  },
});

export default UsbImportScreen;
