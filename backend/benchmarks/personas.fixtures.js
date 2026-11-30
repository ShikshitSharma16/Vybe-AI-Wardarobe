/**
 * Controlled Synthetic Wardrobe Personas & Scenarios for VYBE Offline Benchmarking
 *
 * STRICTLY SYNTHETIC DATA:
 * - Zero real user data, zero database connections, zero network calls.
 * - Field names and enum values strictly match production Mongoose schemas:
 *   Garment, UserProfile, WearHistory, PreferenceFeedback.
 * - Benchmark metadata and held-out evaluation oracles are stored on separate
 *   wrapper properties and MUST NEVER be passed into recommendation or
 *   personalization engine functions.
 */

export const SYNTHETIC_DATA_DECLARATION =
  '100% controlled synthetic benchmark fixtures; contains zero real user records, database exports, or personally identifiable information.';

export const BENCHMARK_REFERENCE_DATE = new Date('2026-11-30T00:00:00.000Z');
export const BENCHMARK_REFERENCE_ISO = BENCHMARK_REFERENCE_DATE.toISOString();

const daysAgo = (days) =>
  new Date(BENCHMARK_REFERENCE_DATE.getTime() - days * 24 * 60 * 60 * 1000);

const makeOid = (personaNum, kindNum, seqNum) =>
  `6700${String(personaNum).padStart(2, '0')}00${String(kindNum).padStart(2, '0')}0000000000${String(seqNum).padStart(4, '0')}`;

const makeGarment = (
  personaNum,
  seq,
  userId,
  {
    name,
    category,
    color,
    brand = 'SyntheticLabel',
    style = 'casual',
    season = 'all-season',
    notes = 'Synthetic benchmark garment fixture',
    wearCount = 0,
    lastWornDaysAgo = null,
  }
) => ({
  _id: makeOid(personaNum, 1, seq),
  userId,
  name,
  category,
  color,
  brand,
  style,
  season,
  notes,
  imageUrl: `https://synthetic.vybe.local/personas/${userId}/garment-${seq}.jpg`,
  wearCount,
  lastWornAt: lastWornDaysAgo === null ? null : daysAgo(lastWornDaysAgo),
});

const makeProfile = ({
  userId,
  name,
  stylePreferences = ['Smart Casual', 'Minimal'],
  favoriteColors = ['Olive', 'White', 'Navy'],
  dislikedColors = [],
  favoriteCategories = [],
  preferredOccasions = ['Casual', 'Office'],
  preferredSeason = 'All-Season',
  budgetPreference = '2000-5000',
  overallBudgetInr = null,
  categoryBudgetsInr = {},
  personalizationEnabled = true,
  learnedSignals = {},
}) => ({
  userId,
  name,
  stylePreferences,
  favoriteColors,
  dislikedColors,
  favoriteCategories,
  preferredOccasions,
  preferredSeason,
  budgetPreference,
  overallBudgetInr,
  categoryBudgetsInr,
  personalizationEnabled,
  learnedSignals: {
    acceptedColors: learnedSignals.acceptedColors || {},
    rejectedColors: learnedSignals.rejectedColors || {},
    acceptedStyles: learnedSignals.acceptedStyles || {},
    rejectedStyles: learnedSignals.rejectedStyles || {},
    acceptedOccasions: learnedSignals.acceptedOccasions || {},
  },
});

const makeWearEntry = (
  personaNum,
  seq,
  userId,
  {
    outfitTitle,
    occasion,
    garments,
    wornDaysAgo,
    notes = 'Synthetic wear history entry',
    feedback = { rating: null, sentiment: '', reasons: [], comment: '' },
  }
) => ({
  _id: makeOid(personaNum, 2, seq),
  userId,
  outfitId: null,
  outfitTitle,
  occasion,
  garments,
  wornAt: daysAgo(wornDaysAgo),
  notes,
  feedback,
});

const makeFeedback = (
  personaNum,
  seq,
  userId,
  {
    garmentIds,
    occasion = 'Casual',
    action,
    rating = null,
    reason = '',
    reasons = [],
    worn = false,
    contextColors = [],
    contextStyles = [],
    createdDaysAgo = 1,
  }
) => ({
  _id: makeOid(personaNum, 3, seq),
  userId,
  outfitId: null,
  garmentIds,
  occasion,
  action,
  rating,
  reason,
  reasons,
  worn,
  contextColors,
  contextStyles,
  createdAt: daysAgo(createdDaysAgo),
});

// ---------------------------------------------------------------------------
// Persona 1: Minimalist Office / Neutral Professional
// ---------------------------------------------------------------------------
const P1_ID = 'synthetic-persona-01-office-minimalist';
const P1_GARMENTS = [
  makeGarment(1, 1, P1_ID, { name: 'Crisp White Formal Shirt', category: 'Shirt', color: 'White', style: 'formal', season: 'all-season' }),
  makeGarment(1, 2, P1_ID, { name: 'Light Blue Oxford Shirt', category: 'Shirt', color: 'Light Blue', style: 'formal', season: 'all-season' }),
  makeGarment(1, 3, P1_ID, { name: 'Orange Casual Poplin Shirt', category: 'Shirt', color: 'Orange', style: 'smart-casual', season: 'summer' }),
  makeGarment(1, 4, P1_ID, { name: 'Minimalist Navy Polo', category: 'Polo', color: 'Navy', style: 'minimal', season: 'summer' }),
  makeGarment(1, 5, P1_ID, { name: 'Yellow Weekend Tee', category: 'T-shirt', color: 'Yellow', style: 'casual', season: 'summer' }),
  makeGarment(1, 6, P1_ID, { name: 'Charcoal Tailored Trousers', category: 'Trousers', color: 'Charcoal', style: 'formal', season: 'all-season' }),
  makeGarment(1, 7, P1_ID, { name: 'Navy Pleated Trousers', category: 'Trousers', color: 'Navy', style: 'formal', season: 'all-season' }),
  makeGarment(1, 8, P1_ID, { name: 'Beige Slim Chinos', category: 'Chinos', color: 'Beige', style: 'smart-casual', season: 'all-season' }),
  makeGarment(1, 9, P1_ID, { name: 'Black Dark-Wash Jeans', category: 'Jeans', color: 'Black', style: 'casual', season: 'all-season' }),
  makeGarment(1, 10, P1_ID, { name: 'Navy Structured Blazer', category: 'Blazer', color: 'Navy', style: 'formal', season: 'all-season' }),
  makeGarment(1, 11, P1_ID, { name: 'Charcoal Wool Coat', category: 'Coat', color: 'Charcoal', style: 'classic', season: 'winter' }),
  makeGarment(1, 12, P1_ID, { name: 'Black Leather Oxfords', category: 'Oxfords', color: 'Black', style: 'formal', season: 'all-season' }),
  makeGarment(1, 13, P1_ID, { name: 'Brown Suede Loafers', category: 'Loafers', color: 'Brown', style: 'smart-casual', season: 'all-season' }),
  makeGarment(1, 14, P1_ID, { name: 'White Minimal Sneakers', category: 'Sneakers', color: 'White', style: 'minimal', season: 'all-season' }),
  makeGarment(1, 15, P1_ID, { name: 'Navy Silk Tie', category: 'Tie', color: 'Navy', style: 'formal', season: 'all-season' }),
  makeGarment(1, 16, P1_ID, { name: 'Silver Minimal Watch', category: 'Watch', color: 'Grey', style: 'minimal', season: 'all-season' }),
];

