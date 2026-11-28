import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {colors} from '../../theme/colors';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

export interface HeaderProps {
  locationTitle: string;
  language: string;
  onLanguagePress: () => void;
  isSyncing: boolean;
  isOnline: boolean;
  onGuidancePress?: () => void;
  onHomePress?: () => void;
  onAdminLongPress?: () => void;
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'EN',
  hi: 'HI',
  ar: 'AR',
  fr: 'FR',
  de: 'DE',
  ja: 'JA',
};

const Header: React.FC<HeaderProps> = ({
  locationTitle,
  language,
  onLanguagePress,
  isSyncing,
  isOnline,
  onGuidancePress,
  onHomePress,
  onAdminLongPress,
}) => {
  const langLabel = LANGUAGE_LABELS[language] || language.toUpperCase();
  const tapCountRef = React.useRef(0);
  const lastTapRef = React.useRef(0);

  const handleBrandTap = () => {
    if (!onAdminLongPress) {
      return;
    }
    const now = Date.now();
    if (now - lastTapRef.current < 800) {
      tapCountRef.current += 1;
    } else {
      tapCountRef.current = 1;
    }
    lastTapRef.current = now;
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      onAdminLongPress();
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.leftSection}>
        <TouchableOpacity
          onPress={handleBrandTap}
          onLongPress={onAdminLongPress}
          delayLongPress={1000}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Navy Aircraft Museum branding. Long press or tap 5 times for admin access.">
          <Text style={styles.brandText} numberOfLines={1}>
            ⚓ INS RAJALI · NAVY MUSEUM
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.centerSection}>
        <Text style={styles.locationTitle} numberOfLines={1}>
          {locationTitle}
        </Text>
      </View>

      <View style={styles.rightSection}>
        {onHomePress ? (
          <TouchableOpacity
            style={styles.languagePill}
            onPress={onHomePress}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Return to Navy Rajali home screen">
            <Text style={styles.languageText}>🏠 Home</Text>
          </TouchableOpacity>
        ) : null}

        {onGuidancePress ? (
          <TouchableOpacity
            style={styles.guidancePill}
            onPress={onGuidancePress}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Open spoken directional guidance">
            <Text style={styles.guidanceText}>🧭 Guide</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={styles.languagePill}
          onPress={onLanguagePress}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={`Select language, current ${langLabel}`}>
          <Text style={styles.languageText}>{langLabel} ▾</Text>
        </TouchableOpacity>

        <View
          style={[
            styles.statusBadge,
            isOnline ? styles.statusOnline : styles.statusOffline,
          ]}>
          <View
            style={[
              styles.statusDot,
              {backgroundColor: isOnline ? colors.success : colors.warning},
            ]}
          />
          <Text style={styles.statusText}>
            {isOnline ? 'ONLINE' : 'OFFLINE'}
          </Text>
        </View>

        {isSyncing ? (
          <View style={styles.syncIndicator}>
            <ActivityIndicator size="small" color={colors.accent} />
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 56,
    width: '100%',
    backgroundColor: colors.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
  },
  leftSection: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  brandText: {
    color: colors.accent,
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 0.8,
  },
  centerSection: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  locationTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: typography.fontWeightBold,
    textAlign: 'center',
  },
  rightSection: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  guidancePill: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 34,
    justifyContent: 'center',
  },
  guidanceText: {
    color: colors.accentGlow,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightSemibold,
  },
  languagePill: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 34,
    justifyContent: 'center',
  },
  languageText: {
    color: colors.text,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightSemibold,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    gap: 6,
    minHeight: 34,
  },
  statusOnline: {
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  statusOffline: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    color: colors.text,
    fontSize: typography.label,
    fontWeight: typography.fontWeightSemibold,
  },
  syncIndicator: {
    marginLeft: spacing.xs,
  },
});

export default Header;
