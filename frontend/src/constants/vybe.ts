export const VybeTheme = {
  background: '#F7F6F2',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF0E6',
  sageTint: '#E9EBDD',
  sageStrong: '#D7DDC7',
  border: '#EBEAE3',
  inputBorder: '#DDDFD4',
  ink: '#24251F',
  inkSecondary: '#555A4A',
  muted: '#77786E',
  mutedLight: '#898A7D',
  olivePrimary: '#333C2B',
  oliveAccent: '#68744D',
  oliveSoft: '#78815D',
  dangerBg: '#FCE8E6',
  dangerText: '#B42318',
  warningBg: '#FEF3C7',
  warningText: '#92400E',
  successBg: '#E6F4EA',
  successText: '#1E6B3A',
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