const PERSONA_1 = {
  personaId: P1_ID,
  personaLabel: 'Minimalist Office / Neutral Professional',
  isSynthetic: true,
  profile: makeProfile({
    userId: P1_ID,
    name: 'Synthetic Persona 01 (Office Minimalist)',
    stylePreferences: ['Formal', 'Minimal'],
    favoriteColors: ['Navy', 'White', 'Charcoal'],
    dislikedColors: ['Orange', 'Yellow'],
    favoriteCategories: ['Shirt', 'Trousers', 'Blazer'],
    preferredOccasions: ['Office', 'Formal', 'Interview'],
    preferredSeason: 'All-Season',
    learnedSignals: {
      acceptedColors: { navy: 3, white: 2 },
      rejectedColors: { orange: 2 },
      acceptedStyles: { formal: 3, minimal: 2 },
      rejectedStyles: {},
      acceptedOccasions: { office: 3, formal: 2 },
    },
  }),
  garments: P1_GARMENTS,
  wearHistory: [
    makeWearEntry(1, 1, P1_ID, {
      outfitTitle: 'Crisp White Formal Shirt, Charcoal Tailored Trousers & Black Leather Oxfords',
      occasion: 'Office',
      garments: [P1_GARMENTS[0]._id, P1_GARMENTS[5]._id, P1_GARMENTS[9]._id, P1_GARMENTS[11]._id, P1_GARMENTS[14]._id, P1_GARMENTS[15]._id],
      wornDaysAgo: 2,
    }),
  ],
  preferenceFeedback: [
    makeFeedback(1, 1, P1_ID, {
      garmentIds: [P1_GARMENTS[0]._id, P1_GARMENTS[7]._id, P1_GARMENTS[9]._id, P1_GARMENTS[11]._id, P1_GARMENTS[14]._id, P1_GARMENTS[15]._id],
      occasion: 'Office',
      action: 'rejected',
      rating: 2,
      reasons: ['Too plain', 'Prefer cooler trousers'],
      contextColors: ['White', 'Beige'],
      contextStyles: ['formal'],
      createdDaysAgo: 6,
    }),
  ],
};

// ---------------------------------------------------------------------------
// Persona 2: Vibrant Streetwear / Casual College
// ---------------------------------------------------------------------------
const P2_ID = 'synthetic-persona-02-streetwear-college';
const P2_GARMENTS = [
  makeGarment(2, 1, P2_ID, { name: 'Olive Boxy Graphic Tee', category: 'T-shirt', color: 'Olive', style: 'streetwear', season: 'all-season' }),
  makeGarment(2, 2, P2_ID, { name: 'Burgundy Heavyweight Hoodie', category: 'Hoodie', color: 'Burgundy', style: 'streetwear', season: 'winter' }),
  makeGarment(2, 3, P2_ID, { name: 'Mustard Overshirt', category: 'Shirt', color: 'Mustard', style: 'streetwear', season: 'all-season' }),
  makeGarment(2, 4, P2_ID, { name: 'White Everyday Crew Tee', category: 'T-shirt', color: 'White', style: 'casual', season: 'summer' }),
  makeGarment(2, 5, P2_ID, { name: 'Pink Pastel Polo', category: 'Polo', color: 'Pink', style: 'casual', season: 'summer' }),
  makeGarment(2, 6, P2_ID, { name: 'Denim Relaxed Jeans', category: 'Jeans', color: 'Denim', style: 'streetwear', season: 'all-season' }),
  makeGarment(2, 7, P2_ID, { name: 'Black Cargo Joggers', category: 'Joggers', color: 'Black', style: 'streetwear', season: 'all-season' }),
  makeGarment(2, 8, P2_ID, { name: 'Khaki Chino Shorts', category: 'Shorts', color: 'Khaki', style: 'casual', season: 'summer' }),
  makeGarment(2, 9, P2_ID, { name: 'Cream Wide Trousers', category: 'Trousers', color: 'Cream', style: 'smart-casual', season: 'all-season' }),
  makeGarment(2, 10, P2_ID, { name: 'Olive Bomber Jacket', category: 'Jacket', color: 'Olive', style: 'streetwear', season: 'winter' }),
  makeGarment(2, 11, P2_ID, { name: 'Navy Harrington Jacket', category: 'Jacket', color: 'Navy', style: 'casual', season: 'all-season' }),
  makeGarment(2, 12, P2_ID, { name: 'White Retro Sneakers', category: 'Sneakers', color: 'White', style: 'streetwear', season: 'all-season' }),
  makeGarment(2, 13, P2_ID, { name: 'Black Skate Sneakers', category: 'Sneakers', color: 'Black', style: 'streetwear', season: 'all-season' }),
  makeGarment(2, 14, P2_ID, { name: 'Brown Leather Boots', category: 'Boots', color: 'Brown', style: 'casual', season: 'winter' }),
  makeGarment(2, 15, P2_ID, { name: 'Black Crossbody Bag', category: 'Bag', color: 'Black', style: 'streetwear', season: 'all-season' }),
];

