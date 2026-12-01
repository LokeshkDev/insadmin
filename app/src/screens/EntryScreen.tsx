import React, {useRef} from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {StackScreenProps} from '@react-navigation/stack';
import ScreenBackground from '../components/ScreenBackground/ScreenBackground';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import {
  AnimaxxingPressable,
  MOTION_TOKENS,
  useReduceMotion,
  useRiseIn,
} from '../theme/motion';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'Entry'>;

const RAJALI_CREST = require('../assets/ins-rajali.png');

/**
 * Clean museum landing page displayed right before the Homepage.
 * Features a single minimal button to enter the interactive Homepage flow.
 */
const EntryScreen: React.FC<Props> = ({navigation}) => {
  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);
  const reduceMotion = useReduceMotion();
  const cardEnterStyle = useRiseIn({
    duration: MOTION_TOKENS.duration.page,
    distance: MOTION_TOKENS.distance.page,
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

        <Text style={styles.kicker}>INDIAN NAVY · INAS 312</Text>
        <Text style={styles.title}>TUPOLEV 142M</Text>
        <View style={styles.divider} />
        <Text style={styles.subtitle}>
          Tu-142M Long-Range Maritime Reconnaissance Interactive Archive
        </Text>

        <AnimaxxingPressable
          style={styles.enterButton}
          onPress={() => navigation.replace('Home', {autoPlayWelcome: true})}
          reduceMotion={reduceMotion}
          accessibilityRole="button"
          accessibilityLabel="Enter Aircraft Museum Homepage">
          <Text style={styles.enterButtonText}>ENTER MUSEUM</Text>
        </AnimaxxingPressable>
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
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    borderColor: 'rgba(11, 31, 58, 0.16)',
    borderWidth: 1,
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
    fontSize: 12,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 2.4,
    marginBottom: 4,
  },
  title: {
    color: '#0B1F3A',
    fontSize: 28,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.4,
    textAlign: 'center',
  },
  divider: {
    width: 72,
    height: 2,
    backgroundColor: '#0B3D91',
    marginVertical: spacing.md,
  },
  subtitle: {
    color: '#334155',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 460,
    marginBottom: spacing.xl,
  },
  enterButton: {
    backgroundColor: '#0B3D91',
    borderRadius: 4,
    paddingHorizontal: 44,
    paddingVertical: 15,
    minWidth: 230,
    alignItems: 'center',
    justifyContent: 'center',
  },
  enterButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: typography.fontWeightBold,
    letterSpacing: 1.1,
  },
});

export default EntryScreen;
