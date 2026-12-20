/**
 * Shared Stateless Personalised Stylist Intelligence Domain Service
 *
 * Reusable across AI Stylist, Outfit Recommendations, Shopping Guidance,
 * and future Wardrobe / Shopping Agents without duplicating MongoDB schemas.
 */

export const GARMENT_FABRICS = Object.freeze([
  'Cotton',
  'Linen',
  'Wool',
  'Silk',
  'Denim',
  'Polyester',
  'Rayon/Viscose',
  'Nylon',
  'Leather',
  'Fleece',
  'Cotton blend',
  'Wool blend',
  'Other',
  'Unknown',
]);

const FABRIC_CANONICAL_MAP = new Map(
  GARMENT_FABRICS.map((f) => [f.toLowerCase(), f])
);

export const normalizeFabricValue = (raw) => {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const exact = FABRIC_CANONICAL_MAP.get(trimmed.toLowerCase());
  if (exact) return exact;
  const lower = trimmed.toLowerCase();
  if (lower.includes('cotton') && lower.includes('blend')) return 'Cotton blend';
  if (lower.includes('wool') && lower.includes('blend')) return 'Wool blend';
  if (lower.includes('rayon') || lower.includes('viscose')) return 'Rayon/Viscose';
  for (const [key, canonical] of FABRIC_CANONICAL_MAP.entries()) {
    if (key !== 'other' && key !== 'unknown' && lower.includes(key)) {
      return canonical;
    }
  }
  return 'Other';
};

const BREATHABLE_FABRICS = new Set(['Linen', 'Cotton', 'Rayon/Viscose', 'Cotton blend']);
const WARM_FABRICS = new Set(['Wool', 'Wool blend', 'Fleece', 'Leather']);
const FORMAL_FRIENDLY_FABRICS = new Set([
  'Wool',
  'Wool blend',
  'Cotton',
  'Cotton blend',
  'Silk',
  'Linen',
  'Leather',
]);

const inferFabricHintFromText = (garment) => {
  const blob = `${garment?.name || ''} ${garment?.notes || ''}`.toLowerCase();
  const hints = [
    ['linen', 'Linen'],
    ['wool', 'Wool'],
    ['fleece', 'Fleece'],
    ['silk', 'Silk'],
    ['denim', 'Denim'],
    ['leather', 'Leather'],
    ['cotton', 'Cotton'],
    ['polyester', 'Polyester'],
    ['nylon', 'Nylon'],
    ['rayon', 'Rayon/Viscose'],
    ['viscose', 'Rayon/Viscose'],
  ];
  for (const [kw, canonical] of hints) {
    if (blob.includes(kw)) return canonical;
  }
  return '';
};

/**
 * Zero-cost Option C fabric suggestion from garment metadata cues.
 * Never claims certainty; user must confirm before saving.
 */
export const suggestFabricFromGarmentCues = ({
  name = '',
  category = '',
  season = '',
  notes = '',
} = {}) => {
  const hinted = inferFabricHintFromText({ name, notes });
  if (hinted) {
    return {
      suggestedFabric: hinted,
      confidence: 'medium',
      uncertain: true,
      note: `Estimated "${hinted}" from garment title/notes. Please confirm the actual fabric label.`,
    };
  }

  const catLower = String(category || '').trim().toLowerCase();
  const seasonLower = String(season || '').trim().toLowerCase();

  if (catLower === 'jeans') {
    return {
      suggestedFabric: 'Denim',
      confidence: 'medium',
      uncertain: true,
      note: 'Jeans are typically Denim. Confirm if stretch/cotton blend.',
    };
  }
  if (['sweater', 'coat'].includes(catLower) || seasonLower === 'winter') {
    return {
      suggestedFabric: 'Wool blend',
      confidence: 'low',
      uncertain: true,
      note: 'Estimated Wool blend for cold-weather/knitwear piece. Please verify label.',
    };
  }
  if (['t-shirt', 'shirt', 'kurta'].includes(catLower)) {
    return {
      suggestedFabric: seasonLower === 'summer' ? 'Linen' : 'Cotton',
      confidence: 'low',
      uncertain: true,
      note: 'Estimated from category/season cues. Please confirm actual fabric.',
    };
  }
  if (['formal shoes', 'shoes', 'belt'].includes(catLower)) {
    return {
      suggestedFabric: catLower === 'formal shoes' || catLower === 'belt' ? 'Leather' : 'Other',
      confidence: 'low',
      uncertain: true,
      note: 'Estimated from footwear/accessory category. Please confirm material.',
    };
  }

  return {
    suggestedFabric: 'Unknown',
    confidence: 'low',
    uncertain: true,
    note: 'Fabric could not be inferred reliably. Select manually or leave Unknown.',
  };
};