const PERSONA_2 = {
  personaId: P2_ID,
  personaLabel: 'Vibrant Streetwear / Casual College',
  isSynthetic: true,
  profile: makeProfile({
    userId: P2_ID,
    name: 'Synthetic Persona 02 (Streetwear College)',
    stylePreferences: ['Streetwear', 'Casual'],
    favoriteColors: ['Olive', 'Burgundy', 'Mustard'],
    dislikedColors: ['Pink'],
    favoriteCategories: ['Hoodie', 'T-shirt', 'Joggers'],
    preferredOccasions: ['College', 'Casual', 'Party'],
    preferredSeason: 'All-Season',
    learnedSignals: {
      acceptedColors: { olive: 3, burgundy: 2, cream: 1 },
      rejectedColors: { pink: 2 },
      acceptedStyles: { streetwear: 3, casual: 1 },
      rejectedStyles: {},
      acceptedOccasions: { college: 4, casual: 2 },
    },
  }),
  garments: P2_GARMENTS,
  wearHistory: [
    makeWearEntry(2, 1, P2_ID, {
      outfitTitle: 'White Everyday Crew Tee, Denim Relaxed Jeans & Olive Bomber Jacket',
      occasion: 'College',
      garments: [P2_GARMENTS[3]._id, P2_GARMENTS[5]._id, P2_GARMENTS[9]._id, P2_GARMENTS[12]._id],
      wornDaysAgo: 3,
    }),
  ],
  preferenceFeedback: [
    makeFeedback(2, 1, P2_ID, {
      garmentIds: [P2_GARMENTS[4]._id, P2_GARMENTS[5]._id, P2_GARMENTS[11]._id],
      occasion: 'College',
      action: 'rejected',
      rating: 1,
      reasons: ['Disliked color'],
      contextColors: ['Pink', 'Denim'],
      contextStyles: ['casual'],
      createdDaysAgo: 5,
    }),
    makeFeedback(2, 2, P2_ID, {
      garmentIds: [P2_GARMENTS[3]._id, P2_GARMENTS[8]._id, P2_GARMENTS[10]._id, P2_GARMENTS[12]._id],
      occasion: 'College',
      action: 'rejected',
      rating: 2,
      reasons: ['Not my style'],
      contextColors: ['White', 'Cream'],
      contextStyles: ['casual'],
      createdDaysAgo: 7,
    }),
    makeFeedback(2, 3, P2_ID, {
      garmentIds: [P2_GARMENTS[0]._id, P2_GARMENTS[6]._id, P2_GARMENTS[12]._id],
      occasion: 'College',
      action: 'accepted',
      rating: 5,
      reasons: ['Matches my style'],
      contextColors: ['Olive', 'Black'],
      contextStyles: ['streetwear'],
      createdDaysAgo: 10,
    }),
  ],
};

// ---------------------------------------------------------------------------
// Persona 3: Athleisure / Gym Hybrid
// ---------------------------------------------------------------------------
const P3_ID = 'synthetic-persona-03-athleisure-gym';
const P3_GARMENTS = [
  makeGarment(3, 1, P3_ID, { name: 'Teal Dry-Fit Training Tee', category: 'T-shirt', color: 'Teal', style: 'sporty', season: 'summer' }),
  makeGarment(3, 2, P3_ID, { name: 'Black Compression Workout Top', category: 'Top', color: 'Black', style: 'athletic', season: 'all-season' }),
  makeGarment(3, 3, P3_ID, { name: 'Grey Zip Training Hoodie', category: 'Hoodie', color: 'Grey', style: 'sporty', season: 'winter' }),
  makeGarment(3, 4, P3_ID, { name: 'White Everyday Tee', category: 'T-shirt', color: 'White', style: 'casual', season: 'summer' }),
  makeGarment(3, 5, P3_ID, { name: 'Mustard Casual Shirt', category: 'Shirt', color: 'Mustard', style: 'casual', season: 'all-season' }),
  makeGarment(3, 6, P3_ID, { name: 'Black Performance Trackpants', category: 'Trackpants', color: 'Black', style: 'athletic', season: 'all-season' }),
  makeGarment(3, 7, P3_ID, { name: 'Charcoal Knit Joggers', category: 'Joggers', color: 'Charcoal', style: 'sporty', season: 'all-season' }),
  makeGarment(3, 8, P3_ID, { name: 'Navy Running Shorts', category: 'Shorts', color: 'Navy', style: 'sporty', season: 'summer' }),
  makeGarment(3, 9, P3_ID, { name: 'Blue Casual Jeans', category: 'Jeans', color: 'Blue', style: 'casual', season: 'all-season' }),
  makeGarment(3, 10, P3_ID, { name: 'Black Track Jacket', category: 'Jacket', color: 'Black', style: 'sporty', season: 'all-season' }),
  makeGarment(3, 11, P3_ID, { name: 'Teal Mesh Running Shoes', category: 'Running Shoes', color: 'Teal', style: 'sporty', season: 'all-season' }),
  makeGarment(3, 12, P3_ID, { name: 'Black Cross-Training Shoes', category: 'Training Shoes', color: 'Black', style: 'athletic', season: 'all-season' }),
  makeGarment(3, 13, P3_ID, { name: 'White Court Sneakers', category: 'Sneakers', color: 'White', style: 'casual', season: 'all-season' }),
  makeGarment(3, 14, P3_ID, { name: 'Brown Dress Loafers', category: 'Loafers', color: 'Brown', style: 'formal', season: 'all-season' }),
];

const PERSONA_3 = {
  personaId: P3_ID,
  personaLabel: 'Athleisure / Gym Hybrid',
  isSynthetic: true,
  profile: makeProfile({
    userId: P3_ID,
    name: 'Synthetic Persona 03 (Athleisure Gym)',
    stylePreferences: ['Sporty', 'Athletic'],
    favoriteColors: ['Teal', 'Black', 'Grey'],
    dislikedColors: ['Mustard'],
    favoriteCategories: ['Trackpants', 'Running Shoes', 'T-shirt'],
    preferredOccasions: ['Gym', 'Casual'],
    preferredSeason: 'Summer',
    learnedSignals: {
      acceptedColors: { teal: 3, black: 2 },
      rejectedColors: { mustard: 2 },
      acceptedStyles: { sporty: 3, athletic: 2 },
      rejectedStyles: {},
      acceptedOccasions: { gym: 4, casual: 1 },
    },
  }),
  garments: P3_GARMENTS,
  wearHistory: [
    makeWearEntry(3, 1, P3_ID, {
      outfitTitle: 'White Everyday Tee, Navy Running Shorts & Black Cross-Training Shoes',
      occasion: 'Gym',
      garments: [P3_GARMENTS[3]._id, P3_GARMENTS[7]._id, P3_GARMENTS[11]._id],
      wornDaysAgo: 1,
    }),
  ],
  preferenceFeedback: [
    makeFeedback(3, 1, P3_ID, {
      garmentIds: [P3_GARMENTS[4]._id, P3_GARMENTS[7]._id, P3_GARMENTS[9]._id, P3_GARMENTS[12]._id],
      occasion: 'Casual',
      action: 'rejected',
      rating: 2,
      reasons: ['Disliked color'],
      contextColors: ['Mustard', 'Navy'],
      contextStyles: ['casual'],
      createdDaysAgo: 4,
    }),
  ],
};

