/**
 * VYBE Weather Styling, Layering, Accessory & Wardrobe Gap Service
 *
 * Inspects actual user wardrobe inventory and recommended outfit characteristics
 * against normalized Open-Meteo weather context. Evaluates footwear, outerwear,
 * occasion, and owned equivalents independently per outfit before suggesting any
 * missing essential/optional item for shopping.
 */

import { buildNormalizedCatalogSearchQuery } from './shoppingService.js';

const normalize = (val) => String(val || '').trim().toLowerCase();

const garmentSearchBlob = (garment) =>
  `${normalize(garment?.name)} ${normalize(garment?.category)} ${normalize(
    garment?.style
  )} ${normalize(garment?.season)} ${normalize(garment?.notes)}`.trim();

const WORD_BOUNDARY_TERMS = new Set([
  'cap',
  'caps',
  'hat',
  'hats',
  'tie',
  'ties',
  'sock',
  'socks',
]);

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const matchesAnyTerm = (blob, terms = []) =>
  terms.some((term) => {
    const clean = normalize(term);
    if (!clean) return false;
    if (WORD_BOUNDARY_TERMS.has(clean)) {
      return new RegExp(`\\b${escapeRegex(clean)}\\b`, 'i').test(blob);
    }
    return blob.includes(clean);
  });

/**
 * Inspects a concrete recommended outfit's garments, footwear, outerwear,
 * included accessories, and occasion so weather needs adapt per outfit.
 */