/**
 * Evaluates fabric suitability against weather, season, and dress code.
 * Never penalizes Unknown or empty fabric. Returns bounded tie-breaker delta (-3..+4).
 */
export const evaluateFabricCompatibility = ({
  items = [],
  occasion = 'Casual',
  weatherContext = null,
  season = 'All-Season',
} = {}) => {
  const garments = (items || []).map((i) => i?.garment || i).filter(Boolean);
  const resolved = garments.map((g) => {
    const confirmed = normalizeFabricValue(g.fabric);
    if (confirmed && confirmed !== 'Unknown') {
      return { garment: g, fabric: confirmed, source: 'confirmed' };
    }
    const hint = inferFabricHintFromText(g);
    return {
      garment: g,
      fabric: hint || 'Unknown',
      source: hint ? 'hint' : 'unknown',
    };
  });

  const known = resolved.filter((r) => r.fabric !== 'Unknown');
  if (known.length === 0) {
    return {
      status: 'neutral',
      summary: 'Not specified for current pieces.',
      notes: [],
      scoreDelta: 0,
      garmentFabrics: resolved.map((r) => ({
        garmentId: String(r.garment._id || ''),
        name: r.garment.name,
        fabric: r.fabric,
        source: r.source,
        statusLabel:
          r.source === 'confirmed'
            ? 'Confirmed'
            : r.source === 'hint'
              ? 'Estimated'
              : 'Not specified',
      })),
    };
  }

  const flags = weatherContext?.flags || {};
  const isHotOrHumid =
    Boolean(flags.isHot || flags.isHumid) ||
    String(season).toLowerCase() === 'summer';
  const isCold =
    Boolean(flags.isCold || flags.isVeryCold) ||
    String(season).toLowerCase() === 'winter';
  const isFormalEvent = ['Formal', 'Interview', 'Wedding'].includes(occasion);

  const notes = [];
  let scoreDelta = 0;
  let status = 'good';

  const hasBreathable = known.some((r) => BREATHABLE_FABRICS.has(r.fabric));
  const hasWarm = known.some((r) => WARM_FABRICS.has(r.fabric));
  const hasDenimOrFleece = known.some(
    (r) => r.fabric === 'Denim' || r.fabric === 'Fleece'
  );
  const hasFormalFriendly = known.some((r) =>
    FORMAL_FRIENDLY_FABRICS.has(r.fabric)
  );

  if (isHotOrHumid) {
    if (hasBreathable) {
      notes.push('Breathable cotton/linen keeps the outfit comfortable in warm weather.');
      scoreDelta += 2;
      status = 'great';
    }
    if (hasWarm) {
      notes.push('Heavy wool or fleece pieces may retain heat in warm conditions.');
      scoreDelta -= 2;
      status = 'caution';
    }
  } else if (isCold) {
    if (hasWarm) {
      notes.push('Insulating wool/fleece fabrics suit cooler temperatures.');
      scoreDelta += 2;
      status = 'great';
    }
  }

  if (isFormalEvent) {
    if (hasDenimOrFleece) {
      notes.push(`Denim or fleece lowers formality for ${occasion}; tailored cotton/wool fits better.`);
      scoreDelta -= 2;
      status = 'caution';
    } else if (hasFormalFriendly && status !== 'caution') {
      notes.push(`Tailored fabrics align well with ${occasion} dress code.`);
      scoreDelta += 1;
      if (status === 'good') status = 'great';
    }
  }

  if (notes.length === 0) {
    notes.push(`Selected fabrics (${[...new Set(known.map((k) => k.fabric))].join(', ')}) suit ${occasion}.`);
  }

  scoreDelta = Math.max(-3, Math.min(4, scoreDelta));

  return {
    status,
    summary: notes[0],
    notes,
    scoreDelta,
    garmentFabrics: resolved.map((r) => ({
      garmentId: String(r.garment._id || ''),
      name: r.garment.name,
      fabric: r.fabric,
      source: r.source,
      statusLabel:
        r.source === 'confirmed'
          ? 'Confirmed'
          : r.source === 'hint'
            ? 'Estimated'
            : 'Not specified',
    })),
  };
};

