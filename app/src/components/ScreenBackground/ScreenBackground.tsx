import React from 'react';
import {
  ImageBackground,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';

const BG_114 = require('../../assets/bg_114.jpg');

export interface ScreenBackgroundProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  overlayOpacity?: number;
}

/**
 * Shared background wrapper for all non-homepage screens using 32 photos/(114).jpg
 * with a subtle translucent veil to preserve text legibility over the sky & aircraft.
 */
const ScreenBackground: React.FC<ScreenBackgroundProps> = ({
  children,
  style,
  overlayOpacity = 0.56,
}) => {
  return (
    <ImageBackground source={BG_114} style={styles.root} resizeMode="cover">
      <View
        pointerEvents="none"
        style={[
          styles.overlay,
          {backgroundColor: `rgba(255, 255, 255, ${overlayOpacity})`},
        ]}
      />
      <View style={[styles.content, style]}>{children}</View>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B1F3A',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
  },
  content: {
    flex: 1,
  },
});

export default ScreenBackground;
