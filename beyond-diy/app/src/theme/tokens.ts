/**
 * Beyond DIY design tokens, taken from the approved design file.
 * Teal for action, green ONLY for verified, amber for attention, red ONLY for emergencies.
 */
export const colors = {
  teal: '#0f766e',
  tealTint: '#e6f4f2',
  ink: '#14213d',
  muted: '#5b6678',
  slate: '#3f4a5c',
  line: '#e2e6ec',
  inputBorder: '#cfd6df',
  placeholder: '#9aa6b8',
  surface: '#ffffff',
  canvas: '#faf9f5',
  greyChip: '#eef1f5',

  verified: '#15803d',
  verifiedTint: '#dcfce7',

  attention: '#92400e',
  attentionStrong: '#b45309',
  attentionTint: '#fef3c7',

  emergency: '#b91c1c',
  emergencyTint: '#fee2e2',

  white: '#ffffff',
} as const;

export const radius = {
  input: 12,
  button: 14,
  card: 16,
  phone: 34,
  pill: 99,
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

/** Font family names registered in the root layout. */
export const fonts = {
  title: 'SpaceGrotesk_700Bold',
  body: 'Inter_400Regular',
  bodyBold: 'Inter_700Bold',
  bodySemi: 'Inter_600SemiBold',
} as const;

export const type = {
  h1: { fontFamily: fonts.title, fontSize: 26, color: colors.ink },
  h2: { fontFamily: fonts.title, fontSize: 17, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink },
  bodyBold: { fontFamily: fonts.bodyBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.muted },
  label: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.muted },
} as const;

/** Minimum touch target (WCAG 2.2 target size, Apple HIG 44pt). */
export const MIN_TOUCH = 44;
