import mongoose from 'mongoose';
import Garment from '../models/Garment.js';
import UserProfile from '../models/UserProfile.js';
import WearHistory from '../models/WearHistory.js';
import StylingConversation, {
  MAX_CONVERSATION_MESSAGES,
} from '../models/StylingConversation.js';
import { buildUserFilter } from '../middleware/userContext.js';
import { isLlmConfigured } from '../services/llmStylingService.js';
import { transcribeAudioClip } from '../services/audioTranscriptionService.js';
import { getOrCreateUserProfile } from '../services/personalizationService.js';
import {
  enrichMissingItemsWithShoppingGuidance,
  resolveAuthoritativeOutfitPurchaseState,
} from '../services/shoppingService.js';
import {
  analyzeWeatherWardrobeNeeds,
  mergeWeatherMissingItems,
} from '../services/weatherStylingService.js';
import { fetchWeatherContext } from '../services/weatherService.js';
import { enrichOutfitWithStylistIntelligence } from '../services/stylistIntelligenceService.js';
import {
  handleConversationalStylingTurn,
  handleStylingAssistantRequest,
  hydrateConversationAlternatives,
  parseDailyWeatherIntent,
  reconcilePersistedMissingItems,
} from '../services/assistantService.js';

const resolveAssistantLiveWeather = async ({
  userId,
  body = {},
  prompt = '',
  preloadedProfile = null,
}) => {
  if (body?.weatherContext && body.weatherContext.ok) {
    return body.weatherContext;
  }

  const hasCoords =
    body?.lat !== undefined &&
    body?.lon !== undefined &&
    body?.lat !== null &&
    body?.lon !== null &&
    body?.lat !== '' &&
    body?.lon !== '';

  let locationName =
    typeof body?.location === 'string' && body.location.trim()
      ? body.location.trim()
      : '';

  if (!hasCoords && !locationName && userId) {
    const profile =
      preloadedProfile ||
      (await getOrCreateUserProfile(userId).catch(() => null));
    if (profile?.defaultLocation) {
      locationName = String(profile.defaultLocation).trim();
    }
  }

  if (!hasCoords && !locationName) {
    return null;
  }

  const promptTiming = parseDailyWeatherIntent(prompt);
  return fetchWeatherContext({
    latitude: body?.lat,
    longitude: body?.lon,
    locationName: locationName || null,
    targetDay: body?.targetDay || promptTiming.targetDay || 'today',
    departureHour: body?.departureHour ?? promptTiming.departureHour ?? null,
    timeOfDay: body?.timeOfDay ?? promptTiming.timeOfDay ?? null,
  });
};

const loadOptionalLlmContext = async (userId) => {
  if (!isLlmConfigured()) {
    return { profile: null, wearHistorySummary: [] };
  }
  try {
    const [profile, recentHistory] = await Promise.all([
      UserProfile.findOne({ userId }).lean(),
      WearHistory.find({ userId }).sort({ wornAt: -1 }).limit(5).lean(),
    ]);
    return {
      profile: profile || null,
      wearHistorySummary: (recentHistory || []).map((entry) => ({
        title: entry.outfitTitle,
        occasion: entry.occasion,
        wornAt: entry.wornAt,
      })),
    };
  } catch {
    return { profile: null, wearHistorySummary: [] };
  }
};

const appendTurnMessages = (conversation, userText, turnResult) => {
  const nextMessages = [
    ...(conversation.messages || []),
    {
      role: 'user',
      text: userText,
      occasion: turnResult.intent?.occasion || null,
      season: turnResult.nextState?.currentSeason || null,
      createdAt: new Date(),
    },
    {
      role: 'assistant',
      text: turnResult.reply,
      occasion: turnResult.intent?.occasion || null,
      season: turnResult.nextState?.currentSeason || null,
      combinationKey:
        turnResult.nextState?.latestRecommendation?.combinationKey || null,
      garmentIds:
        turnResult.nextState?.latestRecommendation?.garmentIds || [],
      createdAt: new Date(),
    },
  ];

  // Enforce bounded conversation document growth
  conversation.messages = nextMessages.slice(-MAX_CONVERSATION_MESSAGES);
};

