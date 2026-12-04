import React, {useRef} from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {colors} from '../../theme/colors';
import {PingBeacon, useReduceMotion, useRiseIn} from '../../theme/motion';
import {spacing} from '../../theme/spacing';
import {typography} from '../../theme/typography';

const RAJALI_CREST = require('../../assets/ins-rajali.png');

export interface HeaderProps {
  locationTitle: string;
  isSyncing: boolean;
  onAdminLongPress?: () => void;
  showHomeButton?: boolean;
  onHomePress?: () => void;
}

const Header: React.FC<HeaderProps> = ({
  locationTitle,
  isSyncing,
  onAdminLongPress,
  showHomeButton = false,
  onHomePress,
}) => {
  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);
  const reduceMotion = useReduceMotion();
  const barEnter = useRiseIn({
    delay: 0,
    duration: 380,
    distance: -12,
    reduceMotion,
  });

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
    <Animated.View style={[styles.container, barEnter]}>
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
            TU 142M · WALKTHROUGH MUSEUM
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.centerSection}>
        <Text style={styles.locationTitle} numberOfLines={1}>
          {(locationTitle || '').toUpperCase()}
        </Text>
      </View>

      <View style={styles.rightSection}>
        {isSyncing ? (
          <PingBeacon color={colors.highlight} size={9} reduceMotion={reduceMotion} />
        ) : null}
        {showHomeButton && onHomePress ? (
          <TouchableOpacity
            onPress={onHomePress}
            activeOpacity={0.8}
            style={styles.homeBtn}
            accessibilityRole="button"
            accessibilityLabel="Return to museum home">
            <Text style={styles.homeBtnText}>⌂ HOME</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </Animated.View>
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
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.0,
  },
  centerSection: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  locationTitle: {
    color: colors.text,
    fontFamily: typography.fontSerif,
    fontSize: 17,
    fontWeight: '700',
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
  homeBtn: {
    backgroundColor: '#0B3D91',
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  homeBtnText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
});

export default Header;
