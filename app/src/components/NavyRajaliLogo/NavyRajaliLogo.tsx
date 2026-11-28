import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import Svg, {Circle, G, Path} from 'react-native-svg';
import {colors} from '../../theme/colors';
import {typography} from '../../theme/typography';

export interface NavyRajaliLogoProps {
  size?: 'large' | 'compact';
}

const NavyRajaliLogo: React.FC<NavyRajaliLogoProps> = ({size = 'large'}) => {
  const isLarge = size === 'large';
  const svgDim = isLarge ? 156 : 72;

  return (
    <View style={styles.container}>
      <Svg width={svgDim} height={svgDim} viewBox="0 0 160 160">
        {/* Outer Naval Crest Ring */}
        <Circle
          cx="80"
          cy="80"
          r="74"
          fill="#FFFFFF"
          stroke="#0B3D91"
          strokeWidth="5"
        />
        <Circle
          cx="80"
          cy="80"
          r="66"
          fill="#F2F6FC"
          stroke="#D97706"
          strokeWidth="2.5"
        />

        {/* Naval Wings */}
        <G fill="#D97706">
          <Path d="M 24 84 Q 44 74 64 82 L 60 90 Q 42 86 24 92 Z" />
          <Path d="M 28 96 Q 46 90 62 94 L 58 100 Q 44 98 30 102 Z" />
          <Path d="M 136 84 Q 116 74 96 82 L 100 90 Q 118 86 136 92 Z" />
          <Path d="M 132 96 Q 114 90 98 94 L 102 100 Q 116 98 130 102 Z" />
        </G>

        {/* Anchor */}
        <Path
          d="M 80 34 L 80 124 M 66 48 L 94 48 M 56 106 C 60 122, 100 122, 104 106"
          fill="none"
          stroke="#0B3D91"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <Circle cx="80" cy="30" r="6" fill="none" stroke="#0B3D91" strokeWidth="3.5" />

        {/* 4-Engine Jet Emblem */}
        <Path
          d="M 80 42 L 85 62 L 118 84 L 118 90 L 85 84 L 84 106 L 96 116 L 96 120 L 80 116 L 64 120 L 64 116 L 76 106 L 75 84 L 42 90 L 42 84 L 75 62 Z"
          fill="#0B3D91"
        />
      </Svg>

      <Text style={[styles.stationTag, !isLarge && styles.stationTagCompact]}>
        INDIAN NAVY · NAVAL AIR STATION
      </Text>
      <Text style={[styles.brandTitle, !isLarge && styles.brandTitleCompact]}>
        NAVY RAJALI
      </Text>
      <Text style={[styles.subTitle, !isLarge && styles.subTitleCompact]}>
        INS RAJALI AIRCRAFT MUSEUM
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  stationTag: {
    marginTop: 14,
    color: colors.highlight,
    fontSize: 13,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 3,
  },
  stationTagCompact: {
    marginTop: 6,
    fontSize: 10,
    letterSpacing: 2,
  },
  brandTitle: {
    marginTop: 4,
    color: colors.accent,
    fontSize: 42,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 3.5,
  },
  brandTitleCompact: {
    fontSize: 22,
    letterSpacing: 2,
  },
  subTitle: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 16,
    fontWeight: typography.fontWeightSemibold,
    letterSpacing: 1.5,
  },
  subTitleCompact: {
    fontSize: 12,
  },
});

export default NavyRajaliLogo;
