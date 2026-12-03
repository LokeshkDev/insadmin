import {Platform} from 'react-native';

/**
 * Educational Museum Typography powered offline by bundled Open Sans
 * (`OpenSans-Regular`, `Medium`, `SemiBold`, `Bold`).
 */
export const typography = {
  headingXL: 32,
  headingLG: 26,
  headingMD: 22,
  headingSM: 18,
  bodyLG: 18,
  bodyMD: 16,
  bodySM: 14,
  caption: 13,
  label: 12,
  fontWeightBold: '700' as const,
  fontWeightSemibold: '600' as const,
  fontWeightRegular: '400' as const,
  fontFamily: Platform.select({
    android: 'OpenSans-Regular',
    web: '"OpenSans-Regular", "Open Sans", sans-serif',
    default: 'OpenSans-Regular',
  }) as string,
  fontSans: Platform.select({
    android: 'OpenSans-Regular',
    web: '"OpenSans-Regular", "Open Sans", sans-serif',
    default: 'OpenSans-Regular',
  }) as string,
  fontSansMedium: Platform.select({
    android: 'OpenSans-Medium',
    web: '"OpenSans-Medium", "Open Sans", sans-serif',
    default: 'OpenSans-Medium',
  }) as string,
  fontSerif: Platform.select({
    android: 'OpenSans-Bold',
    web: '"OpenSans-Bold", "Open Sans", sans-serif',
    default: 'OpenSans-Bold',
  }) as string,
  fontMono: Platform.select({
    android: 'OpenSans-SemiBold',
    web: '"OpenSans-SemiBold", "Open Sans", sans-serif',
    default: 'OpenSans-SemiBold',
  }) as string,
} as const;

export const {
  headingXL,
  headingLG,
  headingMD,
  headingSM,
  bodyLG,
  bodyMD,
  bodySM,
  caption,
  label,
  fontWeightBold,
  fontWeightSemibold,
  fontWeightRegular,
  fontFamily,
  fontSans,
  fontSansMedium,
  fontSerif,
  fontMono,
} = typography;

export default typography;