export const inspectOutfitCharacteristics = (outfit = null) => {
  let rawItems = Array.isArray(outfit?.items) ? [...outfit.items] : [];
  if (rawItems.length === 0 && outfit && typeof outfit === 'object') {
    const slotPairs = [
      ['top', outfit.top],
      ['bottom', outfit.bottom],
      ['outerwear', outfit.outerwear],
      ['shoes', outfit.shoes],
    ];
    rawItems = slotPairs
      .filter(([, g]) => Boolean(g && typeof g === 'object'))
      .map(([slot, garment]) => ({ slot, garment }));
  }

  const outfitGarments = rawItems
    .map((item) => item?.garment)
    .filter(Boolean);
  const occasion = normalize(outfit?.occasion || '');

  let hasOuterLayer = false;
  let hasWarmTopOrSweater = false;
  let hasRainOuterLayer = false;
  let hasShoesInOutfit = false;
  let isSandalsOrOpen = false;
  let isBoots = false;
  let isFormalLeatherShoe = false;
  let isWaterResistantFootwear = false;
  let isThermalInsulatedFootwear = false;
  let hasShorts = false;
  let outfitHasSocks = false;
  let outfitHasCap = false;
  let outfitHasBeanie = false;
  let outfitHasMuffler = false;
  let outfitHasGloves = false;
  let outfitHasUmbrella = false;
  let outfitHasSunglasses = false;
  const detectedFootwearNames = [];
  const detectedOuterwearNames = [];
  const detectedAccessoryNames = [];

  for (const item of rawItems) {
    const garment = item?.garment;
    if (!garment) continue;
    const slot = normalize(item?.slot);
    const cat = normalize(garment?.category);
    const blob = garmentSearchBlob(garment);
    const isFootwearSlot =
      slot === 'shoes' ||
      ['shoes', 'formal shoes'].includes(cat) ||
      matchesAnyTerm(blob, ['shoe', 'sneaker', 'trainer', 'oxford', 'derby', 'derbies', 'loafer', 'brogue', 'boot', 'sandal', 'slipper']);
    const isAccessorySlot =
      !isFootwearSlot &&
      (slot === 'accessory' ||
        ['accessory', 'accessories'].includes(cat) ||
        matchesAnyTerm(blob, ['beanie', 'baseball cap', 'sun cap', 'sun hat', 'visor', 'socks', 'sock', 'muffler', 'scarf', 'glove', 'mitten', 'umbrella', 'sunglass', 'belt', 'watch', 'tie']));

    if (
      !isAccessorySlot &&
      !isFootwearSlot &&
      (['jacket', 'coat', 'blazer'].includes(cat) ||
        matchesAnyTerm(blob, ['jacket', 'coat', 'blazer', 'trench', 'puffer', 'parka', 'windbreaker', 'cardigan']))
    ) {
      hasOuterLayer = true;
      detectedOuterwearNames.push(garment.name || cat || 'outerwear');
    }
    if (
      !isAccessorySlot &&
      !isFootwearSlot &&
      (['sweater', 'hoodie'].includes(cat) ||
        matchesAnyTerm(blob, ['sweater', 'sweatshirt', 'hoodie', 'cardigan', 'knit sweater', 'fleece pullover', 'pullover', 'thermal']))
    ) {
      hasWarmTopOrSweater = true;
      detectedOuterwearNames.push(garment.name || cat || 'mid-layer');
    }
    if (!isAccessorySlot && !isFootwearSlot && matchesAnyTerm(blob, ['rain jacket', 'raincoat', 'waterproof', 'water-resistant', 'windbreaker', 'trench'])) {
      hasRainOuterLayer = true;
    }
    if (cat === 'shorts' || /\bshorts\b/i.test(blob)) {
      hasShorts = true;
    }
    if (isFootwearSlot) {
      hasShoesInOutfit = true;
      detectedFootwearNames.push(garment.name || cat || 'shoes');
      if (matchesAnyTerm(blob, ['sandal', 'flip-flop', 'flip flop', 'slipper', 'chappal', 'floater', 'open-toe', 'open toe'])) {
        isSandalsOrOpen = true;
      }
      if (cat === 'formal shoes' || matchesAnyTerm(blob, ['formal shoe', 'dress shoe', 'oxford', 'derby', 'derbies', 'loafer', 'brogue', 'monk'])) {
        isFormalLeatherShoe = true;
      }
      if (matchesAnyTerm(blob, ['boot', 'chelsea', 'chukka', 'winter shoe', 'snow shoe'])) {
        isBoots = true;
        isWaterResistantFootwear = true;
      }
      if (matchesAnyTerm(blob, ['waterproof', 'water-resistant', 'rain shoe', 'rain boot'])) {
        isWaterResistantFootwear = true;
      }
      if (matchesAnyTerm(blob, ['thermal', 'fur-lined', 'fur lined', 'fleece-lined', 'fleece lined', 'wool-lined', 'wool lined', 'snow boot', 'insulated'])) {
        isThermalInsulatedFootwear = true;
      }
    }
    if (isAccessorySlot && garment.name) {
      detectedAccessoryNames.push(garment.name);
    }
    if (matchesAnyTerm(blob, ['socks', 'sock'])) outfitHasSocks = true;
    if (matchesAnyTerm(blob, ['beanie', 'wool cap', 'knit cap', 'winter cap'])) outfitHasBeanie = true;
    else if (matchesAnyTerm(blob, ['cap', 'sun hat', 'baseball cap', 'hat', 'visor'])) outfitHasCap = true;
    if (matchesAnyTerm(blob, ['muffler', 'scarf'])) outfitHasMuffler = true;
    if (matchesAnyTerm(blob, ['glove', 'mitten'])) outfitHasGloves = true;
    if (matchesAnyTerm(blob, ['umbrella'])) outfitHasUmbrella = true;
    if (matchesAnyTerm(blob, ['sunglass', 'shades', 'eyewear'])) outfitHasSunglasses = true;
  }

  const charParts = [];
  if (hasOuterLayer) charParts.push('includes outer layer');
  else if (hasWarmTopOrSweater) charParts.push('includes knit mid-layer');
  else charParts.push('unlayered top');

  if (isSandalsOrOpen) charParts.push('open/sandal footwear');
  else if (isThermalInsulatedFootwear) charParts.push('insulated footwear');
  else if (isBoots) charParts.push('closed protective boots');
  else if (isFormalLeatherShoe) charParts.push('formal leather dress shoes');
  else if (hasShoesInOutfit) charParts.push('closed everyday shoes');
  else charParts.push('footwear not yet paired');

  return {
    outfitGarments,
    occasion,
    hasOuterLayer,
    hasWarmTopOrSweater,
    hasRainOuterLayer,
    hasShoesInOutfit,
    isSandalsOrOpen,
    isBoots,
    isFormalLeatherShoe,
    isWaterResistantFootwear,
    isThermalInsulatedFootwear,
    hasShorts,
    outfitHasSocks,
    outfitHasCap,
    outfitHasBeanie,
    outfitHasMuffler,
    outfitHasGloves,
    outfitHasUmbrella,
    outfitHasSunglasses,
    detectedFootwearNames: [...new Set(detectedFootwearNames)],
    detectedOuterwearNames: [...new Set(detectedOuterwearNames)],
    detectedAccessoryNames: [...new Set(detectedAccessoryNames)],
    characteristicSummary: charParts.join(', '),
  };
};

