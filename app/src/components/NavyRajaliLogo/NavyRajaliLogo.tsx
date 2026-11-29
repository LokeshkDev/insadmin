import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {colors} from '../../theme/colors';
import {typography} from '../../theme/typography';

export interface NavyRajaliLogoProps {
  size?: 'large' | 'compact';
}

const RAJALI_CREST = require('../../assets/ins-rajali.png');

const NavyRajaliLogo: React.FC<NavyRajaliLogoProps> = ({size = 'large'}) => {
  const isLarge = size === 'large';
  const imgDim = isLarge ? 168 : 76;

  return (
    <View style={styles.container}>
      <Image
        source={RAJALI_CREST}
        style={[styles.crestImage, {width: imgDim, height: imgDim}]}
        resizeMode="contain"
        accessibilityLabel="INS Rajali Emblem"
      />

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
  crestImage: {
    borderRadius: 12,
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
