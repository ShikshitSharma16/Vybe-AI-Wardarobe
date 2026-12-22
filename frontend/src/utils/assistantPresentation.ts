/**
 * Formats AI Stylist text replies cleanly so visual outfit cards lead while
 * verbose multi-sentence explanations stay concise unless details are requested.
 */

export interface ConciseStylistMessageResult {
  text: string;
  fullText: string;
  wasCondensed: boolean;
}

const DETAIL_REQUEST_PATTERN =
  /\b(why|explain|detail|details|how|reason|reasons|break\s*down|elaborate|tell\s+me\s+more)\b/i;

const REDUNDANT_LEAD_PATTERN =
  /^(based on your (current )?(wardrobe|clothes|closet|preferences)( and weather)?[,:\s-]+|here(?:'s| is) (?:a|an|your|my) [^:.\n]{3,60}[:.\s-]+|i recommend this [^:.\n]{3,60}[:.\s-]+)/i;

const DISPLAY_TYPO_FIXES: [RegExp, string][] = [
  [/\bhoddie\b/gi, 'Hoodie'],
  [/\bbkack\b/gi, 'Black'],
  [/\btshirt\b/gi, 'T-Shirt'],
];

export function normalizeDisplayTypos(text: string): string {
  if (!text || typeof text !== 'string') return '';
  let result = text;
  for (const [pattern, replacement] of DISPLAY_TYPO_FIXES) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

export function isExplicitDetailRequest(promptText?: string | null): boolean {
  if (!promptText || typeof promptText !== 'string') return false;
  return DETAIL_REQUEST_PATTERN.test(promptText);
}

export function formatConciseStylistMessage(
  rawText: string,
  options: {
    userPrompt?: string | null;
    hasVisualOutfit?: boolean;
  } = {}
): ConciseStylistMessageResult {
  const fullText =
    typeof rawText === 'string' ? normalizeDisplayTypos(rawText.trim()) : '';
  if (!fullText) {
    return { text: '', fullText: '', wasCondensed: false };
  }

  if (isExplicitDetailRequest(options.userPrompt)) {
    return { text: fullText, fullText, wasCondensed: false };
  }

  // Keep short greetings, questions, and 1-2 sentence replies untouched
  const cleanedLead = fullText.replace(REDUNDANT_LEAD_PATTERN, '').trim();
  const workingText = cleanedLead.length >= 16 ? cleanedLead : fullText;

  // Preserve bullet/line lists or very short messages as-is unless long prose
  const sentences = workingText
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)
    .filter((s) => s.trim().length > 0);

  const maxSentences = options.hasVisualOutfit ? 1 : 2;
  if (sentences.length <= maxSentences && workingText.length <= 135) {
    return {
      text: workingText,
      fullText,
      wasCondensed: workingText !== fullText,
    };
  }

  let condensed = sentences.slice(0, maxSentences).join(' ').trim();
  if (condensed.length > 155) {
    const cut = condensed.slice(0, 152);
    const lastSpace = cut.lastIndexOf(' ');
    condensed = `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim()}…`;
  }

  return {
    text: condensed || fullText,
    fullText,
    wasCondensed: condensed !== fullText && condensed.length < fullText.length,
  };
}
