import React from 'react';
import {Animated, Image, StyleSheet, Text, View} from 'react-native';
import {colors} from '../../theme/colors';
import {
  SplitHeadline,
  useReduceMotion,
  useRiseIn,
  useScaleIn,
} from '../../theme/motion';
import {typography} from '../../theme/typography';

export interface NavyRajaliLogoProps {
  size?: 'large' | 'compact';
  animate?: boolean;
}

const RAJALI_CREST = require('../../assets/crest_312.png');

const NavyRajaliLogo: React.FC<NavyRajaliLogoProps> = ({
  size = 'large',
  animate = true,
}) => {
  const isLarge = size === 'large';
  const imgDim = isLarge ? 168 : 76;
  const sysReduce = useReduceMotion();
  const reduceMotion = !animate || sysReduce;

  const crestAnim = useScaleIn({
    delay: 40,
    duration: 540,
    fromScale: 0.78,
    reduceMotion,
  });
  const tagAnim = useRiseIn({
    delay: 160,
    duration: 380,
    distance: 14,
    reduceMotion,
  });
  const subAnim = useRiseIn({
    delay: 340,
    duration: 420,
    distance: 14,
    reduceMotion,
  });

  return (
    <View style={styles.container}>
      <Animated.View style={crestAnim}>
        <Image
          source={RAJALI_CREST}
          style={[styles.crestImage, {width: imgDim, height: imgDim}]}
          resizeMode="contain"
          accessibilityLabel="INS Rajali Emblem"
        />
      </Animated.View>

      <Animated.View style={tagAnim}>
        <Text style={[styles.stationTag, !isLarge && styles.stationTagCompact]}>
          INDIAN NAVY · NAVAL AIR STATION
        </Text>
      </Animated.View>

      <SplitHeadline
        text="NAVY RAJALI"
        delay={220}
        stepMs={95}
        duration={460}
        reduceMotion={reduceMotion}
        textStyle={[styles.brandTitle, !isLarge && styles.brandTitleCompact]}
      />

      <Animated.View style={subAnim}>
        <Text style={[styles.subTitle, !isLarge && styles.subTitleCompact]}>
          INS RAJALI AIRCRAFT MUSEUM
        </Text>
      </Animated.View>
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
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 3,
  },
  stationTagCompact: {
    marginTop: 6,
    fontSize: 10,
    letterSpacing: 2,
  },
  brandTitle: {
    marginTop: 6,
    color: colors.accent,
    fontFamily: typography.fontSerif,
    fontSize: 40,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 3,
  },
  brandTitleCompact: {
    fontSize: 22,
    letterSpacing: 2,
  },
  subTitle: {
    marginTop: 6,
    color: colors.textMuted,
    fontFamily: typography.fontSansMedium,
    fontSize: 15,
    fontWeight: typography.fontWeightSemibold,
    letterSpacing: 2,
  },
  subTitleCompact: {
    fontSize: 12,
  },
});

export default NavyRajaliLogo;
