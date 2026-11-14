import {
  evaluateColorPair,
  getGarmentRole,
  normalizeText,
} from './recommendationEngine.js';

/**
 * Constructive Outfit Styling Feedback Service
 *
 * Evaluates ONLY the outfit and styling choices (color coordination,
 * occasion suitability, layering balance) — never personal attractiveness.
 *
 * Designed so a multimodal vision model in `ai-service` can be plugged in
 * via `AI_SERVICE_URL` in future phases while keeping a reliable baseline now.
 */

export const evaluateOutfitStyling = ({
  garments = [],
  occasion = 'Casual',
  hasPhoto = false,
  notes = '',
}) => {
  const roles = garments.map((g) => getGarmentRole(g.category));
  const colors = garments.map((g) => g.color).filter(Boolean);

  const feedbackAreas = [];
  let score = 78;

  // 1. Color coordination check
  if (colors.length >= 2) {
    const pairResult = evaluateColorPair(colors[0], colors[1]);
    if (pairResult.score >= 8) {
      score += 8;
      feedbackAreas.push({
        area: 'Color Coordination',
        observation: pairResult.reason + '.',
        suggestion: 'Keep accessories in matching neutral tones to preserve the balance.',
      });
    } else if (pairResult.score >= 0) {
      score += 3;
      feedbackAreas.push({
        area: 'Color Coordination',
        observation: `${colors[0]} and ${colors[1]} form an approachable combination.`,
        suggestion: 'A neutral layer or footwear tone can tie the palette together even more smoothly.',
      });
    } else {
      score -= 4;
      feedbackAreas.push({
        area: 'Color Coordination',
        observation: `${colors[0]} and ${colors[1]} create a high-contrast mix.`,
        suggestion: 'If you prefer a calmer palette, swap one piece for white, black, navy, beige, or grey.',
      });
    }
  } else {
    feedbackAreas.push({
      area: 'Color Coordination',
      observation: hasPhoto
        ? 'Outfit photo received for styling review.'
        : 'Limited garment color metadata provided.',
      suggestion: 'Tagging the items worn lets VYBE check palette harmony in detail.',
    });
  }

  // 2. Occasion suitability check
  const hasTopAndBottom =
    (roles.includes('top') && roles.includes('bottom')) ||
    roles.includes('traditional');
  const hasOuterwear = roles.includes('outerwear');
  const hasShoes = roles.includes('shoes');

  if ((occasion === 'Formal' || occasion === 'Interview') && !hasOuterwear) {
    score -= 3;
    feedbackAreas.push({
      area: 'Occasion Suitability',
      observation: `Your base pieces fit a ${occasion.toLowerCase()} direction cleanly.`,
      suggestion: `For a sharper ${occasion.toLowerCase()} appearance, consider adding a structured blazer or tailored coat.`,
    });
  } else {
    score += 5;
    feedbackAreas.push({
      area: 'Occasion Suitability',
      observation: `This combination aligns well with a ${occasion.toLowerCase()} setting.`,
      suggestion: hasShoes
        ? 'Your footwear selection anchors the overall formality nicely.'
        : 'Pair with clean, occasion-matched shoes to finish the silhouette.',
    });
  }

  // 3. Overall outfit balance
  if (hasTopAndBottom) {
    score += 4;
  }
  feedbackAreas.push({
    area: 'Outfit Balance',
    observation: hasOuterwear
      ? 'Layering adds structure and visual dimension to the outfit.'
      : 'Clean two-piece silhouette keeps the look effortless and breathable.',
    suggestion:
      notes?.trim()
        ? `Noted your context ("${notes.trim()}") — adjust accessories or layering to stay comfortable.`
        : 'A watch or matching belt can subtly elevate proportions without overcomplicating the look.',
  });

  const clampedScore = Math.max(60, Math.min(96, score));

  const summary =
    feedbackAreas
      .map((f) => `${f.observation} ${f.suggestion}`)
      .slice(0, 2)
      .join(' ');

  return {
    mode: hasPhoto ? 'photo-assisted-heuristic-review' : 'structured-styling-review',
    responsibleEvaluationNotice:
      'VYBE evaluates garment combinations, color harmony, and occasion balance—never personal appearance.',
    occasion,
    stylingScore: clampedScore,
    summary,
    feedbackAreas,
  };
};

