import React, {useEffect, useRef} from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {colors} from '../../theme/colors';
import {typography} from '../../theme/typography';
import {spacing} from '../../theme/spacing';

const RAJALI_CREST = require('../../assets/crest_312.png');

export interface HeaderProps {
  locationTitle: string;
  isSyncing: boolean;
  onHomePress?: () => void;
  onAdminLongPress?: () => void;
}

const Header: React.FC<HeaderProps> = ({
  locationTitle,
  isSyncing,
  onHomePress,
  onAdminLongPress,
}) => {
  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);
  const syncDotAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!isSyncing) {
      syncDotAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(syncDotAnim, {
          toValue: 0.2,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.timing(syncDotAnim, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [isSyncing, syncDotAnim]);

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
          style={styles.brandRow}
          accessibilityRole="button"
          accessibilityLabel="Navy Aircraft Museum branding. Long press or tap 5 times for admin access.">
          <Image
            source={RAJALI_CREST}
            style={styles.brandLogo}
            resizeMode="contain"
          />
          <Text style={styles.brandText} numberOfLines={1}>
            INS RAJALI · NAVY MUSEUM
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.centerSection}>
        <Text style={styles.locationTitle} numberOfLines={1}>
          {locationTitle}
        </Text>
      </View>

      <View style={styles.rightSection}>
        {isSyncing ? (
          <Animated.View style={[styles.syncDot, {opacity: syncDotAnim}]} />
        ) : null}

        {onHomePress ? (
          <TouchableOpacity
            onPress={onHomePress}
            activeOpacity={0.75}
            style={styles.homeButton}
            accessibilityRole="button"
            accessibilityLabel="Return to Navy Rajali home screen">
            <Text style={styles.homeText}>← Home</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 48,
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(11, 31, 58, 0.14)',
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
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandLogo: {
    width: 30,
    height: 30,
  },
  brandText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.6,
  },
  centerSection: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  locationTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  rightSection: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  syncDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.highlight,
    marginRight: 4,
  },
  homeButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  homeText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: typography.fontWeightSemibold,
  },
});

export default Header;