const findOwnedGarmentMatch = (
  garments = [],
  { categories = [], keywords = [], excludeKeywords = [], seasons = [], preferredIds = new Set() }
) => {
  const catSet = new Set(categories.map(normalize));
  const seasonSet = new Set(seasons.map(normalize));

  let bestMatch = null;
  let bestRank = -1;
  for (const garment of garments) {
    const gCat = normalize(garment?.category);
    const gSeason = normalize(garment?.season);
    const gId = String(garment?._id || '');
    const blob = garmentSearchBlob(garment);
    if (excludeKeywords.length > 0 && matchesAnyTerm(blob, excludeKeywords)) {
      continue;
    }
    const catMatch = catSet.size > 0 && catSet.has(gCat);
    const kwMatch = keywords.length > 0 && matchesAnyTerm(blob, keywords);

    if (!catMatch && !kwMatch) continue;

    // Prefer: (1) item already paired in the outfit, (2) exact category match, (3) matching season
    const rank =
      (gId && preferredIds.has(gId) ? 4 : 0) +
      (catMatch ? 2 : 0) +
      (seasonSet.size > 0 && seasonSet.has(gSeason) ? 1 : 0);

    if (rank > bestRank) {
      bestRank = rank;
      bestMatch = garment;
    }
  }
  return bestMatch;
};

const formalTailoredOccasion = (occasion) =>
  ['formal', 'interview', 'wedding'].includes(normalize(occasion));

export const evaluateWarmSockEligibility = ({
  weather,
  outfit = null,
  outfitProfile,
}) => {
  if (!weather?.flags?.isVeryCold && !weather?.flags?.isCold) {
    return { eligible: false, reason: 'temperature_not_cold' };
  }
  if (outfitProfile.isSandalsOrOpen) {
    return { eligible: false, reason: 'open_sandal_footwear_incompatible' };
  }
  if (outfitProfile.isThermalInsulatedFootwear) {
    return { eligible: false, reason: 'thermal_insulated_footwear_already_present' };
  }
  if (outfitProfile.isBoots) {
    return { eligible: false, reason: 'closed_boot_protection_already_present' };
  }
  if (outfitProfile.outfitHasSocks) {
    return { eligible: false, reason: 'outfit_already_includes_socks' };
  }
  if (outfit && !outfitProfile.hasShoesInOutfit && !weather?.flags?.isVeryCold) {
    return { eligible: false, reason: 'no_footwear_paired_yet' };
  }

  const feels = Number(weather.feelsLikeC ?? weather.temperatureC ?? 15);
  const hasActiveChillOrWet = Boolean(
    weather.flags?.isVeryCold ||
      weather.flags?.isWindy ||
      weather.flags?.isRainy ||
      feels <= 9
  );

  if (!hasActiveChillOrWet) {
    return {
      eligible: false,
      reason: outfitProfile.isFormalLeatherShoe
        ? 'calm_moderate_cold_formal_footwear_no_thermal_deficit'
        : 'calm_moderate_cold_no_wind_or_damp_deficit',
    };
  }

  if (outfitProfile.isFormalLeatherShoe && !weather.flags?.isVeryCold) {
    return { eligible: false, reason: 'formal_dress_footwear_covered_above_freezing' };
  }

  return {
    eligible: true,
    reason: weather.flags?.isVeryCold
      ? 'very_cold_thermal_foot_protection_needed'
      : 'chilly_windy_or_damp_lightweight_footwear_protection',
  };
};

