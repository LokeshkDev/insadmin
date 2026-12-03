import React, {useEffect, useRef} from 'react';
import {Animated, Easing, Image, StyleSheet, Text, View} from 'react-native';
import {colors} from '../../theme/colors';
import {
  SplitHeadline,
  USE_NATIVE_DRIVER,
  useReduceMotion,
  useRiseIn,
  useScaleIn,
} from '../../theme/motion';
import {typography} from '../../theme/typography';

export interface NavyRajaliLogoProps {
  size?: 'large' | 'compact';
  animate?: boolean;
  showText?: boolean;
}

const RAJALI_CREST = require('../../assets/ins-rajali.png');

const NavyRajaliLogo: React.FC<NavyRajaliLogoProps> = ({
  size = 'large',
  animate = true,
  showText = true,
}) => {
  const isLarge = size === 'large';
  const imgDim = isLarge ? 178 : 76;
  const sysReduce = useReduceMotion();
  const reduceMotion = !animate || sysReduce;
  const haloAnim = useRef(new Animated.Value(0)).current;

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

  useEffect(() => {
    if (reduceMotion) {
      haloAnim.setValue(0.4);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(haloAnim, {
          toValue: 1,
          duration: 1400,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(haloAnim, {
          toValue: 0,
          duration: 0,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [haloAnim, reduceMotion]);

  const haloDim = imgDim + 44;

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.crestStage, crestAnim]}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.haloRing,
            {
              width: haloDim,
              height: haloDim,
              borderRadius: haloDim / 2,
              opacity: reduceMotion
                ? 0.35
                : haloAnim.interpolate({
                    inputRange: [0, 0.25, 1],
                    outputRange: [0, 0.7, 0],
                  }),
              transform: [
                {
                  scale: reduceMotion
                    ? 1
                    : haloAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.92, 1.24],
                      }),
                },
              ],
            },
          ]}
        />
        <View
          style={[
            styles.crestHighlightFrame,
            {
              width: imgDim + 24,
              height: imgDim + 24,
              borderRadius: (imgDim + 24) / 2,
            },
          ]}>
          <Image
            source={RAJALI_CREST}
            style={[styles.crestImage, {width: imgDim, height: imgDim}]}
            resizeMode="contain"
            accessibilityLabel="INS Rajali Emblem"
          />
        </View>
      </Animated.View>

      {showText ? (
        <>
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
        </>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  crestStage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  haloRing: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  crestHighlightFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    borderWidth: 2,
    borderColor: 'rgba(245, 158, 11, 0.72)',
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