export const askStylingAssistant = async (req, res) => {
  try {
    const { prompt = '', occasion = null } = req.body || {};

    if (!String(prompt).trim() && !occasion) {
      return res.status(400).json({
        success: false,
        message: 'Please describe your event or select an occasion.',
      });
    }

    const garments = await Garment.find(buildUserFilter(req.userId)).lean();
    const liveWeather = await resolveAssistantLiveWeather({
      userId: req.userId,
      body: req.body,
      prompt: String(prompt),
    });

    const result = await handleStylingAssistantRequest({
      userId: req.userId,
      garments,
      prompt: String(prompt),
      occasion,
      liveWeather,
    });

    if (result?.recommendedOutfit) {
      result.recommendedOutfit = enrichOutfitWithStylistIntelligence({
        outfit: result.recommendedOutfit,
        allGarments: garments,
        weatherContext: liveWeather?.ok ? liveWeather : null,
      });
    }

    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('Styling assistant error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to process styling request',
    });
  }
};

export const createConversation = async (req, res) => {
  try {
    const { prompt = '', occasion = null } = req.body || {};
    const trimmedPrompt = String(prompt).trim();

    if (!trimmedPrompt && !occasion) {
      return res.status(400).json({
        success: false,
        message: 'Please describe your event or select an occasion.',
      });
    }

    const garments = await Garment.find(buildUserFilter(req.userId)).lean();
    const { profile, wearHistorySummary } = await loadOptionalLlmContext(req.userId);
    const userDisplayText = trimmedPrompt || `${occasion} outfit`;
    const liveWeather = await resolveAssistantLiveWeather({
      userId: req.userId,
      body: req.body,
      prompt: userDisplayText,
      preloadedProfile: profile,
    });

    const turnResult = await handleConversationalStylingTurn({
      userId: req.userId,
      garments,
      prompt: userDisplayText,
      explicitOccasion: occasion,
      previousState: null,
      profile,
      wearHistorySummary,
      liveWeather,
    });

    const conversation = new StylingConversation({
      userId: req.userId,
      title: trimmedPrompt
        ? trimmedPrompt.slice(0, 60)
        : `${turnResult.nextState.currentOccasion} Session`,
      currentOccasion: turnResult.nextState.currentOccasion,
      currentSeason: turnResult.nextState.currentSeason,
      constraints: turnResult.nextState.constraints,
      latestRecommendation: turnResult.nextState.latestRecommendation || {},
      lastWeatherContext: turnResult.nextState.lastWeatherContext || null,
    });

    appendTurnMessages(conversation, userDisplayText, turnResult);
    await conversation.save();

    if (turnResult?.recommendedOutfit) {
      const ownedGarments = await Garment.find(buildUserFilter(req.userId)).lean();
      turnResult.recommendedOutfit = enrichOutfitWithStylistIntelligence({
        outfit: turnResult.recommendedOutfit,
        allGarments: ownedGarments,
        weatherContext: conversation.lastWeatherContext || null,
        season: conversation.currentSeason || 'All-Season',
      });
    }

    res.status(201).json({
      success: true,
      conversation,
      ...turnResult,
    });
  } catch (error) {
    console.error('Create styling conversation error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to start styling conversation',
    });
  }
};

export const listConversations = async (req, res) => {
  try {
    const conversations = await StylingConversation.find({
      userId: req.userId,
      status: 'active',
    })
      .sort({ updatedAt: -1 })
      .limit(15)
      .lean();

    res.json({
      success: true,
      count: conversations.length,
      conversations,
    });
  } catch (error) {
    console.error('List styling conversations error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch styling conversations',
    });
  }
};