// ---------------------------------------------------------------------------
// Persona 4: Heavy Rejection Memory
// ---------------------------------------------------------------------------
const P4_ID = 'synthetic-persona-04-heavy-rejection';
const P4_GARMENTS = [
  makeGarment(4, 1, P4_ID, { name: 'White Oxford Shirt', category: 'Shirt', color: 'White', style: 'smart-casual', season: 'all-season' }),
  makeGarment(4, 2, P4_ID, { name: 'Navy Crewneck Tee', category: 'T-shirt', color: 'Navy', style: 'casual', season: 'all-season' }),
  makeGarment(4, 3, P4_ID, { name: 'Olive Henley Top', category: 'Top', color: 'Olive', style: 'casual', season: 'all-season' }),
  makeGarment(4, 4, P4_ID, { name: 'Light Blue Casual Shirt', category: 'Shirt', color: 'Light Blue', style: 'casual', season: 'summer' }),
  makeGarment(4, 5, P4_ID, { name: 'Black Slim Jeans', category: 'Jeans', color: 'Black', style: 'casual', season: 'all-season' }),
  makeGarment(4, 6, P4_ID, { name: 'Beige Cotton Chinos', category: 'Chinos', color: 'Beige', style: 'smart-casual', season: 'all-season' }),
  makeGarment(4, 7, P4_ID, { name: 'Navy Tailored Trousers', category: 'Trousers', color: 'Navy', style: 'formal', season: 'all-season' }),
  makeGarment(4, 8, P4_ID, { name: 'Denim Straight Jeans', category: 'Jeans', color: 'Denim', style: 'casual', season: 'all-season' }),
  makeGarment(4, 9, P4_ID, { name: 'Charcoal Wool Blazer', category: 'Blazer', color: 'Charcoal', style: 'formal', season: 'all-season' }),
  makeGarment(4, 10, P4_ID, { name: 'Grey Lightweight Cardigan', category: 'Cardigan', color: 'Grey', style: 'smart-casual', season: 'winter' }),
  makeGarment(4, 11, P4_ID, { name: 'White Leather Sneakers', category: 'Sneakers', color: 'White', style: 'casual', season: 'all-season' }),
  makeGarment(4, 12, P4_ID, { name: 'Black Formal Derbies', category: 'Derbies', color: 'Black', style: 'formal', season: 'all-season' }),
  makeGarment(4, 13, P4_ID, { name: 'Tan Penny Loafers', category: 'Loafers', color: 'Tan', style: 'smart-casual', season: 'all-season' }),
  makeGarment(4, 14, P4_ID, { name: 'Brown Leather Watch', category: 'Watch', color: 'Brown', style: 'classic', season: 'all-season' }),
];

// Deterministic active rejections + stale (>180d) rejection + older-rejected/newer-accepted recovery
const PERSONA_4 = {
  personaId: P4_ID,
  personaLabel: 'Heavy Rejection Memory',
  isSynthetic: true,
  profile: makeProfile({
    userId: P4_ID,
    name: 'Synthetic Persona 04 (Heavy Rejection)',
    stylePreferences: ['Smart Casual', 'Classic'],
    favoriteColors: ['Olive', 'Beige', 'Tan'],
    dislikedColors: [],
    preferredOccasions: ['Casual', 'Office'],
    preferredSeason: 'All-Season',
    learnedSignals: {
      acceptedColors: { olive: 2, beige: 2 },
      rejectedColors: {},
      acceptedStyles: { 'smart-casual': 2 },
      rejectedStyles: {},
      acceptedOccasions: { casual: 2, office: 1 },
    },
  }),
  garments: P4_GARMENTS,
  wearHistory: [],
  preferenceFeedback: [
    // Active rejection #1 (White Oxford Shirt + Black Jeans + Cardigan + Sneakers)
    makeFeedback(4, 1, P4_ID, {
      garmentIds: [P4_GARMENTS[0]._id, P4_GARMENTS[4]._id, P4_GARMENTS[9]._id, P4_GARMENTS[10]._id],
      occasion: 'Casual',
      action: 'rejected',
      rating: 1,
      reasons: ['Do not repeat'],
      createdDaysAgo: 3,
    }),
    // Active rejection #2 (White Oxford Shirt + Denim Jeans + Cardigan + Sneakers)
    makeFeedback(4, 2, P4_ID, {
      garmentIds: [P4_GARMENTS[0]._id, P4_GARMENTS[7]._id, P4_GARMENTS[9]._id, P4_GARMENTS[10]._id],
      occasion: 'Casual',
      action: 'rejected',
      rating: 2,
      reasons: ['Too plain'],
      createdDaysAgo: 4,
    }),
    // Active rejection #3 via low rating action='rated' (Navy Tee + Black Jeans + Cardigan + Sneakers)
    makeFeedback(4, 3, P4_ID, {
      garmentIds: [P4_GARMENTS[1]._id, P4_GARMENTS[4]._id, P4_GARMENTS[9]._id, P4_GARMENTS[10]._id],
      occasion: 'Casual',
      action: 'rated',
      rating: 2,
      reasons: ['Not for me'],
      createdDaysAgo: 5,
    }),
    // Active rejection #4 (Navy Tee + Denim Jeans + Cardigan + Sneakers)
    makeFeedback(4, 4, P4_ID, {
      garmentIds: [P4_GARMENTS[1]._id, P4_GARMENTS[7]._id, P4_GARMENTS[9]._id, P4_GARMENTS[10]._id],
      occasion: 'Casual',
      action: 'rejected',
      rating: 1,
      reasons: ['Uncomfortable'],
      createdDaysAgo: 7,
    }),
    // Older rejection later overridden by newer acceptance (Light Blue Shirt + Black Jeans + Cardigan + Sneakers)
    makeFeedback(4, 5, P4_ID, {
      garmentIds: [P4_GARMENTS[3]._id, P4_GARMENTS[4]._id, P4_GARMENTS[9]._id, P4_GARMENTS[10]._id],
      occasion: 'Casual',
      action: 'rejected',
      rating: 2,
      createdDaysAgo: 30,
    }),
    makeFeedback(4, 6, P4_ID, {
      garmentIds: [P4_GARMENTS[3]._id, P4_GARMENTS[4]._id, P4_GARMENTS[9]._id, P4_GARMENTS[10]._id],
      occasion: 'Casual',
      action: 'accepted',
      rating: 5,
      reasons: ['Great color combination'],
      createdDaysAgo: 2,
    }),
    // Stale (>180 days) rejection that should NOT remain active under 180-day window
    makeFeedback(4, 7, P4_ID, {
      garmentIds: [P4_GARMENTS[2]._id, P4_GARMENTS[4]._id, P4_GARMENTS[9]._id, P4_GARMENTS[10]._id],
      occasion: 'Casual',
      action: 'rejected',
      rating: 1,
      createdDaysAgo: 220,
    }),
  ],
};