const classifyAccessory = (garment) => {
  const cat = String(garment?.category || '').trim().toLowerCase();
  const name = String(garment?.name || '').trim().toLowerCase();
  if (cat === 'tie' || cat === 'necktie' || cat === 'bowtie' || /\b(tie|bowtie)\b/.test(name)) return 'tie';
  if (cat === 'watch' || /\b(watch|timepiece|chronograph)\b/.test(name)) return 'watch';
  if (cat === 'belt' || /\bbelt\b/.test(name)) return 'belt';
  if (cat === 'bracelet' || /\b(bracelet|bangle|cuff)\b/.test(name)) return 'bracelet';
  if (cat === 'pocket square' || cat === 'handkerchief' || /\bpocket\s+square\b/.test(name)) return 'pocket-square';
  if (cat === 'cufflinks' || /\bcufflinks\b/.test(name)) return 'cufflinks';
  if (cat === 'bag' || /\b(bag|tote|briefcase|messenger)\b/.test(name)) return 'bag';
  return 'other';
};

/**
 * Evaluates accessory guidance across watches, belts, bracelets, ties, pocket squares, etc.
 * Never forces irrelevant accessories (e.g., formal ties for Gym).
 */
export const evaluateAccessoryGuidance = ({
  allGarments = [],
  outfitItems = [],
  occasion = 'Casual',
} = {}) => {
  if (occasion === 'Gym') {
    return {
      summary: 'Activewear look — formal accessories skipped intentionally.',
      items: [],
    };
  }

  const outfitGarments = (outfitItems || []).map((i) => i?.garment || i).filter(Boolean);
  const outfitIds = new Set(outfitGarments.map((g) => String(g._id)));
  const hasShirtTop = outfitGarments.some((g) =>
    ['shirt', 'blouse'].includes(String(g.category || '').toLowerCase())
  );
  const hasTrousers = outfitGarments.some((g) =>
    ['trousers', 'chinos', 'slacks', 'jeans'].includes(String(g.category || '').toLowerCase())
  );
  const isFormal = ['Formal', 'Interview', 'Wedding', 'Office'].includes(occasion);

  const ownedAccessories = allGarments.filter((g) => {
    const k = classifyAccessory(g);
    return k !== 'other' || ['accessories', 'accessory'].includes(String(g.category || '').toLowerCase());
  });

  const targetKinds = isFormal
    ? ['watch', 'belt', ...(hasShirtTop ? ['tie'] : []), ...(occasion === 'Formal' || occasion === 'Wedding' ? ['pocket-square'] : [])]
    : ['watch', ...(hasTrousers ? ['belt'] : []), 'bracelet'];

  const labels = {
    watch: 'Classic Watch',
    belt: isFormal ? 'Leather Dress Belt' : 'Casual Belt',
    bracelet: 'Minimal Bracelet',
    tie: 'Silk Tie',
    'pocket-square': 'Pocket Square',
  };

  const reasons = {
    watch: `Adds structure and polish to a ${occasion} look.`,
    belt: 'Defines the waistline and ties footwear with trousers.',
    bracelet: 'Adds subtle wrist detail without overpowering casual pieces.',
    tie: `Completes collared shirting for ${occasion} dress codes.`,
    'pocket-square': `Elevates tailoring for ${occasion} events.`,
  };

  const searchQueries = {
    watch: isFormal ? 'classic analog dress watch men' : 'classic analog watch',
    belt: isFormal ? 'leather dress belt men' : 'casual leather belt',
    bracelet: 'minimalist mens bracelet',
    tie: 'silk formal necktie',
    'pocket-square': 'silk pocket square',
  };

  const items = targetKinds.map((kind) => {
    const ownedMatch = ownedAccessories.find((g) => classifyAccessory(g) === kind) || null;
    const inOutfit = ownedMatch ? outfitIds.has(String(ownedMatch._id)) : false;
    const shoppingSlot =
      kind === 'belt' || kind === 'bracelet' || kind === 'pocket-square'
        ? kind
        : 'accessory';
    return {
      kind,
      slot: shoppingSlot,
      label: ownedMatch ? ownedMatch.name : labels[kind],
      searchQuery: searchQueries[kind] || labels[kind],
      owned: Boolean(ownedMatch),
      inOutfit,
      suitable: true,
      missingUseful: !ownedMatch,
      garment: ownedMatch
        ? {
            _id: String(ownedMatch._id),
            name: ownedMatch.name,
            category: ownedMatch.category,
            color: ownedMatch.color,
          }
        : null,
      reason: reasons[kind],
      suitableColors: isFormal ? ['Black', 'Brown', 'Navy', 'Silver'] : ['Brown', 'Black', 'Olive', 'Silver'],
      suitableFabrics: kind === 'tie' || kind === 'pocket-square' ? ['Silk', 'Cotton'] : kind === 'belt' ? ['Leather'] : ['Other'],
    };
  });

  return {
    summary: isFormal
      ? `Tailored finishing pieces for ${occasion}.`
      : `Balanced everyday accents for ${occasion}.`,
    items,
  };
};