export const getConversation = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid conversation ID.',
      });
    }

    const conversation = await StylingConversation.findOne({
      _id: id,
      userId: req.userId,
    }).lean();

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: 'Conversation not found.',
      });
    }

    // Hydrate latest outfit snapshot strictly from existing owned garments
    let recommendedOutfit = null;
    let alternatives = [];
    const savedRec = conversation.latestRecommendation;
    if (savedRec?.garmentIds?.length > 0) {
      const ownedGarments = await Garment.find(buildUserFilter(req.userId)).lean();

      const byId = new Map(ownedGarments.map((g) => [String(g._id), g]));
      const hydratedItems = savedRec.garmentIds
        .map((gid) => byId.get(String(gid)))
        .filter(Boolean)
        .map((g) => ({ slot: g.category, garment: g }));

      if (hydratedItems.length > 0) {
        const pairedColors = hydratedItems
          .map((i) => i?.garment?.color)
          .filter(Boolean);
        const persistedMissing = savedRec.missingItems || [];
        const needsProfileForEnrichment =
          persistedMissing.some(
            (item) =>
              !item?.buyingTip ||
              !item?.catalogIntegration ||
              !Array.isArray(item?.catalogIntegration?.searchLinks)
          ) ||
          (conversation.constraints?.requiredCategories || []).length > 0 ||
          Boolean(conversation.lastWeatherContext?.ok);
        const userProfile = needsProfileForEnrichment
          ? await Promise.resolve(UserProfile.findOne({ userId: req.userId }))
              .then((doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc))
              .catch(() => null)
          : null;
        const persistedWeather = conversation.lastWeatherContext?.ok
          ? conversation.lastWeatherContext
          : null;
        const outfitOccasion =
          savedRec.occasion || conversation.currentOccasion || 'Casual';

        const hydratedBaseOutfit = {
          combinationKey: savedRec.combinationKey || undefined,
          title: savedRec.title || `${conversation.currentOccasion} Look`,
          occasion: outfitOccasion,
          items: hydratedItems,
        };

        const weatherGuidance = persistedWeather
          ? analyzeWeatherWardrobeNeeds({
              garments: ownedGarments,
              outfit: hydratedBaseOutfit,
              weatherContext: persistedWeather,
            })
          : null;

        const baseReconciledMissing = await reconcilePersistedMissingItems({
          missingItems: persistedMissing,
          garments: ownedGarments,
          requiredCategories: conversation.constraints?.requiredCategories || [],
          occasion: outfitOccasion,
          profile: userProfile,
          pairedColors,
        });

        const cleanedForWeather = weatherGuidance
          ? (baseReconciledMissing || []).filter((item) => !item?.weatherGap)
          : baseReconciledMissing;
        const mergedWithWeather = weatherGuidance
          ? mergeWeatherMissingItems(cleanedForWeather, weatherGuidance)
          : cleanedForWeather;
        const finalEnrichedMissing =
          mergedWithWeather.length !== baseReconciledMissing.length || weatherGuidance
            ? await enrichMissingItemsWithShoppingGuidance(mergedWithWeather, {
                occasion: outfitOccasion,
                budgetPreference: userProfile?.budgetPreference || '2000-5000',
                overallBudgetInr: userProfile?.overallBudgetInr ?? null,
                categoryBudgetsInr: userProfile?.categoryBudgetsInr ?? null,
                pairedColors,
                catalogFetcher: null,
              })
            : baseReconciledMissing;

        const authoritativeState = resolveAuthoritativeOutfitPurchaseState({
          missingItems: finalEnrichedMissing,
          weatherGuidance,
          weatherVerified: Boolean(persistedWeather),
          occasion: outfitOccasion,
          pairedColors,
        });

        recommendedOutfit = enrichOutfitWithStylistIntelligence({
          outfit: {
            ...hydratedBaseOutfit,
            ...(weatherGuidance ? { weatherGuidance } : {}),
            missingItems: authoritativeState.authoritativeMissingItems,
            purchaseStatus: authoritativeState.purchaseStatus,
            explanation:
              conversation.messages?.slice(-1)[0]?.text || '',
            score: typeof savedRec.score === 'number' ? savedRec.score : 80,
            source: 'multi-turn-deterministic-assistant',
          },
          allGarments: ownedGarments,
          profile: userProfile,
          weatherContext: persistedWeather || null,
          season: conversation.currentSeason || userProfile?.preferredSeason || 'All-Season',
        });

        alternatives = await hydrateConversationAlternatives({
          userId: req.userId,
          garments: ownedGarments,
          conversation,
          profile: userProfile,
          primaryCombinationKey: savedRec.combinationKey || null,
          weatherContext: persistedWeather,
        });
      }
    }

    res.json({
      success: true,
      conversation,
      recommendedOutfit,
      alternatives,
    });
  } catch (error) {
    console.error('Get styling conversation error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch styling conversation',
    });
  }
};