const WEATHER_ITEM_SPECS = [
  {
    key: 'outer_coat_or_jacket',
    label: 'Warm Jacket or Coat',
    slot: 'outerwear',
    categories: ['coat', 'jacket', 'blazer'],
    keywords: ['coat', 'jacket', 'puffer', 'parka', 'trench', 'wool coat', 'wool jacket', 'fleece jacket'],
    excludeKeywords: ['socks', 'sock', 'beanie', 'cap', 'muffler', 'scarf', 'glove', 'shoe', 'boot', 'sandal'],
    seasons: ['winter'],
    supportedCategory: true,
    when: (w) => Boolean(w?.flags?.isVeryCold || w?.flags?.isCold),
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.hasOuterLayer,
    importance: () => 'essential',
    reason: (w) =>
      `Needed to block chill at ${Math.round(w.feelsLikeC ?? w.temperatureC)}°C.`,
  },
  {
    key: 'warm_mid_layer',
    label: 'Sweater or Sweatshirt',
    slot: 'top',
    categories: ['sweater', 'hoodie'],
    keywords: ['sweater', 'sweatshirt', 'hoodie', 'cardigan', 'knit sweater', 'fleece pullover', 'pullover'],
    excludeKeywords: ['socks', 'sock', 'beanie', 'cap', 'muffler', 'scarf', 'glove', 'shoe', 'boot', 'sandal'],
    seasons: ['winter'],
    supportedCategory: true,
    when: (w) => Boolean(w?.flags?.isVeryCold || w?.flags?.isCold),
    shouldRecommendWhenMissing: (w, { outfit, outfitProfile }) => {
      if (
        outfit &&
        !w?.flags?.isVeryCold &&
        Number(w.feelsLikeC ?? w.temperatureC ?? 15) >= 11 &&
        (outfitProfile.hasOuterLayer || outfitProfile.hasWarmTopOrSweater)
      ) {
        return false;
      }
      return true;
    },
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.hasWarmTopOrSweater,
    importance: (w) => (w?.flags?.isVeryCold ? 'essential' : 'optional'),
    reason: () => 'Adds an insulating mid-layer that can be adjusted indoors.',
  },
  {
    key: 'thermal_wear',
    label: 'Thermal Inner Layer',
    slot: 'top',
    categories: [],
    keywords: ['thermal', 'inner wear', 'innerwear', 'base layer', 'heattech', 'warmer'],
    seasons: ['winter'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isVeryCold),
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.isThermalInsulatedFootwear && outfitProfile.hasWarmTopOrSweater,
    importance: () => 'essential',
    reason: (w) =>
      `Recommended base warmth when feels-like temperature drops to ${Math.round(
        w.feelsLikeC ?? w.temperatureC
      )}°C.`,
  },
  {
    key: 'warm_socks',
    label: 'Warm Wool Socks',
    slot: 'accessory',
    categories: [],
    keywords: [
      'warm socks',
      'wool socks',
      'merino socks',
      'thermal socks',
      'winter socks',
      'fleece socks',
      'thick socks',
      'crew socks',
      'socks',
      'sock',
    ],
    excludeKeywords: ['no-show', 'no show', 'invisible sock'],
    seasons: ['winter'],
    supportedCategory: false,
    when: (w, { outfit, outfitProfile }) =>
      evaluateWarmSockEligibility({ weather: w, outfit, outfitProfile }).eligible,
    isSatisfiedByOutfit: ({ outfitProfile }) =>
      outfitProfile.outfitHasSocks || outfitProfile.isThermalInsulatedFootwear || outfitProfile.isBoots,
    importance: (w) => (w?.flags?.isVeryCold ? 'essential' : 'optional'),
    reason: (w, { outfitProfile }) =>
      outfitProfile?.hasShoesInOutfit
        ? `Adds thermal foot insulation at ${Math.round(w.feelsLikeC ?? w.temperatureC)}°C with your lightweight shoes.`
        : `Keeps feet insulated against ${Math.round(w.feelsLikeC ?? w.temperatureC)}°C cold air.`,
  },
  {
    key: 'cold_beanie',
    label: 'Warm Knit Beanie',
    slot: 'accessory',
    categories: [],
    keywords: ['beanie', 'wool cap', 'knit cap', 'winter cap'],
    excludeKeywords: ['sun hat', 'baseball cap', 'visor'],
    seasons: ['winter'],
    supportedCategory: false,
    when: (w, { outfitProfile }) => {
      if (formalTailoredOccasion(outfitProfile.occasion)) return false;
      const feels = Number(w.feelsLikeC ?? w.temperatureC ?? 15);
      return Boolean(
        w?.flags?.isVeryCold ||
          (w?.flags?.isCold && (w?.flags?.isWindy || feels <= 11))
      );
    },
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.outfitHasBeanie,
    importance: (w) => (w?.flags?.isVeryCold ? 'essential' : 'optional'),
    reason: (w) =>
      `Provides head insulation against ${Math.round(w.feelsLikeC ?? w.temperatureC)}°C cold${
        w?.flags?.isWindy ? ` and ${w.windSpeedKmh} km/h wind chill` : ''
      }.`,
  },
  {
    key: 'cold_muffler',
    label: 'Warm Wool Muffler',
    slot: 'accessory',
    categories: [],
    keywords: ['muffler', 'scarf', 'neck warmer'],
    seasons: ['winter'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isVeryCold || (w?.flags?.isCold && w?.flags?.isWindy)),
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.outfitHasMuffler,
    importance: () => 'optional',
    reason: () => 'Blocks cold wind chill around the neck.',
  },
  {
    key: 'gloves',
    label: 'Warm Gloves',
    slot: 'accessory',
    categories: [],
    keywords: ['gloves', 'glove', 'mitten'],
    seasons: ['winter'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isVeryCold),
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.outfitHasGloves,
    importance: () => 'essential',
    reason: () => 'Essential hand protection in very cold temperatures.',
  },
  {
    key: 'light_wind_layer',
    label: 'Light Jacket or Windbreaker',
    slot: 'outerwear',
    categories: ['jacket', 'blazer', 'hoodie'],
    keywords: ['windbreaker', 'jacket', 'overshirt', 'cardigan', 'hoodie'],
    seasons: ['all-season', 'winter', 'monsoon'],
    supportedCategory: true,
    when: (w, { outfit, outfitProfile }) => {
      if (w?.flags?.isCold || w?.flags?.isVeryCold || w?.flags?.isRainy) return false;
      if (!w?.flags?.isCool && !w?.flags?.isWindy) return false;
      // Mild breezy day when outfit already carries an outer layer does not need another jacket
      if (outfit && !w?.flags?.isWindy && outfitProfile.hasOuterLayer) return false;
      return true;
    },
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.hasOuterLayer,
    importance: (w) => (w?.flags?.isWindy ? 'essential' : 'optional'),
    reason: (w) =>
      w?.flags?.isWindy
        ? `Cuts wind chill around ${w.windSpeedKmh} km/h.`
        : 'Easy outer layer for cool outdoor periods.',
  },
  {
    key: 'rain_jacket',
    label: 'Waterproof Rain Jacket',
    slot: 'outerwear',
    categories: [],
    keywords: ['rain jacket', 'raincoat', 'waterproof', 'water-resistant', 'windbreaker', 'trench'],
    seasons: ['monsoon'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isRainy),
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.hasRainOuterLayer,
    importance: () => 'essential',
    reason: (w) =>
      typeof w?.precipProbPct === 'number'
        ? `Rain chance is ${w.precipProbPct}%; keeps your inner layers dry.`
        : 'Protects against active rain or drizzle.',
  },
  {
    key: 'umbrella',
    label: 'Windproof Umbrella',
    slot: 'accessory',
    categories: [],
    keywords: ['umbrella'],
    seasons: ['monsoon'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isRainy),
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.outfitHasUmbrella,
    importance: () => 'essential',
    reason: () => 'Essential portable rain protection during showers.',
  },
  {
    key: 'water_resistant_shoes',
    label: 'Water-Resistant Footwear',
    slot: 'shoes',
    categories: [],
    keywords: ['waterproof', 'water-resistant', 'rain shoes', 'rain boots', 'boots'],
    seasons: ['monsoon'],
    supportedCategory: true,
    when: (w) => Boolean(w?.flags?.isRainy),
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.isWaterResistantFootwear,
    importance: () => 'essential',
    reason: () => 'Prevents wet feet and slipping on damp surfaces.',
  },
  {
    key: 'sunglasses',
    label: 'UV Protection Sunglasses',
    slot: 'accessory',
    categories: [],
    keywords: ['sunglasses', 'shades', 'eyewear'],
    seasons: ['summer'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isHighUv || (w?.flags?.isHot && !w?.flags?.isRainy)),
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.outfitHasSunglasses,
    importance: (w) => (w?.flags?.isHighUv ? 'essential' : 'optional'),
    reason: (w) =>
      typeof w?.uvIndex === 'number' && w.uvIndex >= 6
        ? `High UV index (${w.uvIndex}); protects eyes outdoors.`
        : 'Comfortable glare protection in bright weather.',
  },
  {
    key: 'sun_cap',
    label: 'Breathable Sun Cap',
    slot: 'accessory',
    categories: [],
    keywords: ['baseball cap', 'sun cap', 'sun hat', 'cap', 'hat', 'visor'],
    excludeKeywords: ['beanie', 'wool cap', 'knit cap', 'winter cap'],
    seasons: ['summer'],
    supportedCategory: false,
    when: (w, { outfitProfile }) => {
      if (formalTailoredOccasion(outfitProfile.occasion)) return false;
      return Boolean(w?.flags?.isHighUv || (w?.flags?.isHot && !w?.flags?.isRainy));
    },
    isSatisfiedByOutfit: ({ outfitProfile }) => outfitProfile.outfitHasCap,
    importance: (w) => (Number(w?.uvIndex) >= 9 ? 'essential' : 'optional'),
    reason: (w) =>
      typeof w?.uvIndex === 'number' && w.uvIndex >= 6
        ? `Shields head and face outdoors during high UV (${w.uvIndex}).`
        : 'Reduces direct sun exposure during peak daytime hours.',
  },
];

