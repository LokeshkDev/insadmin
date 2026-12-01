import {Platform} from 'react-native';

/**
 * Educational Museum Typography powered offline by bundled MuseoModerno
 * (`MuseoModerno-Regular`, `Medium`, `SemiBold`, `Bold`).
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
    android: 'MuseoModerno-Regular',
    web: '"MuseoModerno-Regular", "MuseoModerno", sans-serif',
    default: 'MuseoModerno-Regular',
  }) as string,
  fontSans: Platform.select({
    android: 'MuseoModerno-Regular',
    web: '"MuseoModerno-Regular", "MuseoModerno", sans-serif',
    default: 'MuseoModerno-Regular',
  }) as string,
  fontSansMedium: Platform.select({
    android: 'MuseoModerno-Medium',
    web: '"MuseoModerno-Medium", "MuseoModerno", sans-serif',
    default: 'MuseoModerno-Medium',
  }) as string,
  fontSerif: Platform.select({
    android: 'MuseoModerno-Bold',
    web: '"MuseoModerno-Bold", "MuseoModerno", sans-serif',
    default: 'MuseoModerno-Bold',
  }) as string,
  fontMono: Platform.select({
    android: 'MuseoModerno-SemiBold',
    web: '"MuseoModerno-SemiBold", "MuseoModerno", sans-serif',
    default: 'MuseoModerno-SemiBold',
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
