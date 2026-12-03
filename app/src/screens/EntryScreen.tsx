import React, {useEffect, useRef} from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
} from 'react-native';
import {StackScreenProps} from '@react-navigation/stack';
import ScreenBackground from '../components/ScreenBackground/ScreenBackground';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import {
  AnimaxxingPressable,
  SplitHeadline,
  USE_NATIVE_DRIVER,
  useReduceMotion,
  useRiseIn,
  useScaleIn,
  useSweepRule,
} from '../theme/motion';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Entry'>;

const RAJALI_CREST = require('../assets/ins-rajali.png');

/**
 * Clean museum landing page displayed right before the Homepage.
 * Uses staged animaxxing threshold entrances and formal editorial typography.
 */
const EntryScreen: React.FC<Props> = ({navigation}) => {
  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);
  const reduceMotion = useReduceMotion();
  const buttonBlink = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      buttonBlink.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(buttonBlink, {
          toValue: 0.35,
          duration: 600,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(buttonBlink, {
          toValue: 1,
          duration: 600,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [buttonBlink, reduceMotion]);

  const cardEnterStyle = useScaleIn({
    delay: 20,
    duration: 460,
    fromScale: 0.94,
    reduceMotion,
  });
  const crestEnterStyle = useScaleIn({
    delay: 110,
    duration: 480,
    fromScale: 0.8,
    reduceMotion,
  });
  const kickerStyle = useRiseIn({
    delay: 170,
    duration: 360,
    distance: 12,
    reduceMotion,
  });
  const ruleStyle = useSweepRule({
    delay: 320,
    duration: 480,
    reduceMotion,
  });
  const subtitleStyle = useRiseIn({
    delay: 360,
    duration: 400,
    distance: 14,
    reduceMotion,
  });
  const buttonStyle = useRiseIn({
    delay: 440,
    duration: 420,
    distance: 16,
    reduceMotion,
  });

  const handleCrestTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 800) {
      tapCountRef.current += 1;
    } else {
      tapCountRef.current = 1;
    }
    lastTapRef.current = now;
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      navigation.navigate('AdminLogin');
    }
  };

  return (
    <ScreenBackground overlayOpacity={0.28} style={styles.container}>
      <Animated.View style={[styles.card, cardEnterStyle]}>
        <Animated.View style={crestEnterStyle}>
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={handleCrestTap}
            onLongPress={() => navigation.navigate('AdminLogin')}
            delayLongPress={1000}
            accessibilityRole="imagebutton"
            accessibilityLabel="INAS 312 INS Rajali Crest">
            <Image
              source={RAJALI_CREST}
              style={styles.crest}
              resizeMode="contain"
            />
          </TouchableOpacity>
        </Animated.View>

        <Animated.View style={kickerStyle}>
          <Text style={styles.kicker}>WELCOME TO TU 142M</Text>
        </Animated.View>

        <SplitHeadline
          text="WALKTHROUGH MUSEUM"
          delay={220}
          stepMs={95}
          duration={460}
          reduceMotion={reduceMotion}
          textStyle={styles.title}
        />

        <Animated.View style={[styles.divider, ruleStyle]} />

        <Animated.View style={subtitleStyle}>
          <Text style={styles.subtitle}>
            Tu-142M Long-Range Maritime Reconnaissance Interactive Archive
          </Text>
        </Animated.View>

        <Animated.View style={buttonStyle}>
          <Animated.View style={{opacity: buttonBlink}}>
            <AnimaxxingPressable
              style={styles.enterButton}
              onPress={() => navigation.replace('Home', {autoPlayWelcome: true})}
              reduceMotion={reduceMotion}
              accessibilityRole="button"
              accessibilityLabel="Enter Aircraft Museum Homepage">
              <Text style={styles.enterButtonText}>ENTER MUSEUM</Text>
              <Text style={styles.enterArrow}>→</Text>
            </AnimaxxingPressable>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    width: 620,
    maxWidth: '90%',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderColor: 'rgba(11, 31, 58, 0.16)',
    borderWidth: 1,
    borderTopWidth: 3,
    borderTopColor: '#B45309',
    borderRadius: 6,
    paddingHorizontal: spacing.xl,
    paddingVertical: 34,
    alignItems: 'center',
  },
  crest: {
    width: 112,
    height: 152,
    marginBottom: spacing.md,
  },
  kicker: {
    color: '#B45309',
    fontFamily: typography.fontMono,
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 2.6,
    marginBottom: 6,
  },
  title: {
    color: '#0B1F3A',
    fontFamily: typography.fontSerif,
    fontSize: 30,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.6,
    textAlign: 'center',
  },
  divider: {
    width: 88,
    height: 2,
    backgroundColor: '#0B3D91',
    marginVertical: spacing.md,
  },
  subtitle: {
    color: '#334155',
    fontFamily: typography.fontSans,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 460,
    marginBottom: spacing.xl,
  },
  enterButton: {
    backgroundColor: '#0B3D91',
    borderRadius: 4,
    paddingHorizontal: 38,
    paddingVertical: 15,
    minWidth: 240,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  enterButtonText: {
    color: '#FFFFFF',
    fontFamily: typography.fontMono,
    fontSize: 14,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.6,
  },
  enterArrow: {
    color: '#FBBF24',
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
  },
});

export default EntryScreen;
