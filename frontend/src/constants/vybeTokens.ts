/**
 * Pure framework-agnostic VYBE Design System tokens (zero React Native runtime dependency).
 * Re-exported in full by `src/constants/vybe.ts`.
 */

export const VYBE_BRAND = {
  name: 'VYBE',
  tagline: 'Simple. Stylish. Smart.',
  shortTagline: 'SIMPLE · STYLISH · SMART',
  selectedLogoMode: 'b3-hanger-monogram' as const,
  approvedLogoVariant: 'B3 Final Refined',
  masterSvg: 'frontend/assets/brand/refinement-review/b3-final-refined.svg',
} as const;

export const VybeColors = {
  // Core Canvas & Surfaces (Light-first Studio Gallery Palette)
  canvas: '#F6F7F9',
  canvasWarm: '#F1F2F5',
  white: '#FFFFFF',
  pureWhite: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceMuted: '#ECEEF2',
  linen: '#ECEEF2',
  obsidian: '#111214',
  inkStrong: '#111214',
  carbonVeil: '#181A1E',
  graphite: '#22252A',
  darkElevated: '#2A2E35',

  // Brand & Signature Accents (Deep Editorial Indigo + Refined Bronze)
  accent: '#1E3A5F',
  accentSoft: '#3A5A82',
  accentTint: '#E8EEF5',
  accentBorder: '#C9D6E6',
  champagne: '#E5D7C4',
  softGold: '#B8864B',
  champagneBronze: '#8F6432',
  champagneSoft: '#F3EFEA',
  warmTaupe: '#D5DAE2',
  mutedSage: '#8A909B',
  atelierOlive: '#1E3A5F',
  atelierOliveSoft: '#3A5A82',
  sageMist: '#E8EEF5',
  sageBorder: '#C9D6E6',

  // Typography & Dividers
  ink: '#15171A',
  charcoal: '#2E3138',
  slateInk: '#4C515A',
  mutedStone: '#6E7480',
  hairline: '#E4E6EB',
  inputBorder: '#D0D4DC',
  focusBorder: '#1E3A5F',

  // Semantic Status
  success: '#176B4E',
  successBg: '#E6F4EE',
  warning: '#92400E',
  warningBg: '#FEF3C7',
  warningBorder: '#F3D089',
  error: '#B42318',
  errorBg: '#FEE4E2',
  errorBorder: '#FECDCA',
  info: '#1E3A5F',
  infoBg: '#E8EEF5',
} as const;

export const VybeAlpha = {
  obsidianOverlay48: 'rgba(17, 18, 20, 0.48)',
  obsidianOverlay82: 'rgba(17, 18, 20, 0.84)',
  ivoryOverlay92: 'rgba(246, 247, 249, 0.94)',
  goldTint14: 'rgba(30, 58, 95, 0.10)',
  goldTint22: 'rgba(30, 58, 95, 0.16)',
  goldBorder35: 'rgba(30, 58, 95, 0.30)',
  champagneBorder30: 'rgba(229, 215, 196, 0.32)',
  whiteLine14: 'rgba(255, 255, 255, 0.14)',
  whiteLine22: 'rgba(255, 255, 255, 0.22)',
  whiteMuted65: 'rgba(255, 255, 255, 0.65)',
  whiteMuted78: 'rgba(255, 255, 255, 0.78)',
  whiteMuted86: 'rgba(255, 255, 255, 0.86)',
  whiteTint08: 'rgba(255, 255, 255, 0.08)',
  errorTint28: 'rgba(180, 35, 24, 0.22)',
  errorBorder35: 'rgba(254, 228, 226, 0.40)',
  skeletonBase: '#E5E8EE',
  skeletonHighlight: '#F2F4F7',
} as const;

export const VybeThemes = {
  light: {
    mode: 'light' as const,
    canvas: VybeColors.canvas,
    surface: VybeColors.white,
    surfaceSecondary: VybeColors.linen,
    surfaceTint: VybeColors.champagneSoft,
    textPrimary: VybeColors.ink,
    textSecondary: VybeColors.charcoal,
    textMuted: VybeColors.mutedStone,
    accent: VybeColors.softGold,
    accentDeep: VybeColors.champagneBronze,
    primaryActionBg: VybeColors.obsidian,
    primaryActionText: VybeColors.canvas,
    border: VybeColors.hairline,
    borderStrong: VybeColors.warmTaupe,
  },
  dark: {
    mode: 'dark' as const,
    canvas: VybeColors.obsidian,
    surface: VybeColors.carbonVeil,
    surfaceSecondary: VybeColors.graphite,
    surfaceTint: VybeColors.darkElevated,
    textPrimary: VybeColors.canvas,
    textSecondary: VybeColors.champagne,
    textMuted: VybeColors.mutedSage,
    accent: VybeColors.softGold,
    accentDeep: VybeColors.champagne,
    primaryActionBg: VybeColors.softGold,
    primaryActionText: VybeColors.obsidian,
    border: VybeAlpha.whiteLine14,
    borderStrong: VybeAlpha.goldBorder35,
  },
} as const;

