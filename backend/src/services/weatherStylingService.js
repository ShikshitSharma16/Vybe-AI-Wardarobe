/**
 * VYBE Weather Styling, Layering, Accessory & Wardrobe Gap Service
 *
 * Inspects actual user wardrobe inventory and outfit selections against normalized
 * Open-Meteo weather context. Strictly separates owned wardrobe additions from
 * genuinely missing essential/optional items and prepares shopping-compatible slots.
 */

const normalize = (val) => String(val || '').trim().toLowerCase();

const garmentSearchBlob = (garment) =>
  `${normalize(garment?.name)} ${normalize(garment?.category)} ${normalize(
    garment?.style
  )} ${normalize(garment?.season)} ${normalize(garment?.notes)}`.trim();

const matchesAnyTerm = (blob, terms = []) =>
  terms.some((term) => blob.includes(normalize(term)));

const findOwnedGarmentMatch = (garments = [], { categories = [], keywords = [], seasons = [] }) => {
  const catSet = new Set(categories.map(normalize));
  const seasonSet = new Set(seasons.map(normalize));

  // First pass: exact category or strong keyword match (prefer season match if present)
  let fallbackMatch = null;
  for (const garment of garments) {
    const gCat = normalize(garment?.category);
    const gSeason = normalize(garment?.season);
    const blob = garmentSearchBlob(garment);
    const catMatch = catSet.size > 0 && catSet.has(gCat);
    const kwMatch = keywords.length > 0 && matchesAnyTerm(blob, keywords);

    if (!catMatch && !kwMatch) continue;
    if (seasonSet.size > 0 && seasonSet.has(gSeason)) {
      return garment;
    }
    if (!fallbackMatch) {
      fallbackMatch = garment;
    }
  }
  return fallbackMatch;
};