export const analyzeWeatherWardrobeNeeds = ({
  garments = [],
  outfit = null,
  weatherContext = null,
} = {}) => {
  if (!weatherContext || !weatherContext.ok) {
    return null;
  }

  const outfitProfile = inspectOutfitCharacteristics(outfit);
  const outfitIds = new Set(
    (outfit?.items || [])
      .map((item) => String(item?.garment?._id || ''))
      .filter(Boolean)
  );

  // Merge outfit garments so accessories already included on the outfit count as owned/included
  const combinedInventory = [...garments];
  const seenInvIds = new Set(garments.map((g) => String(g?._id || '')).filter(Boolean));
  for (const og of outfitProfile.outfitGarments) {
    const ogId = String(og?._id || '');
    if (ogId && seenInvIds.has(ogId)) continue;
    combinedInventory.push(og);
  }

  const ownedAdditions = [];
  const missingEssentials = [];
  const missingOptional = [];
  const outfitOccasion = outfit?.occasion || 'Casual';

  for (const spec of WEATHER_ITEM_SPECS) {
    if (!spec.when(weatherContext, { outfit, outfitProfile, garments: combinedInventory })) {
      continue;
    }

    const satisfiedByOutfit =
      typeof spec.isSatisfiedByOutfit === 'function' &&
      Boolean(spec.isSatisfiedByOutfit({ outfit, outfitProfile }));
    const matchedGarment = findOwnedGarmentMatch(combinedInventory, {
      ...spec,
      preferredIds: outfitIds,
    });
    const importance = spec.importance(weatherContext, { outfit, outfitProfile });
    const reason = spec.reason(weatherContext, { outfit, outfitProfile });
    const searchQuery = buildNormalizedCatalogSearchQuery({
      slot: spec.slot,
      label: spec.label,
      occasion: outfitOccasion,
    });

    if (matchedGarment || satisfiedByOutfit) {
      const displayGarment = matchedGarment || outfitProfile.outfitGarments.find((g) => {
        const blob = garmentSearchBlob(g);
        return matchesAnyTerm(blob, spec.keywords);
      }) || { _id: `outfit-${spec.key}`, name: spec.label, category: spec.slot, color: '' };

      ownedAdditions.push({
        key: spec.key,
        label: spec.label,
        slot: spec.slot,
        importance,
        owned: true,
        alreadyInOutfit:
          Boolean(outfitIds.has(String(displayGarment._id || ''))) ||
          (matchedGarment ? false : satisfiedByOutfit),
        garment: {
          _id: displayGarment._id,
          name: displayGarment.name,
          category: displayGarment.category,
          color: displayGarment.color,
        },
        reason,
      });
    } else {
      if (
        typeof spec.shouldRecommendWhenMissing === 'function' &&
        !spec.shouldRecommendWhenMissing(weatherContext, { outfit, outfitProfile })
      ) {
        continue;
      }
      const gapItem = {
        key: spec.key,
        slot: spec.slot,
        label: spec.label,
        reason,
        weatherCondition: weatherContext.summaryText || (weatherContext.conditionTags || []).join(', '),
        outfitCharacteristic: outfitProfile.characteristicSummary,
        priority: importance === 'essential' ? 'high' : 'recommended',
        importance,
        owned: false,
        ownedEquivalent: false,
        supportedWardrobeCategory: spec.supportedCategory,
        weatherGap: true,
        searchQuery,
      };
      if (importance === 'essential') {
        missingEssentials.push(gapItem);
      } else {
        missingOptional.push(gapItem);
      }
    }
  }

  const outfitGarments = outfitProfile.outfitGarments;
  const outfitBlob = outfitGarments.map(garmentSearchBlob).join(' ');
  const layeringNotes = [];

  if (weatherContext.flags?.isVeryCold || weatherContext.flags?.isCold) {
    const hasLayer = outfitProfile.hasOuterLayer || outfitProfile.hasWarmTopOrSweater;
    layeringNotes.push(
      hasLayer
        ? 'Your selected look includes warm outer or knit layering suited for chilly air.'
        : 'Your current pieces lack a heavy warm layer for these temperatures.'
    );
  } else if (weatherContext.flags?.isHot || weatherContext.flags?.isHumid) {
    const hasBreathable = matchesAnyTerm(outfitBlob, ['linen', 'cotton', 't-shirt', 'shirt', 'polo', 'shorts', 'breathable', 'summer']);
    const hasHeavy = matchesAnyTerm(outfitBlob, ['wool', 'fleece', 'puffer', 'coat', 'heavy', 'thermal', 'sweater']);
    if (hasHeavy) {
      layeringNotes.push('Warning: heavy winter fabrics may feel overly warm in this heat.');
    } else {
      layeringNotes.push(
        hasBreathable
          ? 'Lighter breathable fabrics keep the outfit comfortable in warm/humid air.'
          : 'Stick to breathable single-layer styling with minimal heavy outerwear.'
      );
    }
  } else if (weatherContext.flags?.isRainy) {
    layeringNotes.push(
      outfitProfile.hasRainOuterLayer || outfitProfile.isWaterResistantFootwear
        ? 'Your outfit already includes rain-compatible protection for damp weather.'
        : 'Water-resistant protection and closed footwear are recommended given the rain forecast.'
    );
  } else if (weatherContext.flags?.isWindy) {
    layeringNotes.push(
      outfitProfile.hasOuterLayer
        ? 'Your outer layer helps block gusts outdoors.'
        : 'A wind-blocking outer layer improves comfort against stronger gusts.'
    );
  } else {
    layeringNotes.push('Moderate conditions allow comfortable everyday layering.');
  }

  return {
    tempBand: weatherContext.tempBand,
    conditionTags: weatherContext.conditionTags,
    inferredSeason: weatherContext.inferredSeason,
    summaryText: weatherContext.summaryText,
    attribution: weatherContext.attribution,
    outfitCharacteristic: outfitProfile.characteristicSummary,
    layeringGuidance: layeringNotes.join(' '),
    ownedAdditions,
    missingEssentials,
    missingOptional,
    hourlyComfortNote: buildHourlySwingNote(weatherContext, outfitGarments),
  };
};

