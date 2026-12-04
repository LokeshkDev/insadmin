import React from 'react';
import {
  ImageBackground,
  ImageResizeMode,
  ImageSourcePropType,
  ImageStyle,
  Platform,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';

const BG_114 = require('../../assets/bg_114.jpg');

export interface ScreenBackgroundProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  overlayOpacity?: number;
  backgroundSource?: ImageSourcePropType;
  backgroundResizeMode?: ImageResizeMode;
  backgroundImageStyle?: StyleProp<ImageStyle>;
}

/**
 * Shared background wrapper for all non-homepage screens using 32 photos/(114).jpg
 * with a subtle translucent veil to preserve text legibility over the sky & aircraft.
 */
const ScreenBackground: React.FC<ScreenBackgroundProps> = ({
  children,
  style,
  overlayOpacity = 0.56,
  backgroundSource,
  backgroundResizeMode = 'cover',
  backgroundImageStyle,
}) => {
  const {height: windowHeight} = useWindowDimensions();
  const webViewportBound =
    Platform.OS === 'web'
      ? {height: windowHeight, maxHeight: windowHeight}
      : null;

  return (
    <ImageBackground
      source={backgroundSource ?? BG_114}
      style={[styles.root, webViewportBound]}
      resizeMode={backgroundResizeMode}
      resizeMethod="resize"
      imageStyle={backgroundImageStyle}>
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
    minHeight: 0,
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    backgroundColor: '#0B1F3A',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
  },
  content: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    overflow: 'hidden',
  },
});

export default ScreenBackground;
