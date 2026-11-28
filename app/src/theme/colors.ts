export const colors = {
  background: '#F2F6FC',
  surface: '#FFFFFF',
  surfaceAlt: '#E6EEF8',
  accent: '#0B3D91',
  accentGlow: '#1D5FD1',
  highlight: '#D97706',
  highlightPulse: '#B45309',
  text: '#0B1F3A',
  textMuted: '#4B6280',
  border: '#C9D8EC',
  success: '#15803D',
  warning: '#D97706',
  error: '#DC2626',
  cockpit: '#0B5ED7',
  nose: '#0891B2',
  wingPort: '#15803D',
  wingStbd: '#0D9488',
  fuselage: '#DC2626',
  tail: '#7C3AED',
  headerBg: '#FFFFFF',
  ttsBg: '#EAF1FA',
} as const;

export const LOCATION_COLOR_MAP: Record<string, string> = {
  cockpit: colors.cockpit,
  nose: colors.nose,
  wingPort: colors.wingPort,
  wingStbd: colors.wingStbd,
  fuselage: colors.fuselage,
  tail: colors.tail,
};

export function getLocationColor(locationId: string): string {
  return LOCATION_COLOR_MAP[locationId] ?? colors.accent;
}

export default colors;