// ---------------------------------------------------------------------------
// Persona 5: Recent-Wear Saturation (All wearCount = 0 to isolate WearHistory penalty)
// ---------------------------------------------------------------------------
const P5_ID = 'synthetic-persona-05-recent-wear';
const P5_GARMENTS = [
  makeGarment(5, 1, P5_ID, { name: 'White Poplin Shirt', category: 'Shirt', color: 'White', style: 'smart-casual', wearCount: 0 }),
  makeGarment(5, 2, P5_ID, { name: 'Navy Pique Polo', category: 'Polo', color: 'Navy', style: 'smart-casual', wearCount: 0 }),
  makeGarment(5, 3, P5_ID, { name: 'Olive Supima Tee', category: 'T-shirt', color: 'Olive', style: 'casual', wearCount: 0 }),
  makeGarment(5, 4, P5_ID, { name: 'Light Blue Linen Shirt', category: 'Shirt', color: 'Light Blue', style: 'casual', wearCount: 0 }),
  makeGarment(5, 5, P5_ID, { name: 'Beige Tapered Chinos', category: 'Chinos', color: 'Beige', style: 'smart-casual', wearCount: 0 }),
  makeGarment(5, 6, P5_ID, { name: 'Navy Tailored Trousers', category: 'Trousers', color: 'Navy', style: 'smart-casual', wearCount: 0 }),
  makeGarment(5, 7, P5_ID, { name: 'Charcoal Straight Jeans', category: 'Jeans', color: 'Charcoal', style: 'casual', wearCount: 0 }),
  makeGarment(5, 8, P5_ID, { name: 'Black Everyday Jeans', category: 'Jeans', color: 'Black', style: 'casual', wearCount: 0 }),
  makeGarment(5, 9, P5_ID, { name: 'Tan Suede Jacket', category: 'Jacket', color: 'Tan', style: 'smart-casual', wearCount: 0 }),
  makeGarment(5, 10, P5_ID, { name: 'Navy Unstructured Blazer', category: 'Blazer', color: 'Navy', style: 'smart-casual', wearCount: 0 }),
  makeGarment(5, 11, P5_ID, { name: 'White Minimal Trainers', category: 'Sneakers', color: 'White', style: 'casual', wearCount: 0 }),
  makeGarment(5, 12, P5_ID, { name: 'Brown Leather Loafers', category: 'Loafers', color: 'Brown', style: 'smart-casual', wearCount: 0 }),
  makeGarment(5, 13, P5_ID, { name: 'Black Leather Belt', category: 'Belt', color: 'Black', style: 'classic', wearCount: 0 }),
  makeGarment(5, 14, P5_ID, { name: 'Grey Field Watch', category: 'Watch', color: 'Grey', style: 'minimal', wearCount: 0 }),
];

const PERSONA_5 = {
  personaId: P5_ID,
  personaLabel: 'Recent-Wear Saturation',
  isSynthetic: true,
  profile: makeProfile({
    userId: P5_ID,
    name: 'Synthetic Persona 05 (Recent-Wear Saturation)',
    stylePreferences: ['Smart Casual', 'Casual'],
    favoriteColors: ['Light Blue', 'Olive', 'Tan'],
    dislikedColors: [],
    preferredOccasions: ['Casual', 'Office'],
    preferredSeason: 'All-Season',
  }),
  garments: P5_GARMENTS,
  // Recent 5 wears target combinations likely ranked high by rules (neutral shirt/polo + chinos/trousers + shoes)
  wearHistory: [
    makeWearEntry(5, 1, P5_ID, {
      outfitTitle: 'White Poplin Shirt, Beige Tapered Chinos, Blazer & Loafers',
      occasion: 'Office',
      garments: [P5_GARMENTS[0]._id, P5_GARMENTS[4]._id, P5_GARMENTS[9]._id, P5_GARMENTS[11]._id, P5_GARMENTS[12]._id, P5_GARMENTS[13]._id],
      wornDaysAgo: 1,
    }),
    makeWearEntry(5, 2, P5_ID, {
      outfitTitle: 'White Poplin Shirt, Navy Tailored Trousers, Blazer & Loafers',
      occasion: 'Office',
      garments: [P5_GARMENTS[0]._id, P5_GARMENTS[5]._id, P5_GARMENTS[9]._id, P5_GARMENTS[11]._id, P5_GARMENTS[12]._id, P5_GARMENTS[13]._id],
      wornDaysAgo: 2,
    }),
    makeWearEntry(5, 3, P5_ID, {
      outfitTitle: 'White Poplin Shirt, Navy Tailored Trousers, Tan Jacket & Trainers',
      occasion: 'Casual',
      garments: [P5_GARMENTS[0]._id, P5_GARMENTS[5]._id, P5_GARMENTS[8]._id, P5_GARMENTS[10]._id],
      wornDaysAgo: 3,
    }),
    makeWearEntry(5, 4, P5_ID, {
      outfitTitle: 'White Poplin Shirt, Charcoal Straight Jeans, Tan Jacket & Trainers',
      occasion: 'Casual',
      garments: [P5_GARMENTS[0]._id, P5_GARMENTS[6]._id, P5_GARMENTS[8]._id, P5_GARMENTS[10]._id],
      wornDaysAgo: 4,
    }),
    makeWearEntry(5, 5, P5_ID, {
      outfitTitle: 'White Poplin Shirt, Black Everyday Jeans, Tan Jacket & Trainers',
      occasion: 'Casual',
      garments: [P5_GARMENTS[0]._id, P5_GARMENTS[7]._id, P5_GARMENTS[8]._id, P5_GARMENTS[10]._id],
      wornDaysAgo: 5,
    }),
  ],
  preferenceFeedback: [],
};

// ---------------------------------------------------------------------------
// Persona 6: Festive / Traditional Wardrobe
// ---------------------------------------------------------------------------
const P6_ID = 'synthetic-persona-06-festive-traditional';
const P6_GARMENTS = [
  makeGarment(6, 1, P6_ID, { name: 'Maroon Embroidered Kurta', category: 'Kurta', color: 'Maroon', style: 'ethnic', season: 'all-season' }),
  makeGarment(6, 2, P6_ID, { name: 'Ivory Silk Sherwani', category: 'Sherwani', color: 'Ivory', style: 'traditional', season: 'winter' }),
  makeGarment(6, 3, P6_ID, { name: 'Navy Jacquard Kurta', category: 'Kurta', color: 'Navy', style: 'ethnic', season: 'all-season' }),
  makeGarment(6, 4, P6_ID, { name: 'White Festive Dress Shirt', category: 'Shirt', color: 'White', style: 'formal', season: 'all-season' }),
  makeGarment(6, 5, P6_ID, { name: 'Burgundy Satin Shirt', category: 'Shirt', color: 'Burgundy', style: 'party', season: 'winter' }),
  makeGarment(6, 6, P6_ID, { name: 'Black Weekend Tee', category: 'T-shirt', color: 'Black', style: 'casual', season: 'summer' }),
  makeGarment(6, 7, P6_ID, { name: 'Charcoal Dress Trousers', category: 'Trousers', color: 'Charcoal', style: 'formal', season: 'all-season' }),
  makeGarment(6, 8, P6_ID, { name: 'Black Tailored Trousers', category: 'Trousers', color: 'Black', style: 'formal', season: 'all-season' }),
  makeGarment(6, 9, P6_ID, { name: 'Blue Casual Jeans', category: 'Jeans', color: 'Blue', style: 'casual', season: 'all-season' }),
  makeGarment(6, 10, P6_ID, { name: 'Navy Velvet Blazer', category: 'Blazer', color: 'Navy', style: 'formal', season: 'winter' }),
  makeGarment(6, 11, P6_ID, { name: 'Black Formal Coat', category: 'Coat', color: 'Black', style: 'classic', season: 'winter' }),
  makeGarment(6, 12, P6_ID, { name: 'Tan Ethnic Loafers', category: 'Loafers', color: 'Tan', style: 'classic', season: 'all-season' }),
  makeGarment(6, 13, P6_ID, { name: 'Black Patent Dress Shoes', category: 'Dress Shoes', color: 'Black', style: 'formal', season: 'all-season' }),
  makeGarment(6, 14, P6_ID, { name: 'White Low Sneakers', category: 'Sneakers', color: 'White', style: 'casual', season: 'all-season' }),
  makeGarment(6, 15, P6_ID, { name: 'Maroon Silk Pocket Square', category: 'Pocket Square', color: 'Maroon', style: 'classic', season: 'all-season' }),
  makeGarment(6, 16, P6_ID, { name: 'Brown Heritage Watch', category: 'Watch', color: 'Brown', style: 'classic', season: 'all-season' }),
];