export type VybeSurfaceMode = keyof typeof VybeThemes;

/**
 * Light-first theme selector with explicit dark-surface pairing for Obsidian AI panels.
 */
export function getVybeSurfaceTheme(mode: VybeSurfaceMode = 'light') {
  return VybeThemes[mode];
}

export const VybeGradients = {
  obsidianVelvet: [VybeColors.obsidian, VybeColors.carbonVeil, '#22251F'] as const,
  champagneMist: [VybeColors.champagneSoft, VybeColors.canvas] as const,
  goldHairline: [VybeColors.champagneBronze, VybeColors.softGold] as const,
} as const;

export const VybeTheme = {
  ...VybeColors,
  background: VybeColors.canvas,
  surface: VybeColors.white,
  surfaceMuted: VybeColors.linen,
  sageTint: VybeColors.sageMist,
  sageStrong: VybeColors.sageBorder,
  border: VybeColors.hairline,
  inputBorder: VybeColors.inputBorder,
  ink: VybeColors.ink,
  inkSecondary: VybeColors.slateInk,
  muted: VybeColors.mutedStone,
  mutedLight: VybeColors.mutedStone,
  olivePrimary: VybeColors.atelierOlive,
  oliveAccent: VybeColors.champagneBronze,
  oliveSoft: VybeColors.atelierOliveSoft,
  dangerBg: VybeColors.errorBg,
  dangerText: VybeColors.error,
  warningBg: VybeColors.warningBg,
  warningText: VybeColors.warning,
  successBg: VybeColors.successBg,
  successText: VybeColors.success,
} as const;

export const VybeFonts = {
  serifRegular: 'CormorantGaramond_400Regular',
  serifMedium: 'CormorantGaramond_500Medium',
  serifSemiBold: 'CormorantGaramond_600SemiBold',
  serifBold: 'CormorantGaramond_700Bold',
  serifItalic: 'CormorantGaramond_500Medium_Italic',
  sansRegular: 'PlusJakartaSans_400Regular',
  sansMedium: 'PlusJakartaSans_500Medium',
  sansSemiBold: 'PlusJakartaSans_600SemiBold',
  sansBold: 'PlusJakartaSans_700Bold',
  monoRegular: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
  monoSemiBold: 'JetBrainsMono_600SemiBold',
} as const;

export const VybeTypeScale = {
  heroDisplay: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 33,
    lineHeight: 38,
    letterSpacing: -0.4,
  },
  screenTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -0.3,
  },
  lookTitle: {
    fontFamily: VybeFonts.serifSemiBold,
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: -0.2,
  },
  sectionHeading: {
    fontFamily: VybeFonts.sansBold,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  cardTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  body: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 14,
    lineHeight: 21,
  },
  bodyMedium: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  supporting: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 13.5,
    lineHeight: 20,
  },
  bodySmall: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 13,
    lineHeight: 19,
  },
  label: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    lineHeight: 17,
  },
  caption: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  price: {
    fontFamily: VybeFonts.monoSemiBold,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.2,
  },
  metadata: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    lineHeight: 16,
  },
  eyebrow: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.4,
  },
  telemetry: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
  },
  button: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.2,
  },
} as const;

export const VybeSpacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  screenGutter: 18,
} as const;

export const VybeRadii = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const VybeElevation = {
  none: {
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  subtleCard: {
    shadowColor: VybeColors.obsidian,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.045,
    shadowRadius: 12,
    elevation: 2,
  },
  elevatedHero: {
    shadowColor: VybeColors.obsidian,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 4,
  },
  atelierDock: {
    shadowColor: VybeColors.obsidian,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.07,
    shadowRadius: 14,
    elevation: 8,
  },
  sheet: {
    shadowColor: VybeColors.obsidian,
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 12,
  },
} as const;

export const VybeIconSizes = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 28,
} as const;

export const VybeMotion = {
  instant: 120,
  fast: 180,
  normal: 260,
  slow: 360,
  staggerStep: 45,
  pressScale: 0.98,
} as const;

export const VybeBreakpoints = {
  compactPhone: 360,
  standardPhone: 412,
  tablet: 720,
} as const;

export const VybeLayout = {
  touchTargetMin: 44,
  accessibleTargetMin: 48,
  buttonHeight: 50,
  compactButtonHeight: 42,
  inputHeight: 48,
  tabBarBaseHeight: 66,
  maxContentWidth: 680,
} as const;

export const GARMENT_COLOR_SWATCHES: Record<string, string> = {
  Black: '#181816',
  White: '#F8F7F4',
  Grey: '#8D8E89',
  Navy: '#1F2D46',
  Blue: '#3A628F',
  Beige: '#D8CEBC',
  Olive: '#4C583E',
  Brown: '#6D4F38',
  Green: '#3C6A4E',
  Red: '#9B3532',
  Burgundy: '#66242E',
  Maroon: '#66242E',
  Cream: '#EFE7D4',
  Pink: '#D8A2AE',
};