export const sendConversationMessage = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid conversation ID.',
      });
    }

    const { prompt = '', occasion = null } = req.body || {};
    const trimmedPrompt = String(prompt).trim();

    if (!trimmedPrompt && !occasion) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a follow-up message or choose an occasion.',
      });
    }

    const conversation = await StylingConversation.findOne({
      _id: id,
      userId: req.userId,
    });

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: 'Conversation not found.',
      });
    }

    const garments = await Garment.find(buildUserFilter(req.userId)).lean();
    const { profile, wearHistorySummary } = await loadOptionalLlmContext(req.userId);
    const userDisplayText = trimmedPrompt || `Choose ${occasion}`;
    const liveWeather = await resolveAssistantLiveWeather({
      userId: req.userId,
      body: req.body,
      prompt: userDisplayText,
      preloadedProfile: profile,
    });

    const turnResult = await handleConversationalStylingTurn({
      userId: req.userId,
      garments,
      prompt: userDisplayText,
      explicitOccasion: occasion,
      previousState: conversation,
      profile,
      wearHistorySummary,
      liveWeather,
    });

    conversation.currentOccasion = turnResult.nextState.currentOccasion;
    conversation.currentSeason = turnResult.nextState.currentSeason;
    conversation.constraints = turnResult.nextState.constraints;
    if (turnResult.nextState.latestRecommendation) {
      conversation.latestRecommendation =
        turnResult.nextState.latestRecommendation;
    }
    if (turnResult.nextState.lastWeatherContext !== undefined) {
      conversation.lastWeatherContext =
        turnResult.nextState.lastWeatherContext || null;
    }

    appendTurnMessages(conversation, userDisplayText, turnResult);
    await conversation.save();

    if (turnResult?.recommendedOutfit) {
      const ownedGarments = await Garment.find(buildUserFilter(req.userId)).lean();
      turnResult.recommendedOutfit = enrichOutfitWithStylistIntelligence({
        outfit: turnResult.recommendedOutfit,
        allGarments: ownedGarments,
        weatherContext: conversation.lastWeatherContext || null,
        season: conversation.currentSeason || 'All-Season',
      });
    }

    res.json({
      success: true,
      conversation,
      ...turnResult,
    });
  } catch (error) {
    console.error('Continue styling conversation error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to continue styling conversation',
    });
  }
};

export const deleteConversation = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid conversation ID.',
      });
    }

    const deleted = await StylingConversation.findOneAndDelete({
      _id: id,
      userId: req.userId,
    });

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Conversation not found.',
      });
    }

    res.json({
      success: true,
      message: 'Conversation cleared.',
    });
  } catch (error) {
    console.error('Delete styling conversation error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to delete conversation',
    });
  }
};

export const transcribeAssistantAudio = async (req, res) => {
  try {
    const authenticatedUserId =
      typeof req.userId === 'string' ? req.userId.trim() : '';
    if (!authenticatedUserId) {
      return res.status(401).json({
        success: false,
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Authenticated user context is required for voice audio transcription.',
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_AUDIO_FILE',
        message: "Please attach an audio recording using the 'audio' field.",
      });
    }

    const audioBuffer = req.file.buffer;
    const mimeType = req.file.mimetype;
    req.file.buffer = null;

    const result = await transcribeAudioClip({
      userId: authenticatedUserId,
      audioBuffer,
      mimeType,
      preferredLanguage:
        typeof req.body?.preferredLanguage === 'string'
          ? req.body.preferredLanguage.trim().toLowerCase().slice(0, 16)
          : 'auto',
    });

    if (!result.ok) {
      return res.status(result.statusCode).json({
        success: false,
        code: result.code,
        message: result.reason,
      });
    }

    return res.status(200).json({
      success: true,
      transcript: result.transcript,
    });
  } catch {
    console.warn('[vybe:voice]', {
      operation: 'transcribeAssistantAudio',
      code: 'TRANSCRIPTION_INTERNAL_ERROR',
    });
    return res.status(500).json({
      success: false,
      code: 'TRANSCRIPTION_INTERNAL_ERROR',
      message: 'Unable to transcribe audio recording',
    });
  }
};