const PERSONA_6 = {
  personaId: P6_ID,
  personaLabel: 'Festive / Traditional Wardrobe',
  isSynthetic: true,
  profile: makeProfile({
    userId: P6_ID,
    name: 'Synthetic Persona 06 (Festive Traditional)',
    stylePreferences: ['Ethnic', 'Classic'],
    favoriteColors: ['Maroon', 'Ivory', 'Navy'],
    dislikedColors: ['Blue'],
    favoriteCategories: ['Kurta', 'Sherwani', 'Blazer'],
    preferredOccasions: ['Wedding', 'Party'],
    preferredSeason: 'Winter',
    learnedSignals: {
      acceptedColors: { maroon: 3, ivory: 2 },
      rejectedColors: {},
      acceptedStyles: { ethnic: 3, classic: 2 },
      rejectedStyles: {},
      acceptedOccasions: { wedding: 4, party: 2 },
    },
  }),
  garments: P6_GARMENTS,
  wearHistory: [
    makeWearEntry(6, 1, P6_ID, {
      outfitTitle: 'Navy Jacquard Kurta & Tan Ethnic Loafers',
      occasion: 'Wedding',
      garments: [P6_GARMENTS[2]._id, P6_GARMENTS[11]._id, P6_GARMENTS[14]._id, P6_GARMENTS[15]._id],
      wornDaysAgo: 4,
    }),
  ],
  preferenceFeedback: [
    makeFeedback(6, 1, P6_ID, {
      garmentIds: [P6_GARMENTS[5]._id, P6_GARMENTS[8]._id, P6_GARMENTS[13]._id],
      occasion: 'Party',
      action: 'rejected',
      rating: 2,
      reasons: ['Too casual'],
      contextColors: ['Black', 'Blue'],
      contextStyles: ['casual'],
      createdDaysAgo: 8,
    }),
  ],
};

// ---------------------------------------------------------------------------
// Persona 7: Cold-Start / Sparse Wardrobe (< K candidates total)
// ---------------------------------------------------------------------------
const P7_ID = 'synthetic-persona-07-sparse-coldstart';
const P7_GARMENTS = [
  makeGarment(7, 1, P7_ID, { name: 'White Basic Tee', category: 'T-shirt', color: 'White', style: 'casual', season: 'all-season' }),
  makeGarment(7, 2, P7_ID, { name: 'Grey Everyday Hoodie', category: 'Hoodie', color: 'Grey', style: 'casual', season: 'winter' }),
  makeGarment(7, 3, P7_ID, { name: 'Denim Everyday Jeans', category: 'Jeans', color: 'Denim', style: 'casual', season: 'all-season' }),
  makeGarment(7, 4, P7_ID, { name: 'Khaki Casual Shorts', category: 'Shorts', color: 'Khaki', style: 'casual', season: 'summer' }),
  makeGarment(7, 5, P7_ID, { name: 'White Canvas Sneakers', category: 'Sneakers', color: 'White', style: 'casual', season: 'all-season' }),
];

const PERSONA_7 = {
  personaId: P7_ID,
  personaLabel: 'Cold-Start / Sparse Wardrobe',
  isSynthetic: true,
  profile: makeProfile({
    userId: P7_ID,
    name: 'Synthetic Persona 07 (Sparse Cold-Start)',
    stylePreferences: ['Casual'],
    favoriteColors: ['Grey', 'White'],
    dislikedColors: [],
    preferredOccasions: ['Casual'],
    preferredSeason: 'All-Season',
  }),
  garments: P7_GARMENTS,
  wearHistory: [],
  preferenceFeedback: [],
};

// ---------------------------------------------------------------------------
// Persona 8: Seasonal & Preference-Drift Conflict
// ---------------------------------------------------------------------------
const P8_ID = 'synthetic-persona-08-seasonal-drift';
const P8_GARMENTS = [
  makeGarment(8, 1, P8_ID, { name: 'White Heavy Knit Sweater', category: 'Sweater', color: 'White', style: 'classic', season: 'winter' }),
  makeGarment(8, 2, P8_ID, { name: 'Black Heavy Hoodie', category: 'Hoodie', color: 'Black', style: 'casual', season: 'winter' }),
  makeGarment(8, 3, P8_ID, { name: 'Olive Breathable Linen Shirt', category: 'Shirt', color: 'Olive', style: 'smart-casual', season: 'summer' }),
  makeGarment(8, 4, P8_ID, { name: 'Teal Cotton Crew Tee', category: 'T-shirt', color: 'Teal', style: 'casual', season: 'summer' }),
  makeGarment(8, 5, P8_ID, { name: 'Cream Breeze Polo', category: 'Polo', color: 'Cream', style: 'smart-casual', season: 'summer' }),
  makeGarment(8, 6, P8_ID, { name: 'Beige Linen Trousers', category: 'Trousers', color: 'Beige', style: 'smart-casual', season: 'summer' }),
  makeGarment(8, 7, P8_ID, { name: 'Khaki Summer Chinos', category: 'Chinos', color: 'Khaki', style: 'smart-casual', season: 'summer' }),
  makeGarment(8, 8, P8_ID, { name: 'Black Heavy Denim Jeans', category: 'Jeans', color: 'Black', style: 'casual', season: 'winter' }),
  makeGarment(8, 9, P8_ID, { name: 'Charcoal Wool Trousers', category: 'Trousers', color: 'Charcoal', style: 'formal', season: 'winter' }),
  makeGarment(8, 10, P8_ID, { name: 'Charcoal Overcoat', category: 'Coat', color: 'Charcoal', style: 'classic', season: 'winter' }),
  makeGarment(8, 11, P8_ID, { name: 'Beige Unlined Blazer', category: 'Blazer', color: 'Beige', style: 'smart-casual', season: 'summer' }),
  makeGarment(8, 12, P8_ID, { name: 'Tan Leather Sandals', category: 'Sandals', color: 'Tan', style: 'casual', season: 'summer' }),
  makeGarment(8, 13, P8_ID, { name: 'White Low Sneakers', category: 'Sneakers', color: 'White', style: 'casual', season: 'all-season' }),
  makeGarment(8, 14, P8_ID, { name: 'Brown Suede Loafers', category: 'Loafers', color: 'Brown', style: 'smart-casual', season: 'all-season' }),
  makeGarment(8, 15, P8_ID, { name: 'Brown Minimal Watch', category: 'Watch', color: 'Brown', style: 'minimal', season: 'all-season' }),
];

