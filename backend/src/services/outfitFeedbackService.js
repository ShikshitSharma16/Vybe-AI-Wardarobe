import {
  evaluateColorPair,
  getGarmentRole,
  normalizeText,
} from './recommendationEngine.js';

/**
 * Constructive Outfit Styling Feedback Service
 *
 * Evaluates ONLY the outfit and styling choices (color coordination,
 * occasion suitability, layering balance) from saved wardrobe garment metadata —
 * never personal attractiveness, and never fabricating visual image analysis.
 */

export const evaluateOutfitStyling = ({
  garments = [],
  occasion = 'Casual',
  hasPhoto = false,
  notes = '',
}) => {
  const photoSupplied = Boolean(hasPhoto);
  const roles = garments.map((g) => getGarmentRole(g.category));
  const colors = garments.map((g) => g.color).filter(Boolean);
  const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';

  const feedbackAreas = [];
  let score = 78;

  // 1. Color coordination check (strictly from saved garment color metadata)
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
      observation: photoSupplied
        ? 'Fewer than two garment color tags were provided in wardrobe metadata; photo colors are not visually inspected yet.'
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
    suggestion: trimmedNotes
      ? `Noted your context ("${trimmedNotes}") — adjust accessories or layering to stay comfortable.`
      : 'A watch or matching belt can subtly elevate proportions without overcomplicating the look.',
  });

  const clampedScore = Math.max(60, Math.min(96, score));

  const summary = feedbackAreas
    .map((f) => `${f.observation} ${f.suggestion}`)
    .slice(0, 2)
    .join(' ');

  const analysisMode = photoSupplied
    ? 'metadata-fallback-review'
    : 'metadata-review';
  const analysisLabel = photoSupplied
    ? 'Photo Attached — Visual Analysis Unavailable'
    : 'Metadata Review';

  const analyzedInputs = [];
  if (garments.length > 0) {
    analyzedInputs.push('wardrobe_garment_metadata');
  }
  analyzedInputs.push('occasion');
  if (trimmedNotes) {
    analyzedInputs.push('user_notes');
  }

  const limitations = [];
  if (photoSupplied) {
    limitations.push(
      'Attached photo pixels were not analyzed; visual fit, fabric drape, lighting, and unseen garments cannot be verified from the photo.'
    );
  }
  if (garments.length === 0) {
    limitations.push(
      'No wardrobe garments were linked to this review; feedback reflects baseline occasion rules rather than specific piece metadata.'
    );
  } else if (colors.length < 2) {
    limitations.push(
      'Fewer than two saved garment color tags were available, limiting color-coordination precision.'
    );
  }

  const metadataSourceNotice = photoSupplied
    ? 'A photo was attached, but visual pixel analysis is currently unavailable. Garment colors, categories, and styling balance come only from your saved wardrobe metadata—not image recognition.'
    : 'Garment colors, categories, and styling balance come from your saved wardrobe metadata—not image recognition.';

  return {
    mode: analysisMode,
    analysisSource: analysisMode,
    analysisLabel,
    photoSupplied,
    visualAnalysisPerformed: false,
    analyzedInputs,
    metadataSourceNotice,
    limitations,
    responsibleEvaluationNotice:
      'VYBE evaluates garment combinations, color harmony, and occasion balance—never personal appearance.',
    occasion,
    stylingScore: clampedScore,
    summary,
    feedbackAreas,
  };
};