const WEATHER_ITEM_SPECS = [
  {
    key: 'outer_coat_or_jacket',
    label: 'Warm Jacket or Coat',
    slot: 'outerwear',
    categories: ['coat', 'jacket', 'blazer'],
    keywords: ['coat', 'jacket', 'puffer', 'parka', 'trench', 'wool', 'fleece'],
    seasons: ['winter'],
    supportedCategory: true,
    when: (w) => Boolean(w?.flags?.isVeryCold || w?.flags?.isCold),
    importance: () => 'essential',
    reason: (w) =>
      `Needed to block chill at ${Math.round(w.feelsLikeC ?? w.temperatureC)}°C.`,
  },
  {
    key: 'warm_mid_layer',
    label: 'Sweater or Sweatshirt',
    slot: 'top',
    categories: ['sweater', 'hoodie'],
    keywords: ['sweater', 'sweatshirt', 'hoodie', 'cardigan', 'knit', 'fleece', 'pullover'],
    seasons: ['winter'],
    supportedCategory: true,
    when: (w) => Boolean(w?.flags?.isVeryCold || w?.flags?.isCold),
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
    keywords: ['warm socks', 'wool socks', 'thermal socks', 'winter socks', 'socks'],
    seasons: ['winter'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isVeryCold || w?.flags?.isCold),
    importance: (w) => (w?.flags?.isVeryCold ? 'essential' : 'optional'),
    reason: () => 'Keeps feet warm with closed footwear in cold air.',
  },
  {
    key: 'beanie_muffler',
    label: 'Beanie and Muffler',
    slot: 'accessory',
    categories: [],
    keywords: ['beanie', 'wool cap', 'knit cap', 'muffler', 'scarf'],
    seasons: ['winter'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isVeryCold || (w?.flags?.isCold && w?.flags?.isWindy)),
    importance: (w) => (w?.flags?.isVeryCold ? 'essential' : 'optional'),
    reason: () => 'Protects head and neck against cold wind chill.',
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
    when: (w) => Boolean(w?.flags?.isCool || w?.flags?.isWindy) && !w?.flags?.isCold && !w?.flags?.isVeryCold && !w?.flags?.isRainy,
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
    when: (w) => Boolean(w?.flags?.isHighUv || w?.flags?.isHot),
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
    keywords: ['cap', 'sun hat', 'baseball cap', 'hat', 'visor'],
    seasons: ['summer'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isHighUv || (w?.flags?.isHot && !w?.flags?.isRainy)),
    importance: () => 'optional',
    reason: () => 'Reduces direct sun exposure during peak daytime hours.',
  },
  {
    key: 'regular_socks',
    label: 'Breathable Regular Socks',
    slot: 'accessory',
    categories: [],
    keywords: ['socks', 'ankle socks', 'cotton socks'],
    seasons: ['all-season', 'summer'],
    supportedCategory: false,
    when: (w) => Boolean(w?.flags?.isWarm || w?.flags?.isHot || w?.flags?.isCool || w?.flags?.isRainy) && !w?.flags?.isCold && !w?.flags?.isVeryCold,
    importance: () => 'optional',
    reason: () => 'Keeps closed footwear comfortable and dry.',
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

  const outfitIds = new Set(
    (outfit?.items || [])
      .map((item) => String(item?.garment?._id || ''))
      .filter(Boolean)
  );

  const ownedAdditions = [];
  const missingEssentials = [];
  const missingOptional = [];

  for (const spec of WEATHER_ITEM_SPECS) {
    if (!spec.when(weatherContext)) continue;

    // For rain footwear, also treat closed non-suede leather/formal shoes as fallback only if tagged/matched
    const matchedGarment = findOwnedGarmentMatch(garments, spec);
    const importance = spec.importance(weatherContext);
    const reason = spec.reason(weatherContext);

    if (matchedGarment) {
      ownedAdditions.push({
        key: spec.key,
        label: spec.label,
        slot: spec.slot,
        importance,
        owned: true,
        alreadyInOutfit: outfitIds.has(String(matchedGarment._id || '')),
        garment: {
          _id: matchedGarment._id,
          name: matchedGarment.name,
          category: matchedGarment.category,
          color: matchedGarment.color,
        },
        reason,
      });
    } else {
      const gapItem = {
        key: spec.key,
        slot: spec.slot,
        label: spec.label,
        reason,
        priority: importance === 'essential' ? 'high' : 'recommended',
        importance,
        owned: false,
        supportedWardrobeCategory: spec.supportedCategory,
        weatherGap: true,
      };
      if (importance === 'essential') {
        missingEssentials.push(gapItem);
      } else {
        missingOptional.push(gapItem);
      }
    }
  }

  // Build concise weather suitability explanation referencing real metrics & fabrics
  const outfitGarments = (outfit?.items || []).map((i) => i?.garment).filter(Boolean);
  const outfitBlob = outfitGarments.map(garmentSearchBlob).join(' ');
  const layeringNotes = [];

  if (weatherContext.flags?.isVeryCold || weatherContext.flags?.isCold) {
    const hasLayer = outfitGarments.some((g) =>
      matchesAnyTerm(garmentSearchBlob(g), ['jacket', 'coat', 'blazer', 'sweater', 'hoodie', 'wool', 'fleece'])
    );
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
      'Water-resistant protection and closed footwear are recommended given the rain forecast.'
    );
  } else if (weatherContext.flags?.isWindy) {
    layeringNotes.push(
      'A wind-blocking outer layer improves comfort against stronger gusts.'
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
 * Merges unowned weather essentials and prioritized optional gaps into outfit.missingItems
 * while preventing duplicate slots/labels and keeping valid shopping slots.
 */
export const mergeWeatherMissingItems = (
  existingMissingItems = [],
  weatherAnalysis = null,
  { maxWeatherShoppingItems = 3 } = {}
) => {
  if (!weatherAnalysis) return existingMissingItems;

  const merged = [...existingMissingItems];
  const seenLabels = new Set(merged.map((m) => normalize(m?.label)));

  const weatherCandidates = [
    ...(weatherAnalysis.missingEssentials || []),
    ...(weatherAnalysis.missingOptional || []),
  ];

  let added = 0;
  for (const item of weatherCandidates) {
    if (added >= maxWeatherShoppingItems) break;
    const keyLabel = normalize(item.label);
    if (!keyLabel || seenLabels.has(keyLabel)) continue;
    seenLabels.add(keyLabel);
    merged.push({
      slot: item.slot,
      label: item.label,
      reason: item.reason,
      priority: item.priority,
      importance: item.importance,
      weatherGap: true,
    });
    added += 1;
  }

  return merged;
};
