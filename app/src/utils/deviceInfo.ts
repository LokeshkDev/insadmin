import {Dimensions, Platform} from 'react-native';

export interface ScreenDimensions {
  width: number;
  height: number;
  scale: number;
  fontScale: number;
}

export function getScreenDimensions(): ScreenDimensions {
  const window = Dimensions.get('window');
  return {
    width: window.width,
    height: window.height,
    scale: window.scale,
    fontScale: window.fontScale,
  };
}

export function isTablet(): boolean {
  const {width, height} = Dimensions.get('window');
  return Math.max(width, height) > 600 && width > 600;
}

export function isLandscape(): boolean {
  const {width, height} = Dimensions.get('window');
  return width > height;
}

export function isAndroid(): boolean {
  return Platform.OS === 'android';
}
