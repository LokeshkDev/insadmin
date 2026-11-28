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
  fontFamily: 'System',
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
} = typography;

export default typography;