// Declared preference drift: formerly favored White/Black winter basics, now Summer preference favors Olive/Teal/Cream & dislikes Black
const PERSONA_8 = {
  personaId: P8_ID,
  personaLabel: 'Seasonal & Preference-Drift Conflict',
  isSynthetic: true,
  profile: makeProfile({
    userId: P8_ID,
    name: 'Synthetic Persona 08 (Seasonal Drift)',
    stylePreferences: ['Smart Casual'],
    favoriteColors: ['Olive', 'Teal', 'Cream'],
    dislikedColors: ['Black'],
    preferredOccasions: ['Casual', 'Office'],
    preferredSeason: 'Summer',
    learnedSignals: {
      acceptedColors: { olive: 2, teal: 2 },
      rejectedColors: { black: 2 },
      acceptedStyles: { 'smart-casual': 2 },
      rejectedStyles: { casual: 1 },
      acceptedOccasions: { casual: 2, office: 2 },
    },
  }),
  garments: P8_GARMENTS,
  wearHistory: [
    makeWearEntry(8, 1, P8_ID, {
      outfitTitle: 'Olive Breathable Linen Shirt, Black Heavy Denim Jeans & Beige Unlined Blazer',
      occasion: 'Casual',
      garments: [P8_GARMENTS[2]._id, P8_GARMENTS[7]._id, P8_GARMENTS[10]._id, P8_GARMENTS[11]._id],
      wornDaysAgo: 2,
    }),
  ],
  preferenceFeedback: [
    makeFeedback(8, 1, P8_ID, {
      garmentIds: [P8_GARMENTS[1]._id, P8_GARMENTS[5]._id, P8_GARMENTS[10]._id, P8_GARMENTS[11]._id],
      occasion: 'Casual',
      action: 'rejected',
      rating: 1,
      reasons: ['Too heavy for season'],
      contextColors: ['Black'],
      contextStyles: ['casual'],
      createdDaysAgo: 3,
    }),
  ],
};

export const SYNTHETIC_PERSONAS = [
  PERSONA_1,
  PERSONA_2,
  PERSONA_3,
  PERSONA_4,
  PERSONA_5,
  PERSONA_6,
  PERSONA_7,
  PERSONA_8,
];

export const PERSONAS_BY_ID = Object.fromEntries(
  SYNTHETIC_PERSONAS.map((p) => [p.personaId, p])
);