/**
 * Recommends a contextual fragrance profile without assuming any fragrance is owned
 * unless explicitly recorded in profile.fragrancePreferences.ownedFragrances.
 */
export const recommendFragranceProfile = ({
  occasion = 'Casual',
  weatherContext = null,
  season = 'All-Season',
  profile = null,
} = {}) => {
  const flags = weatherContext?.flags || {};
  const isHot = Boolean(flags.isHot || flags.isHumid) || String(season).toLowerCase() === 'summer';
  const isCold = Boolean(flags.isCold || flags.isVeryCold) || String(season).toLowerCase() === 'winter';

  const ownedFragrances = Array.isArray(profile?.fragrancePreferences?.ownedFragrances)
    ? profile.fragrancePreferences.ownedFragrances.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const preferredNotes = Array.isArray(profile?.fragrancePreferences?.preferredNotes)
    ? profile.fragrancePreferences.preferredNotes.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const avoidNotes = new Set(
    (profile?.fragrancePreferences?.avoidNotes || []).map((n) => String(n).trim().toLowerCase()).filter(Boolean)
  );

  const NOTE_FAMILY_MEMBERS = {
    woody: ['cedarwood', 'sandalwood', 'oud', 'vetiver', 'white cedar'],
    spicy: ['cardamom', 'cinnamon', 'pepper'],
    citrus: ['bergamot', 'lemon', 'mandarin', 'grapefruit', 'citrus'],
    aquatic: ['sea salt', 'marine accord', 'aquatic'],
    floral: ['jasmine', 'neroli', 'lavender', 'floral'],
    amber: ['amber', 'tonka bean', 'vanilla'],
    fresh: ['mint', 'green tea fresh', 'white musk', 'clean musk'],
  };

  const isNoteAvoided = (note) => {
    const lower = String(note || '').toLowerCase();
    if (avoidNotes.has(lower)) return true;
    for (const [family, members] of Object.entries(NOTE_FAMILY_MEMBERS)) {
      if (avoidNotes.has(family) && (lower.includes(family) || members.some((m) => lower.includes(m)))) {
        return true;
      }
    }
    return false;
  };

  let scentFamily = 'Fresh Woody';
  let notes = ['Bergamot', 'Cedarwood', 'White Musk'];
  let intensity = 'Moderate';
  let reason = `Clean, versatile profile suited for ${occasion}.`;
  let alternatives = ['Citrus Aromatic', 'Light Aquatic'];

  if (occasion === 'Gym') {
    scentFamily = 'Crisp Aquatic';
    notes = ['Grapefruit', 'Sea Salt', 'Mint'];
    intensity = 'Light';
    reason = 'Light, clean freshness that stays subtle during workouts.';
    alternatives = ['Green Citrus'];
  } else if (occasion === 'Wedding' || occasion === 'Party') {
    scentFamily = isHot ? 'Floral Woody' : 'Spicy Amber';
    notes = isHot ? ['Neroli', 'Jasmine', 'Sandalwood'] : ['Cardamom', 'Amber', 'Oud'];
    intensity = isHot ? 'Moderate' : 'Rich';
    reason = `${intensity} evening presence tailored to ${occasion}.`;
    alternatives = ['Warm Vanilla Woody', 'Aromatic Fougere'];
  } else if (occasion === 'Formal' || occasion === 'Interview' || occasion === 'Office') {
    scentFamily = isHot ? 'Citrus Aromatic' : 'Woody Fougere';
    notes = isHot ? ['Lemon', 'Vetiver', 'White Cedar'] : ['Lavender', 'Vetiver', 'Sandalwood'];
    intensity = occasion === 'Interview' ? 'Light' : 'Moderate';
    reason = `Polished, office-safe projection appropriate for ${occasion}.`;
    alternatives = ['Clean Musk', 'Neroli Woody'];
  } else if (isHot) {
    scentFamily = 'Citrus Aquatic';
    notes = ['Mandarin', 'Marine Accord', 'Vetiver'];
    intensity = 'Light';
    reason = 'Cooling citrus-aquatic notes perform cleanly in warm, humid air.';
    alternatives = ['Green Tea Fresh'];
  } else if (isCold) {
    scentFamily = 'Warm Woody Spicy';
    notes = ['Cinnamon', 'Cedarwood', 'Tonka Bean'];
    intensity = 'Moderate';
    reason = 'Warmer woody-spicy base projects steadily in crisp weather.';
    alternatives = ['Amber Leather'];
  }

  const filteredNotes = notes.filter((n) => !isNoteAvoided(n));
  const activePreferred = preferredNotes.filter((p) => !isNoteAvoided(p));
  const mergedNotes = [...filteredNotes];
  for (const pref of activePreferred) {
    if (!mergedNotes.some((n) => n.toLowerCase() === pref.toLowerCase())) {
      mergedNotes.unshift(pref);
    }
  }
  const finalNotes = (mergedNotes.length > 0 ? mergedNotes : notes).slice(0, 4);
  const finalReason =
    activePreferred.length > 0
      ? `${reason} Incorporates your preferred ${activePreferred[0]} note.`
      : reason;

  const searchNote = finalNotes.slice(0, 2).join(' ').toLowerCase();
  const searchQuery = `${scentFamily} ${searchNote} eau de parfum`
    .replace(/[^a-z0-9\s-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 75);

  return {
    scentFamily,
    notes: finalNotes,
    intensity,
    searchQuery,
    ownedMatch: ownedFragrances[0] || null,
    ownedAssumptionWarning: ownedFragrances.length === 0
      ? 'Profile suggestion only — add owned fragrances in Profile if you want specific bottle matches.'
      : null,
    reason: finalReason,
    alternatives: alternatives.filter((a) => !isNoteAvoided(a)),
  };
};

/**
 * Matches a missing item slot/recommendation against compatible owned garments
 * in the current outfit or wardrobe without inventing ownership.
 */
export const findOwnedPairingsForMissingItem = ({
  missingItem,
  outfitItems = [],
  allGarments = [],
} = {}) => {
  const missingSlot = String(missingItem?.slot || '').toLowerCase();
  const sourcePool = (outfitItems || []).length > 0
    ? outfitItems.map((i) => i?.garment || i).filter(Boolean)
    : allGarments;

  const compatible = [];
  for (const g of sourcePool) {
    const cat = String(g.category || '').trim();
    const catLower = cat.toLowerCase();
    const isSameSlot =
      (missingSlot === 'shoes' && catLower.includes('shoe')) ||
      (missingSlot === 'belt' && catLower === 'belt') ||
      (missingSlot === 'watch' && catLower === 'watch') ||
      (missingSlot === 'bracelet' && catLower === 'bracelet') ||
      (missingSlot === 'tie' && catLower === 'tie') ||
      (missingSlot === 'pocket-square' && catLower.includes('pocket'));
    if (isSameSlot) continue;

    compatible.push({
      garmentId: String(g._id),
      name: g.name,
      category: cat,
      color: g.color,
    });
    if (compatible.length >= 2) break;
  }

  return compatible;
};

export const buildPairsWithSummaryText = (pairsWithOwned = []) => {
  if (!Array.isArray(pairsWithOwned) || pairsWithOwned.length === 0) return '';
  if (pairsWithOwned.length === 1) {
    const p = pairsWithOwned[0];
    return `Pairs with your ${String(p.color || '').toLowerCase()} ${p.name}`.replace(/\s+/g, ' ').trim();
  }
  const first = pairsWithOwned[0];
  const second = pairsWithOwned[1];
  return `Works with your existing ${first.name} and ${second.name}`;
};

/**
 * Enriches an outfit recommendation DTO with fabric, accessory, fragrance,
 * and owned-garment pairing metadata without altering core score bounds.
 */
export const enrichOutfitWithStylistIntelligence = ({
  outfit,
  allGarments = [],
  profile = null,
  weatherContext = null,
  season = 'All-Season',
} = {}) => {
  if (!outfit || typeof outfit !== 'object') return outfit;
  const occasion = outfit.occasion || 'Casual';
  const outfitItems = Array.isArray(outfit.items) ? outfit.items : [];

  const fabricGuidance = evaluateFabricCompatibility({
    items: outfitItems,
    occasion,
    weatherContext,
    season,
  });

  const accessoryGuidance = evaluateAccessoryGuidance({
    allGarments,
    outfitItems,
    occasion,
  });

  const fragranceGuidance = recommendFragranceProfile({
    occasion,
    weatherContext,
    season,
    profile,
  });

  const enrichedMissing = (outfit.missingItems || []).map((item) => {
    const pairings = findOwnedPairingsForMissingItem({
      missingItem: item,
      outfitItems,
      allGarments,
    });
    const isFormal = ['Formal', 'Interview', 'Wedding', 'Office'].includes(occasion);
    return {
      ...item,
      pairsWithOwned: pairings,
      pairsWithSummary: buildPairsWithSummaryText(pairings),
      suitableColors: item.suitableColors || (isFormal ? ['Black', 'Navy', 'White', 'Brown'] : ['Olive', 'White', 'Navy', 'Black']),
      suitableFabrics:
        item.suitableFabrics ||
        (weatherContext?.flags?.isHot
          ? ['Linen', 'Cotton']
          : weatherContext?.flags?.isCold
            ? ['Wool', 'Fleece']
            : ['Cotton', 'Cotton blend']),
      supportedOccasions: item.supportedOccasions || [occasion],
    };
  });

  return {
    ...outfit,
    fabricGuidance,
    accessoryGuidance,
    fragranceGuidance,
    missingItems: enrichedMissing,
  };
};

const FABRIC_QUALITY_PROFILES = {
  wool: { score: 88, label: 'Natural insulating fiber with strong longevity' },
  linen: { score: 86, label: 'Breathable natural fiber ideal for warm climates' },
  silk: { score: 87, label: 'Fine natural drape; requires careful care' },
  cotton: { score: 84, label: 'Reliable, breathable natural everyday fiber' },
  denim: { score: 85, label: 'Durable woven cotton suited for frequent wear' },
  leather: { score: 89, label: 'Long-lasting natural material with proper care' },
  suede: { score: 80, label: 'Textured leather; sensitive to moisture' },
  cashmere: { score: 90, label: 'High-warmth natural fiber; delicate care' },
  fleece: { score: 74, label: 'Warm synthetic insulation for casual layering' },
  'cotton blend': { score: 76, label: 'Balanced breathability and crease resistance' },
  polyester: { score: 66, label: 'Durable low-maintenance synthetic; less breathable' },
  nylon: { score: 72, label: 'Weather-resistant lightweight synthetic' },
  rayon: { score: 68, label: 'Soft drape; moderate durability' },
  viscose: { score: 68, label: 'Soft drape; moderate durability' },
};

const CONDITION_SCORES = {
  new: 95,
  excellent: 90,
  good: 78,
  fair: 58,
  worn: 35,
};

const NEUTRAL_COLOR_TOKENS = new Set([
  'white',
  'black',
  'grey',
  'gray',
  'navy',
  'beige',
  'cream',
  'ivory',
  'olive',
  'brown',
  'tan',
  'khaki',
  'charcoal',
]);

const COMPLEMENTARY_SLOT_GROUP = (category = '') => {
  const c = String(category || '').toLowerCase();
  if (/(shirt|t-shirt|tshirt|tee|top|polo|kurta|blouse)/.test(c)) return 'top';
  if (/(trouser|jean|pant|trackpant|jogger|chino|short|skirt)/.test(c)) return 'bottom';
  if (/(jacket|coat|blazer|hoodie|sweater|cardigan|sweatshirt)/.test(c)) return 'outer';
  if (/(shoe|sneaker|boot|loafer|sandal|heel|footwear)/.test(c)) return 'footwear';
  return 'accessory';
};

/**
 * Transparent 0–100 garment analysis & quality evaluation.
 *
 * Rules:
 * - Missing data returns `null` for that dimension and is excluded from the weighted average
 *   so missing information is NEVER penalized as poor quality.
 * - Never infers premium fabric quality from a brand name alone.
 * - Distinguishes verified vs estimated vs missing data explicitly.
 */
export const evaluateGarmentQuality = (garment = {}, allGarments = []) => {
  if (!garment || typeof garment !== 'object') {
    return null;
  }

  const missingDataFields = [];
  const reasons = [];
  const breakdown = [];

  // 1. Fabric quality (verified only — never inferred from brand)
  const rawFabric = String(garment.fabric || '').trim().toLowerCase();
  let fabricScore = null;
  let fabricStatus = 'missing';
  if (rawFabric) {
    const matchedKey = Object.keys(FABRIC_QUALITY_PROFILES).find((k) =>
      rawFabric.includes(k)
    );
    if (matchedKey) {
      fabricScore = FABRIC_QUALITY_PROFILES[matchedKey].score;
      fabricStatus = 'verified';
      reasons.push(`${matchedKey}: ${FABRIC_QUALITY_PROFILES[matchedKey].label}`);
    } else {
      fabricScore = 70;
      fabricStatus = 'estimated';
      reasons.push(`Fabric "${garment.fabric}" recorded; baseline material score applied.`);
    }
    breakdown.push({ key: 'fabric', label: 'Fabric', score: fabricScore, weight: 0.25, status: fabricStatus });
  } else {
    missingDataFields.push('fabric');
  }

  // 2. Season suitability
  const rawSeason = String(garment.season || '').trim().toLowerCase();
  let seasonSuitabilityScore = null;
  let seasonStatus = 'missing';
  if (rawSeason) {
    if (rawSeason.includes('all')) {
      seasonSuitabilityScore = 92;
      reasons.push('All-season versatility across temperatures.');
    } else if (/(summer|winter|monsoon|spring|autumn|fall)/.test(rawSeason)) {
      seasonSuitabilityScore = 78;
      reasons.push(`Targeted for ${garment.season} wear.`);
    } else {
      seasonSuitabilityScore = 72;
    }
    seasonStatus = 'verified';
    breakdown.push({
      key: 'season',
      label: 'Season',
      score: seasonSuitabilityScore,
      weight: 0.15,
      status: seasonStatus,
    });
  } else {
    missingDataFields.push('season');
  }

  // 3. Versatility (color neutrality + style breadth)
  const colorLower = String(garment.color || '').trim().toLowerCase();
  const styleLower = String(garment.style || '').trim().toLowerCase();
  const isNeutral = colorLower && [...NEUTRAL_COLOR_TOKENS].some((tok) => colorLower.includes(tok));
  let versatilityScore = 68;
  if (isNeutral) versatilityScore += 16;
  if (/(smart|casual|classic|minimal|all-round|versatile)/.test(styleLower)) {
    versatilityScore += 8;
  } else if (/(formal|office|business)/.test(styleLower)) {
    versatilityScore += 5;
  }
  versatilityScore = Math.min(100, versatilityScore);
  breakdown.push({
    key: 'versatility',
    label: 'Versatility',
    score: versatilityScore,
    weight: 0.2,
    status: colorLower ? 'verified' : 'estimated',
  });
  if (isNeutral) {
    reasons.push(`Neutral ${garment.color} pairs easily across outfits.`);
  }

  // 4. Wardrobe compatibility (compatible pieces in user's actual wardrobe)
  const ownId = garment._id ? String(garment._id) : null;
  const ownGroup = COMPLEMENTARY_SLOT_GROUP(garment.category);
  const peerGarments = (Array.isArray(allGarments) ? allGarments : []).filter(
    (g) => g && (!ownId || String(g._id || '') !== ownId)
  );
  let compatibleCount = 0;
  for (const peer of peerGarments) {
    const peerGroup = COMPLEMENTARY_SLOT_GROUP(peer.category);
    if (peerGroup === ownGroup) continue;
    const peerColor = String(peer.color || '').trim().toLowerCase();
    const peerIsNeutral =
      peerColor && [...NEUTRAL_COLOR_TOKENS].some((tok) => peerColor.includes(tok));
    if (isNeutral || peerIsNeutral || (colorLower && peerColor && colorLower === peerColor)) {
      compatibleCount += 1;
    }
  }
  let wardrobeCompatibilityScore = null;
  if (peerGarments.length > 0) {
    const ratio = compatibleCount / Math.max(1, peerGarments.length);
    wardrobeCompatibilityScore = Math.round(Math.min(100, 45 + ratio * 55));
    breakdown.push({
      key: 'compatibility',
      label: 'Compatibility',
      score: wardrobeCompatibilityScore,
      weight: 0.25,
      status: 'verified',
    });
    reasons.push(`Pairs with ${compatibleCount} piece(s) currently in your wardrobe.`);
  }

  // 5. Condition (only when supplied by user — never fabricated)
  const rawCondition = String(garment.condition || '').trim().toLowerCase();
  let conditionScore = null;
  if (rawCondition && CONDITION_SCORES[rawCondition] !== undefined) {
    conditionScore = CONDITION_SCORES[rawCondition];
    breakdown.push({
      key: 'condition',
      label: 'Condition',
      score: conditionScore,
      weight: 0.15,
      status: 'verified',
    });
    reasons.push(`Condition logged as ${garment.condition}.`);
  } else {
    missingDataFields.push('condition');
  }

  // Weighted average over ONLY available dimensions
  const totalWeight = breakdown.reduce((sum, b) => sum + b.weight, 0);
  const overallScore =
    totalWeight > 0
      ? Math.round(breakdown.reduce((sum, b) => sum + b.score * b.weight, 0) / totalWeight)
      : null;

  // Data-quality metadata (never confuses missing price/brand with poor garment quality)
  if (!garment.brand || !String(garment.brand).trim()) missingDataFields.push('brand');
  if (garment.purchasePrice === null || garment.purchasePrice === undefined) {
    missingDataFields.push('purchasePrice');
  }

  const wearCount = Number.isFinite(Number(garment.wearCount))
    ? Math.max(0, Number(garment.wearCount))
    : 0;
  let recommendation = 'keep_and_wear_more';
  if (conditionScore !== null && conditionScore <= 40) {
    recommendation = 'consider_replacing';
  } else if (overallScore !== null && overallScore >= 82 && wearCount >= 2) {
    recommendation = 'versatile_staple';
  } else if (missingDataFields.includes('fabric') && missingDataFields.includes('condition')) {
    recommendation = 'add_details';
  }

  const dataCompleteness =
    breakdown.length >= 4 ? 'high' : breakdown.length >= 2 ? 'partial' : 'limited';

  return {
    overallScore,
    scale: '0-100',
    dataCompleteness,
    compatibleCount,
    categories: {
      fabric: fabricScore,
      seasonSuitability: seasonSuitabilityScore,
      versatility: versatilityScore,
      wardrobeCompatibility: wardrobeCompatibilityScore,
      condition: conditionScore,
    },
    breakdown,
    reasons,
    missingDataFields,
    recommendation,
    metadataVerified: {
      fabric: fabricStatus,
      season: seasonStatus,
      condition: conditionScore !== null ? 'verified' : 'missing',
      brand: garment.brand ? 'verified' : 'missing',
      purchasePrice:
        garment.purchasePrice !== null && garment.purchasePrice !== undefined
          ? 'verified'
          : 'missing',
    },
  };
};

export const evaluateWardrobeScores = (garments = []) => {
  const list = Array.isArray(garments) ? garments : [];
  const evaluations = list.map((g) => ({
    garmentId: String(g?._id || ''),
    name: g?.name || '',
    category: g?.category || '',
    evaluation: evaluateGarmentQuality(g, list),
  }));
  const scored = evaluations.filter((e) => typeof e.evaluation?.overallScore === 'number');
  const averageScore =
    scored.length > 0
      ? Math.round(scored.reduce((s, e) => s + e.evaluation.overallScore, 0) / scored.length)
      : null;

  return {
    averageScore,
    scoredCount: scored.length,
    totalCount: list.length,
    evaluations,
  };
};
