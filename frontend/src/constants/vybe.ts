import { Platform } from 'react-native';

/**
 * VYBE Design System Tokens — Atelier Ivory × Obsidian AI
 *
 * Centralized colors, editorial typography scale, 4px spacing system,
 * corner radii, subtle tonal shadows, and layout constants.
 */

export const VybeColors = {
  // Core Canvas & Surfaces
  canvas: '#F6F4EF',
  white: '#FFFFFF',
  linen: '#ECE9E1',
  obsidian: '#141513',
  graphite: '#262823',

  // Brand & Accents
  atelierOlive: '#333C2B',
  atelierOliveSoft: '#5A654D',
  champagneBronze: '#9A7B4F',
  champagneSoft: '#F3ECE1',
  sageMist: '#E5E8DC',
  sageBorder: '#CED4BF',

  // Typography & Dividers
  ink: '#141513',
  slateInk: '#4B4E46',
  mutedStone: '#787A70',
  hairline: '#E4E1D8',
  inputBorder: '#D4D0C4',

  // Semantic Status
  success: '#1A5E37',
  successBg: '#E7F3EC',
  warning: '#8A4B08',
  warningBg: '#FEF4E2',
  error: '#A6261B',
  errorBg: '#FCEBEA',
} as const;

/**
 * Backwards-compatible semantic alias map consumed across existing screens
 * while progressively transitioning screens to explicit tokens.
 */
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
  // Editorial serif — display headings and curated look titles only
  serifRegular: 'CormorantGaramond_400Regular',
  serifMedium: 'CormorantGaramond_500Medium',
  serifSemiBold: 'CormorantGaramond_600SemiBold',
  serifBold: 'CormorantGaramond_700Bold',
  serifItalic: 'CormorantGaramond_500Medium_Italic',

  // Clean sans-serif — UI controls, forms, consent notices, dense assistant copy
  sansRegular: 'PlusJakartaSans_400Regular',
  sansMedium: 'PlusJakartaSans_500Medium',
  sansSemiBold: 'PlusJakartaSans_600SemiBold',
  sansBold: 'PlusJakartaSans_700Bold',

  // Crisp tabular monospace — AI match telemetry, confidence, and micro-labels
  monoRegular: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
  monoSemiBold: 'JetBrainsMono_600SemiBold',
} as const;

export const VybeFontFallbacks = {
  serif: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
  sans: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: 'system-ui',
  }),
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }),
} as const;

export const VybeTypeScale = {
  heroDisplay: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.4,
  },
  screenTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 28,
    lineHeight: 32,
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
  bodySmall: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  caption: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    lineHeight: 15,
  },
  eyebrow: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.4,
    textTransform: 'uppercase' as const,
  },
  telemetry: {
    fontFamily: VybeFonts.monoSemiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.6,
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
  screenGutter: 20,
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
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
  },
  atelierDock: {
    shadowColor: VybeColors.obsidian,
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 8,
  },
  sheet: {
    shadowColor: VybeColors.obsidian,
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 12,
  },
} as const;

export const VybeLayout = {
  touchTargetMin: 44,
  accessibleTargetMin: 48,
  buttonHeight: 50,
  inputHeight: 48,
  tabBarBaseHeight: 64,
  maxContentWidth: 680,
} as const;

export const WARDROBE_CATEGORIES = [
  'Shirt',
  'T-shirt',
  'Trousers',
  'Jeans',
  'Trackpants',
  'Joggers',
  'Sweatpants',
  'Blazer',
  'Jacket',
  'Coat',
  'Formal Shoes',
  'Shoes',
  'Traditional',
  'Tie',
  'Watch',
  'Accessories',
  'Hoodie',
  'Sweater',
  'Shorts',
  'Other',
] as const;

export const OCCASIONS = [
  'Casual',
  'College',
  'Office',
  'Formal',
  'Party',
  'Wedding',
  'Interview',
  'Gym',
  'Other',
] as const;

export const STYLES = [
  'Casual',
  'Smart Casual',
  'Formal',
  'Minimal',
  'Streetwear',
  'Classic',
  'Ethnic',
  'Sporty',
] as const;

export const SEASONS = [
  'All-Season',
  'Summer',
  'Winter',
  'Monsoon',
  'Spring-Autumn',
] as const;

export const COMMON_COLORS = [
  'Black',
  'White',
  'Navy',
  'Blue',
  'Olive',
  'Grey',
  'Beige',
  'Cream',
  'Brown',
  'Maroon',
  'Green',
  'Pink',
] as const;

export const BUDGET_OPTIONS = [
  { value: 'under-2000', label: 'Under ₹2,000' },
  { value: '2000-5000', label: '₹2,000–₹5,000' },
  { value: '5000-plus', label: '₹5,000+' },
  { value: 'flexible', label: 'Flexible' },
] as const;

// Cautious confidence cutoff matching the FastAPI classifier behavior.
export const AI_CONFIDENCE_THRESHOLD = 0.65;
export const AI_PREDICTION_TIMEOUT_MS = 20000;

export const SUPPORTED_AI_CATEGORIES = [
  'shirt',
  't-shirt',
  'shoes',
  'shorts',
  'sweater',
  'trousers',
];

export const POSITIVE_FEEDBACK_REASONS = [
  'Great color combination',
  'Comfortable',
  'Matches my style',
  'Suitable for the occasion',
] as const;

export const NEGATIVE_FEEDBACK_REASONS = [
  'Poor color combination',
  "Doesn't match my style",
  'Uncomfortable',
  'Not suitable for the occasion',
  'Repeated outfit',
] as const;

export const FEEDBACK_REASONS = [
  ...POSITIVE_FEEDBACK_REASONS,
  ...NEGATIVE_FEEDBACK_REASONS,
] as const;
