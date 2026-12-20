import StylingConversation, {
  MAX_CONVERSATION_MESSAGES,
} from '../models/StylingConversation.js';
import { getOrCreateUserProfile } from './personalizationService.js';
import { runShoppingAgent } from './agents/shoppingAgent.js';
import { runStylistAgent } from './agents/stylistAgent.js';
import {
  loadWardrobeSnapshot,
  runWardrobeAgent,
} from './agents/wardrobeAgent.js';
import {
  LANGUAGE_REGISTRY,
  detectMessageLanguage,
  localizeStylistReply,
} from './languageService.js';

const DEFAULT_AGENT_TIMEOUT_MS = 15000;

const WARDROBE_SIGNAL_RE =
  /\b(how\s+many|unworn|wardrobe|closet|inventory|my\s+pieces|my\s+clothes|garments|gaps?|missing\s+(?:items?|pieces?|essentials?)|categories|without\s+repeating)\b/i;

const SHOPPING_SIGNAL_RE =
  /\b(buy|shop|shopping|budget|afford|spend|spending|purchase|deals?|discounts?|sale|sales|price|under\s*₹?\d+)\b/i;

const STYLIST_SIGNAL_RE =
  /\b(outfit|look|wear|style|styling|wedding|office|party|formal|casual|date|travel|meeting|weather|cold|winter|summer|rain|fabric|accessory|accessories|fragrance|perfume|suggest|recommend|combination|should\s+i\s+add)\b/i;

const LIVE_CATALOG_SEARCH_RE =
  /\b(find\s+(?:products?|deals?|items?)|search\s+(?:for|products?|deals?)|show\s+(?:me\s+)?(?:products?|deals?)|shop\s+for|buy\b|deals?\s+on|discounts?\s+on)\b/i;