// ---------------------------------------------------------------------------
// Controlled Experimental Scenarios
// Held-out evaluation oracles remain strictly separated from engine inputs.
// ---------------------------------------------------------------------------
export const PRIMARY_SCENARIOS = [
  // Persona 1 — Minimalist Office (with feedback vs clean Office/Formal/Interview)
  {
    scenarioId: 'p1_office_feedback',
    personaId: P1_ID,
    occasion: 'Office',
    colorHint: null,
    seasonHint: null,
    hasFeedback: true,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['light blue', 'navy', 'charcoal'],
      targetStyles: ['formal', 'minimal', 'classic'],
      avoidColors: ['orange', 'yellow'],
      avoidCategories: ['t-shirt', 'jeans'],
      expectedSeason: null,
      heldOutNote: 'Held-out preference favors tailored neutral/cool palette and avoids orange/yellow or jeans/t-shirts at the office.',
    },
  },
  {
    scenarioId: 'p1_formal_clean',
    personaId: P1_ID,
    occasion: 'Formal',
    colorHint: null,
    seasonHint: 'Winter',
    hasFeedback: false,
    hasHistory: false,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['navy', 'charcoal', 'white'],
      targetStyles: ['formal', 'classic'],
      avoidColors: ['orange', 'yellow'],
      avoidCategories: ['t-shirt', 'jeans', 'sneakers'],
      expectedSeason: 'winter',
    },
  },
  {
    scenarioId: 'p1_interview_no_feedback',
    personaId: P1_ID,
    occasion: 'Interview',
    colorHint: null,
    seasonHint: null,
    hasFeedback: false,
    hasHistory: false,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['navy', 'white', 'charcoal'],
      targetStyles: ['formal', 'classic'],
      avoidColors: ['orange', 'yellow'],
      avoidCategories: ['jeans', 'sneakers', 't-shirt'],
      expectedSeason: null,
    },
  },

  // Persona 2 — Vibrant Streetwear / College
  {
    scenarioId: 'p2_college_feedback',
    personaId: P2_ID,
    occasion: 'College',
    colorHint: null,
    seasonHint: null,
    hasFeedback: true,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['olive', 'burgundy', 'mustard', 'cream'],
      targetStyles: ['streetwear'],
      avoidColors: ['pink'],
      avoidCategories: ['polo'],
      expectedSeason: null,
    },
  },
  {
    scenarioId: 'p2_casual_summer',
    personaId: P2_ID,
    occasion: 'Casual',
    colorHint: null,
    seasonHint: 'Summer',
    hasFeedback: true,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['olive', 'mustard'],
      targetStyles: ['streetwear', 'casual'],
      avoidColors: ['pink'],
      avoidCategories: ['boots'],
      expectedSeason: 'summer',
    },
  },
  {
    scenarioId: 'p2_party_winter',
    personaId: P2_ID,
    occasion: 'Party',
    colorHint: null,
    seasonHint: 'Winter',
    hasFeedback: false,
    hasHistory: false,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['burgundy', 'olive', 'cream'],
      targetStyles: ['streetwear', 'smart-casual'],
      avoidColors: ['pink'],
      avoidCategories: ['shorts'],
      expectedSeason: 'winter',
    },
  },

  // Persona 3 — Athleisure / Gym Hybrid
  {
    scenarioId: 'p3_gym_feedback',
    personaId: P3_ID,
    occasion: 'Gym',
    colorHint: null,
    seasonHint: 'Summer',
    hasFeedback: false,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['teal', 'black', 'navy'],
      targetStyles: ['sporty', 'athletic'],
      avoidColors: ['mustard'],
      avoidCategories: ['jeans', 'shirt', 'loafers'],
      expectedSeason: 'summer',
    },
  },
  {
    scenarioId: 'p3_casual_feedback',
    personaId: P3_ID,
    occasion: 'Casual',
    colorHint: null,
    seasonHint: 'Summer',
    hasFeedback: true,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['teal', 'grey', 'black'],
      targetStyles: ['sporty', 'athletic'],
      avoidColors: ['mustard'],
      avoidCategories: ['loafers'],
      expectedSeason: 'summer',
    },
  },
  {
    scenarioId: 'p3_other_clean',
    personaId: P3_ID,
    occasion: 'Other',
    colorHint: null,
    seasonHint: null,
    hasFeedback: false,
    hasHistory: false,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['teal', 'grey'],
      targetStyles: ['sporty', 'casual'],
      avoidColors: ['mustard'],
      avoidCategories: [],
      expectedSeason: null,
    },
  },

  // Persona 4 — Heavy Rejection Memory (non-fallback + forced all-rejected fallback)
  {
    scenarioId: 'p4_casual_heavy_rejection',
    personaId: P4_ID,
    occasion: 'Casual',
    colorHint: null,
    seasonHint: null,
    hasFeedback: true,
    hasHistory: false,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['olive', 'beige', 'tan'],
      targetStyles: ['smart-casual', 'classic'],
      avoidColors: [],
      avoidCategories: [],
      expectedSeason: null,
    },
  },
  {
    scenarioId: 'p4_office_no_feedback_control',
    personaId: P4_ID,
    occasion: 'Office',
    colorHint: null,
    seasonHint: null,
    hasFeedback: false,
    hasHistory: false,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['olive', 'beige', 'tan', 'navy'],
      targetStyles: ['smart-casual', 'classic', 'formal'],
      avoidColors: [],
      avoidCategories: ['jeans'],
      expectedSeason: null,
    },
  },
  {
    scenarioId: 'p4_formal_all_rejected_fallback',
    personaId: P4_ID,
    occasion: 'Formal',
    colorHint: null,
    seasonHint: null,
    hasFeedback: true,
    hasHistory: false,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: true,
    heldOutOracle: {
      targetColors: ['olive', 'beige', 'navy'],
      targetStyles: ['formal', 'smart-casual'],
      avoidColors: [],
      avoidCategories: ['jeans'],
      expectedSeason: null,
    },
  },

  // Persona 5 — Recent-Wear Saturation
  {
    scenarioId: 'p5_casual_saturated_history',
    personaId: P5_ID,
    occasion: 'Casual',
    colorHint: null,
    seasonHint: null,
    hasFeedback: false,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['light blue', 'olive', 'tan'],
      targetStyles: ['casual', 'smart-casual'],
      avoidColors: [],
      avoidCategories: [],
      expectedSeason: null,
    },
  },
  {
    scenarioId: 'p5_office_saturated_history',
    personaId: P5_ID,
    occasion: 'Office',
    colorHint: null,
    seasonHint: null,
    hasFeedback: false,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['light blue', 'olive', 'tan', 'navy'],
      targetStyles: ['smart-casual'],
      avoidColors: [],
      avoidCategories: ['jeans'],
      expectedSeason: null,
    },
  },

  // Persona 6 — Festive / Traditional
  {
    scenarioId: 'p6_wedding_traditional_winter',
    personaId: P6_ID,
    occasion: 'Wedding',
    colorHint: null,
    seasonHint: 'Winter',
    hasFeedback: true,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['maroon', 'ivory', 'navy'],
      targetStyles: ['ethnic', 'traditional', 'classic'],
      avoidColors: ['blue'],
      avoidCategories: ['t-shirt', 'jeans', 'sneakers'],
      expectedSeason: 'winter',
    },
  },
  {
    scenarioId: 'p6_party_festive',
    personaId: P6_ID,
    occasion: 'Party',
    colorHint: null,
    seasonHint: 'Winter',
    hasFeedback: true,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['maroon', 'burgundy', 'navy', 'ivory'],
      targetStyles: ['ethnic', 'party', 'classic'],
      avoidColors: ['blue'],
      avoidCategories: ['t-shirt', 'jeans'],
      expectedSeason: 'winter',
    },
  },

  // Persona 7 — Sparse Cold-Start (< K=5 candidates total)
  {
    scenarioId: 'p7_casual_sparse_lt_k',
    personaId: P7_ID,
    occasion: 'Casual',
    colorHint: null,
    seasonHint: null,
    hasFeedback: false,
    hasHistory: false,
    isSparseWardrobe: true,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['grey', 'white'],
      targetStyles: ['casual'],
      avoidColors: [],
      avoidCategories: [],
      expectedSeason: null,
    },
  },
  {
    scenarioId: 'p7_formal_sparse_fallback',
    personaId: P7_ID,
    occasion: 'Formal',
    colorHint: null,
    seasonHint: null,
    hasFeedback: false,
    hasHistory: false,
    isSparseWardrobe: true,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['grey', 'white'],
      targetStyles: ['casual'],
      avoidColors: [],
      avoidCategories: [],
      expectedSeason: null,
    },
  },

  // Persona 8 — Seasonal & Preference-Drift Conflict
  {
    scenarioId: 'p8_casual_summer_drift',
    personaId: P8_ID,
    occasion: 'Casual',
    colorHint: null,
    seasonHint: 'Summer',
    hasFeedback: true,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['olive', 'teal', 'cream'],
      targetStyles: ['smart-casual'],
      avoidColors: ['black'],
      avoidCategories: ['sweater', 'coat', 'hoodie'],
      expectedSeason: 'summer',
    },
  },
  {
    scenarioId: 'p8_office_summer_drift',
    personaId: P8_ID,
    occasion: 'Office',
    colorHint: null,
    seasonHint: 'Summer',
    hasFeedback: true,
    hasHistory: true,
    isSparseWardrobe: false,
    forceAllCandidatesRejected: false,
    heldOutOracle: {
      targetColors: ['olive', 'cream', 'beige'],
      targetStyles: ['smart-casual'],
      avoidColors: ['black'],
      avoidCategories: ['sweater', 'coat', 'hoodie', 'jeans'],
      expectedSeason: 'summer',
    },
  },
];

export const AUTO_OCCASION_SCENARIOS = SYNTHETIC_PERSONAS.map((persona) => ({
  scenarioId: `auto_${persona.personaId}`,
  personaId: persona.personaId,
  seasonHint:
    persona.profile.preferredSeason === 'All-Season'
      ? null
      : persona.profile.preferredSeason,
}));