export const buildHourlySwingNote = (weatherContext, outfitGarments = []) => {
  const periods = Array.isArray(weatherContext?.hourlySummary)
    ? weatherContext.hourlySummary
    : [];
  if (periods.length < 2) return '';

  const afternoon = periods.find((p) => p.period === 'Afternoon');
  const morning = periods.find((p) => p.period === 'Morning');
  const evening = periods.find((p) => p.period === 'Evening');

  const temps = periods
    .map((p) => p.feelsLikeC ?? p.temperatureC)
    .filter((t) => typeof t === 'number');
  if (temps.length < 2) return '';

  const swing = Math.round(Math.max(...temps) - Math.min(...temps));
  const hasOuter = outfitGarments.some((g) =>
    ['jacket', 'coat', 'blazer', 'hoodie', 'sweater'].includes(normalize(g?.category))
  );

  if (swing >= 6 && afternoon && (morning || evening)) {
    const peak = Math.round(afternoon.feelsLikeC ?? afternoon.temperatureC);
    const coolPt = morning || evening;
    const low = Math.round(coolPt.feelsLikeC ?? coolPt.temperatureC);
    return hasOuter
      ? `Temperatures range from ${low}°C (${coolPt.period.toLowerCase()}) to ${peak}°C (afternoon), so removable outer layers work well.`
      : `Temperatures range from ${low}°C (${coolPt.period.toLowerCase()}) to ${peak}°C (afternoon)—consider carrying a light removable layer.`;
  }

  return '';
};