const extractExplicitSearchQuery = (prompt = '') => {
  const match =
    /(?:find|search|deals?\s+on|buy|shop\s+for)\s+(?:me\s+)?(?:a|an|some)?\s*([a-z0-9\s'&-]{3,50})/i.exec(
      String(prompt || '')
    );
  if (!match?.[1]) return null;
  const cleaned = match[1]
    .replace(/\b(within\s+my\s+budget|under\s+budget|please|for\s+me)\b/gi, '')
    .trim();
  return cleaned.length >= 3 ? cleaned : null;
};

/**
 * Deterministic multi-agent intent router (₹0, zero external LLM dependency).
 */
export const classifyMultiAgentIntent = (
  prompt = '',
  { includeShoppingSearch = false } = {}
) => {
  const text = String(prompt || '').trim();
  const wantsWardrobe = WARDROBE_SIGNAL_RE.test(text);
  const wantsShopping = SHOPPING_SIGNAL_RE.test(text) || Boolean(includeShoppingSearch);
  const wantsStylist = STYLIST_SIGNAL_RE.test(text);
  const shouldSearchLiveCatalog =
    Boolean(includeShoppingSearch) || LIVE_CATALOG_SEARCH_RE.test(text);
  const searchQuery = extractExplicitSearchQuery(text);

  // Full 3-agent sequential pipeline
  if (wantsStylist && wantsShopping && (wantsWardrobe || /\bmissing\b/i.test(text))) {
    return {
      routeType: 'full_pipeline',
      executionMode: 'sequential',
      agents: ['wardrobe', 'stylist', 'shopping'],
      primaryAgent: 'stylist',
      shouldSearchLiveCatalog,
      searchQuery,
    };
  }

  // Stylist + Shopping (sequential: Stylist builds look & gaps -> Shopping checks budget/deals)
  if (wantsStylist && wantsShopping) {
    return {
      routeType: 'stylist_shopping',
      executionMode: 'sequential',
      agents: ['stylist', 'shopping'],
      primaryAgent: 'stylist',
      shouldSearchLiveCatalog,
      searchQuery,
    };
  }

  // Wardrobe + Shopping (sequential: Wardrobe finds gaps -> Shopping checks duplicates & budget)
  if (wantsWardrobe && wantsShopping) {
    return {
      routeType: 'wardrobe_shopping',
      executionMode: 'sequential',
      agents: ['wardrobe', 'shopping'],
      primaryAgent: 'shopping',
      shouldSearchLiveCatalog,
      searchQuery,
    };
  }

  // Wardrobe + Stylist (parallel: Wardrobe inventory & gaps + Stylist look)
  if (wantsWardrobe && wantsStylist) {
    return {
      routeType: 'wardrobe_stylist',
      executionMode: 'parallel',
      agents: ['wardrobe', 'stylist'],
      primaryAgent: 'stylist',
      shouldSearchLiveCatalog: false,
      searchQuery: null,
    };
  }

  // Single-agent routes
  if (wantsShopping && !wantsStylist) {
    return {
      routeType: 'shopping_only',
      executionMode: 'single',
      agents: ['shopping'],
      primaryAgent: 'shopping',
      shouldSearchLiveCatalog,
      searchQuery,
    };
  }

  if (wantsWardrobe && !wantsStylist) {
    return {
      routeType: 'wardrobe_only',
      executionMode: 'single',
      agents: ['wardrobe'],
      primaryAgent: 'wardrobe',
      shouldSearchLiveCatalog: false,
      searchQuery: null,
    };
  }

  // Default to AI Stylist Agent
  return {
    routeType: 'stylist_only',
    executionMode: 'single',
    agents: ['stylist'],
    primaryAgent: 'stylist',
    shouldSearchLiveCatalog: false,
    searchQuery: null,
  };
};

const runAgentWithTimeout = async (
  agentName,
  fn,
  timeoutMs = DEFAULT_AGENT_TIMEOUT_MS
) => {
  const startedAt = Date.now();
  let timerId = null;
  try {
    const result = await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timerId = setTimeout(() => {
          const err = new Error(`${agentName} agent timed out`);
          err.code = 'AGENT_TIMEOUT';
          reject(err);
        }, timeoutMs);
      }),
    ]);
    return {
      ok: true,
      result,
      trace: {
        agent: agentName,
        status: 'ok',
        durationMs: Date.now() - startedAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : `${agentName} agent failed`,
      trace: {
        agent: agentName,
        status: 'degraded',
        durationMs: Date.now() - startedAt,
        reason: err instanceof Error ? err.message.slice(0, 120) : 'Failed',
      },
    };
  } finally {
    if (timerId) clearTimeout(timerId);
  }
};

const composeUnifiedReply = ({
  routing,
  wardrobeRes,
  stylistRes,
  shoppingRes,
  degradedAgents,
}) => {
  const parts = [];
  if (stylistRes?.ok && stylistRes.result?.reply) {
    parts.push(stylistRes.result.reply);
  }
  if (wardrobeRes?.ok && wardrobeRes.result?.summary && (routing.primaryAgent === 'wardrobe' || !stylistRes?.ok)) {
    parts.push(wardrobeRes.result.summary);
  } else if (
    wardrobeRes?.ok &&
    Array.isArray(wardrobeRes.result?.insights?.missingEssentials) &&
    wardrobeRes.result.insights.missingEssentials.length > 0 &&
    routing.agents.includes('shopping')
  ) {
    const gapLabels = wardrobeRes.result.insights.missingEssentials
      .map((g) => (typeof g === 'string' ? g : g?.item || g?.label || ''))
      .filter(Boolean);
    if (gapLabels.length > 0) {
      parts.push(`Wardrobe gaps: ${gapLabels.join(', ')}.`);
    }
  }
  if (shoppingRes?.ok && shoppingRes.result?.summary) {
    parts.push(shoppingRes.result.summary);
  }
  if (parts.length === 0 && degradedAgents.length > 0) {
    parts.push(
      'Some styling services are temporarily unavailable. Please try again in a moment.'
    );
  }
  return parts.join('\n\n').trim();
};

