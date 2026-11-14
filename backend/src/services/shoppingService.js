/**
 * Budget-Aware Shopping Suggestions Service
 *
 * Identifies what to look for when an important piece is missing from a
 * complete look and respects the user's budget tier.
 *
 * IMPORTANT: Live product catalogs, prices, and affiliate links are NOT
 * fabricated. External shopping providers can be plugged into
 * `fetchApprovedCatalogProducts` once an API or affiliate feed is integrated.
 */

export const BUDGET_TIER_LABELS = {
  'under-2000': 'Under ₹2,000',
  '2000-5000': '₹2,000–₹5,000',
  '5000-plus': '₹5,000+',
  flexible: 'Flexible budget',
};

const BUYING_GUIDANCE_BY_SLOT = {
  shoes: {
    Formal:
      'Look for classic black or dark-brown Oxford or Derby shoes in matte leather or clean faux leather.',
    Interview:
      'Closed-toe black or dark-brown Derby or Oxford shoes keep the look crisp and professional.',
    Office:
      'Loafers or clean Derby shoes in brown, tan, or black pair well with both trousers and chinos.',
    Wedding:
      'Polished loafers, brogues, or embroidered juttis/mojaris (for traditional looks) elevate festive outfits.',
    Party:
      'Chelsea boots, sleek loafers, or minimalist clean sneakers complement evening looks.',
    default:
      'Versatile white minimalist sneakers or neutral loafers work across most everyday outfits.',
  },
  outerwear: {
    Formal:
      'A structured single-breasted blazer in navy, charcoal, or black immediately sharpens formalwear.',
    Interview:
      'A tailored navy or charcoal blazer creates a confident, polished first impression.',
    Office:
      'A lightweight navy, olive, or grey blazer or overshirt adds structure without feeling stiff.',
    Wedding:
      'A tailored blazer, Nehru jacket, or structured bandhgala layers cleanly over festive wear.',
    Party:
      'A textured blazer, bomber, or clean denim/leather jacket adds evening depth.',
    default:
      'An olive, navy, or charcoal lightweight jacket layers easily across seasons.',
  },
  accessory: {
    Formal:
      'A dark silk tie, matching leather belt, and a subtle pocket square complete a formal suit or blazer.',
    Interview:
      'A solid or subtly textured navy/burgundy tie and matching leather belt keep focus on your presentation.',
    Wedding:
      'A pocket square, classic watch, or subtle lapel pin ties festive colors together.',
    default:
      'A classic leather belt and minimalist watch anchor the outfit cleanly.',
  },
  bottom: {
    default:
      'Tailored neutral trousers (navy, charcoal, or beige) or dark clean-wash jeans form a versatile base.',
  },
  top: {
    default:
      'A crisp white or light-blue Oxford/poplin shirt pairs effortlessly across casual and formal settings.',
  },
};

/**
 * Placeholder adapter for future approved shopping / affiliate APIs.
 * Returns no fabricated live products or links.
 */
export const fetchApprovedCatalogProducts = async ({
  slot,
  occasion,
  budgetPreference,
}) => {
  return {
    integrationStatus: 'not_configured',
    provider: null,
    slot,
    occasion,
    budgetTier: BUDGET_TIER_LABELS[budgetPreference] || BUDGET_TIER_LABELS['2000-5000'],
    products: [],
    note: 'Live shopping catalog integration is not connected yet. Suggestions below describe what to look for within your budget.',
  };
};

export const enrichMissingItemsWithShoppingGuidance = async (
  missingItems = [],
  { occasion = 'Casual', budgetPreference = '2000-5000' } = {}
) => {
  const budgetLabel =
    BUDGET_TIER_LABELS[budgetPreference] || BUDGET_TIER_LABELS['2000-5000'];

  return Promise.all(
    missingItems.map(async (item) => {
      const slotGuidance = BUYING_GUIDANCE_BY_SLOT[item.slot] || {};
      const buyingTip =
        slotGuidance[occasion] ||
        slotGuidance.default ||
        `Consider adding a versatile ${item.label.toLowerCase()} suited for ${occasion.toLowerCase()} wear.`;

      const catalogResult = await fetchApprovedCatalogProducts({
        slot: item.slot,
        occasion,
        budgetPreference,
      });

      return {
        ...item,
        budgetTier: budgetPreference,
        budgetLabel,
        buyingTip,
        catalogIntegration: catalogResult,
      };
    })
  );
};