/**
 * Evaluates comfort for a specific forecast period such as "afternoon", "morning", or "evening".
 */
export const evaluateOutfitForForecastPeriod = ({
  outfit = null,
  weatherContext = null,
  periodName = 'Afternoon',
} = {}) => {
  if (!weatherContext?.ok) {
    return null;
  }

  const periods = Array.isArray(weatherContext.hourlySummary)
    ? weatherContext.hourlySummary
    : [];
  const target =
    periods.find((p) => normalize(p.period) === normalize(periodName)) || null;
  if (!target) {
    return null;
  }

  const garments = (outfit?.items || []).map((i) => i?.garment).filter(Boolean);
  const blob = garments.map(garmentSearchBlob).join(' ');
  const feels = Math.round(target.feelsLikeC ?? target.temperatureC);
  const hasHeavyOrOuter = garments.some((g) =>
    ['jacket', 'coat', 'blazer', 'hoodie', 'sweater'].includes(normalize(g?.category))
  ) || matchesAnyTerm(blob, ['wool', 'fleece', 'puffer', 'heavy', 'thermal']);

  let verdict;
  if (feels >= 29) {
    verdict = hasHeavyOrOuter
      ? `The ${target.period.toLowerCase()} feels around ${feels}°C (${target.conditionLabel.toLowerCase()}), so remove the heavy outer layer/sweater and stick to a breathable base top to stay comfortable.`
      : `Yes, it should stay comfortable in the ${target.period.toLowerCase()} around ${feels}°C (${target.conditionLabel.toLowerCase()}).`;
  } else if (feels <= 14) {
    verdict = hasHeavyOrOuter
      ? `Yes, your layered pieces fit the ${target.period.toLowerCase()} forecast around ${feels}°C.`
      : `The ${target.period.toLowerCase()} stays cool around ${feels}°C, so adding a jacket or sweater is recommended.`;
  } else {
    verdict = `Yes, this combination suits the ${target.period.toLowerCase()} forecast around ${feels}°C (${target.conditionLabel.toLowerCase()}).`;
  }

  if (target.flags?.isRainy) {
    verdict += ` Rain chance is ${target.precipProbPct ?? 'elevated'}%—carry rain protection.`;
  } else if (target.flags?.isHighUv) {
    verdict += ` UV reaches ${target.uvIndex}, so sunglasses or a cap help outdoors.`;
  }

  return verdict;
};