/**
 * Main Multi-Agent Coordinator
 *
 * Orchestrates Wardrobe, AI Stylist, and Shopping specialist agents using a
 * single authenticated user context and graceful partial degradation.
 */
export const orchestrateMultiAgentRequest = async (
  userId,
  payload = {},
  deps = {}
) => {
  if (!userId || typeof userId !== 'string') {
    const err = new Error('Authenticated userId is required.');
    err.statusCode = 401;
    throw err;
  }

  const prompt = String(payload?.prompt || '').trim();
  if (!prompt) {
    const err = new Error('A prompt is required for multi-agent orchestration.');
    err.statusCode = 400;
    throw err;
  }

  const ConversationModel =
    deps.ConversationModel !== undefined ? deps.ConversationModel : StylingConversation;
  const loadWardrobeFn = deps.loadWardrobeSnapshot || loadWardrobeSnapshot;
  const getProfileFn = deps.getOrCreateUserProfile || getOrCreateUserProfile;
  const wardrobeAgentFn = deps.runWardrobeAgent || runWardrobeAgent;
  const stylistAgentFn = deps.runStylistAgent || runStylistAgent;
  const shoppingAgentFn = deps.runShoppingAgent || runShoppingAgent;
  const timeoutMs = deps.agentTimeoutMs || DEFAULT_AGENT_TIMEOUT_MS;

  const routing = classifyMultiAgentIntent(prompt, {
    includeShoppingSearch: Boolean(payload?.includeShoppingSearch),
  });

  // Load conversation (strictly scoped to authenticated userId)
  let conversationDoc = null;
  if (payload?.conversationId && ConversationModel?.findOne) {
    conversationDoc = await ConversationModel.findOne({
      _id: payload.conversationId,
      userId,
    });
    if (!conversationDoc) {
      const err = new Error('Conversation not found for this account.');
      err.statusCode = 404;
      throw err;
    }
  }

  // Load shared authenticated user snapshot once
  const [wardrobeSnapshot, profileSnapshot] = await Promise.all([
    loadWardrobeFn(userId, deps.wardrobeModels),
    getProfileFn(userId).catch(() => null),
  ]);

  const sharedContext = Object.freeze({
    userId,
    prompt,
    occasion: payload?.occasion || null,
    conversationId: conversationDoc ? String(conversationDoc._id) : null,
    conversationDoc,
    lat: payload?.lat ?? null,
    lon: payload?.lon ?? null,
    location: payload?.location || null,
    departureHour: payload?.departureHour ?? null,
    targetDay: payload?.targetDay || 'today',
    weatherContext: payload?.weatherContext || null,
    wardrobeSnapshot,
    profileSnapshot,
  });

  const agentTrace = [];
  const degradedAgents = [];
  let wardrobeRun = null;
  let stylistRun = null;
  let shoppingRun = null;

  if (routing.executionMode === 'single') {
    const target = routing.agents[0];
    if (target === 'wardrobe') {
      wardrobeRun = await runAgentWithTimeout(
        'wardrobe',
        () => wardrobeAgentFn(sharedContext, {}),
        timeoutMs
      );
      agentTrace.push(wardrobeRun.trace);
    } else if (target === 'shopping') {
      shoppingRun = await runAgentWithTimeout(
        'shopping',
        () =>
          shoppingAgentFn(sharedContext, {
            shouldSearchLiveCatalog: routing.shouldSearchLiveCatalog,
            searchQuery: routing.searchQuery,
            deps: deps.shoppingDeps,
          }),
        timeoutMs
      );
      agentTrace.push(shoppingRun.trace);
    } else {
      stylistRun = await runAgentWithTimeout(
        'stylist',
        () => stylistAgentFn(sharedContext, {}),
        timeoutMs
      );
      agentTrace.push(stylistRun.trace);
    }
  } else if (routing.executionMode === 'parallel') {
    const [wRun, sRun] = await Promise.all([
      runAgentWithTimeout(
        'wardrobe',
        () => wardrobeAgentFn(sharedContext, {}),
        timeoutMs
      ),
      runAgentWithTimeout(
        'stylist',
        () => stylistAgentFn(sharedContext, {}),
        timeoutMs
      ),
    ]);
    wardrobeRun = wRun;
    stylistRun = sRun;
    agentTrace.push(wRun.trace, sRun.trace);
  } else {
    // Sequential pipeline: Wardrobe (if included) -> Stylist (if included) -> Shopping
    if (routing.agents.includes('wardrobe')) {
      wardrobeRun = await runAgentWithTimeout(
        'wardrobe',
        () => wardrobeAgentFn(sharedContext, {}),
        timeoutMs
      );
      agentTrace.push(wardrobeRun.trace);
    }

    if (routing.agents.includes('stylist')) {
      const validatedWardrobeInsights =
        wardrobeRun?.ok &&
        wardrobeRun.result?.insights &&
        typeof wardrobeRun.result.insights === 'object'
          ? wardrobeRun.result.insights
          : null;

      stylistRun = await runAgentWithTimeout(
        'stylist',
        () =>
          stylistAgentFn(sharedContext, {
            wardrobeInsights: validatedWardrobeInsights,
          }),
        timeoutMs
      );
      agentTrace.push(stylistRun.trace);
    }

    if (routing.agents.includes('shopping')) {
      const missingFromStylist =
        stylistRun?.ok && Array.isArray(stylistRun.result?.missingItemsForShopping)
          ? stylistRun.result.missingItemsForShopping
          : [];
      const missingFromWardrobe =
        wardrobeRun?.ok &&
        Array.isArray(wardrobeRun.result?.insights?.missingEssentials)
          ? wardrobeRun.result.insights.missingEssentials
          : [];
      const handoffMissing =
        missingFromStylist.length > 0 ? missingFromStylist : missingFromWardrobe;

      shoppingRun = await runAgentWithTimeout(
        'shopping',
        () =>
          shoppingAgentFn(sharedContext, {
            missingItems: handoffMissing,
            shouldSearchLiveCatalog: routing.shouldSearchLiveCatalog,
            searchQuery: routing.searchQuery,
            deps: deps.shoppingDeps,
          }),
        timeoutMs
      );
      agentTrace.push(shoppingRun.trace);
    }
  }

  for (const [name, run] of [
    ['wardrobe', wardrobeRun],
    ['stylist', stylistRun],
    ['shopping', shoppingRun],
  ]) {
    if (run && !run.ok) {
      degradedAgents.push({ agent: name, reason: run.error });
    }
  }

  const rawReply = composeUnifiedReply({
    routing,
    wardrobeRes: wardrobeRun,
    stylistRes: stylistRun,
    shoppingRes: shoppingRun,
    degradedAgents,
  });

  // Automatic language detection is always active; legacy stored manual preferences
  // no longer lock users to an earlier language.
  const effectivePref = 'auto';
  const detection = detectMessageLanguage(prompt, {
    preferredLanguage: effectivePref,
    previousLanguage: payload?.previousLanguage || 'en',
  });
  const outfit = stylistRun?.ok ? stylistRun.result?.outfit || null : null;
  const localizeFn = deps.localizeStylistReply || localizeStylistReply;
  const localized = await localizeFn({
    reply: rawReply,
    targetLanguage: detection.language,
    outfit,
  });
  const reply = localized?.text || rawReply;
  const languageMeta = LANGUAGE_REGISTRY[detection.language] || LANGUAGE_REGISTRY.en;

  const alternatives = stylistRun?.ok
    ? stylistRun.result?.alternatives || []
    : [];
  const weather = stylistRun?.ok ? stylistRun.result?.weather || null : null;
  const weatherFallback = stylistRun?.ok
    ? stylistRun.result?.weatherFallback || null
    : null;
  const intent = stylistRun?.ok ? stylistRun.result?.intent || null : null;
  const wardrobeInsights = wardrobeRun?.ok
    ? wardrobeRun.result?.insights || null
    : null;
  const shoppingRecommendations = shoppingRun?.ok
    ? shoppingRun.result?.shoppingRecommendations || null
    : null;
  const budgetContext = shoppingRun?.ok
    ? shoppingRun.result?.budgetContext || null
    : null;

  // Persist turn into StylingConversation (without storing secrets or raw traces)
  let persistedConversationId = conversationDoc ? String(conversationDoc._id) : null;
  if (ConversationModel) {
    try {
      const outfitOccasion = outfit?.occasion || stylistRun?.result?.intent?.occasion || 'Casual';
      const outfitSeason = stylistRun?.result?.intent?.seasonHint || null;
      const garmentIds = (outfit?.items || [])
        .map((it) => it?.garment?._id)
        .filter(Boolean);

      if (!conversationDoc && typeof ConversationModel.create === 'function') {
        conversationDoc = await ConversationModel.create({
          userId,
          title: prompt.slice(0, 60),
          currentOccasion: outfitOccasion,
          currentSeason: outfitSeason,
          messages: [
            { role: 'user', text: prompt, occasion: outfitOccasion, season: outfitSeason },
            {
              role: 'assistant',
              text: reply,
              occasion: outfitOccasion,
              season: outfitSeason,
              combinationKey: outfit?.combinationKey || null,
              garmentIds,
            },
          ],
          ...(outfit
            ? {
                latestRecommendation: {
                  combinationKey: outfit.combinationKey || null,
                  title: outfit.title || '',
                  occasion: outfitOccasion,
                  season: outfitSeason || '',
                  garmentIds,
                },
              }
            : {}),
        });
        persistedConversationId = String(conversationDoc._id);
      } else if (conversationDoc && typeof conversationDoc.save === 'function') {
        const nextMessages = [
          ...(conversationDoc.messages || []),
          { role: 'user', text: prompt, occasion: outfitOccasion, season: outfitSeason },
          {
            role: 'assistant',
            text: reply,
            occasion: outfitOccasion,
            season: outfitSeason,
            combinationKey: outfit?.combinationKey || null,
            garmentIds,
          },
        ].slice(-MAX_CONVERSATION_MESSAGES);

        conversationDoc.messages = nextMessages;
        if (outfit) {
          conversationDoc.currentOccasion = outfitOccasion;
          if (outfitSeason) conversationDoc.currentSeason = outfitSeason;
          conversationDoc.latestRecommendation = {
            combinationKey: outfit.combinationKey || null,
            title: outfit.title || '',
            occasion: outfitOccasion,
            season: outfitSeason || '',
            garmentIds,
          };
        }
        await conversationDoc.save();
        persistedConversationId = String(conversationDoc._id);
      }
    } catch {
      // Non-fatal: return unified response even if conversation save fails
    }
  }

  return {
    reply,
    primaryAgent: routing.primaryAgent,
    executionMode: routing.executionMode,
    agentsInvoked: routing.agents,
    agentTrace,
    outfit,
    alternatives,
    weather,
    weatherFallback,
    intent,
    preferredLanguage: effectivePref,
    detectedLanguage: detection.language,
    languageConfidence: detection.confidence,
    languageSource: detection.source,
    replyLanguage: localized?.language || detection.language,
    languageMeta,
    wardrobeInsights,
    shoppingRecommendations,
    budgetContext,
    conversationId: persistedConversationId,
    degradedAgents,
    clarificationRequired: Boolean(stylistRun?.ok && stylistRun.result?.clarificationRequired),
    clarificationOptions: stylistRun?.ok ? stylistRun.result?.clarificationOptions || [] : [],
  };
};