/**
 * Merges unowned weather essentials and genuinely needed optional gaps into
 * outfit.missingItems while preventing duplicates, preserving rich weather/outfit
 * rationale metadata, and never inventing items when none are needed.
 */
export const mergeWeatherMissingItems = (
  existingMissingItems = [],
  weatherAnalysis = null,
  { maxWeatherShoppingItems = null } = {}
) => {
  if (!weatherAnalysis) return existingMissingItems;

  const merged = [...existingMissingItems];
  const seenLabels = new Set(merged.map((m) => normalize(m?.label)));
  const seenNeedKeys = new Set(merged.map((m) => normalize(m?.key)).filter(Boolean));
  const hasExistingShoeGap = merged.some((m) => normalize(m?.slot) === 'shoes');

  const weatherCandidates = [
    ...(weatherAnalysis.missingEssentials || []),
    ...(weatherAnalysis.missingOptional || []),
  ];

  const hasExplicitCap =
    typeof maxWeatherShoppingItems === 'number' &&
    Number.isFinite(maxWeatherShoppingItems) &&
    maxWeatherShoppingItems > 0;

  let added = 0;
  for (const item of weatherCandidates) {
    if (hasExplicitCap && added >= maxWeatherShoppingItems) break;
    const keyLabel = normalize(item.label);
    const needKey = normalize(item.key);
    if (!keyLabel || seenLabels.has(keyLabel) || (needKey && seenNeedKeys.has(needKey))) {
      continue;
    }
    // Avoid suggesting two separate shoe purchases for the same outfit unless specifically waterproof
    if (
      normalize(item.slot) === 'shoes' &&
      hasExistingShoeGap &&
      needKey !== 'water_resistant_shoes'
    ) {
      continue;
    }
    seenLabels.add(keyLabel);
    if (needKey) seenNeedKeys.add(needKey);
    merged.push({
      ...(item.key ? { key: item.key } : {}),
      slot: item.slot,
      label: item.label,
      reason: item.reason,
      priority: item.priority,
      importance: item.importance,
      weatherGap: true,
      ownedEquivalent: Boolean(item.ownedEquivalent),
      ...(item.weatherCondition ? { weatherCondition: item.weatherCondition } : {}),
      ...(item.outfitCharacteristic
        ? { outfitCharacteristic: item.outfitCharacteristic }
        : {}),
      ...(item.searchQuery ? { searchQuery: item.searchQuery } : {}),
    });
    added += 1;
  }

  return merged;
};
