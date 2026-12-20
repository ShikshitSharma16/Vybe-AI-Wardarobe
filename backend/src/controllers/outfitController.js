import mongoose from 'mongoose';
import Garment from '../models/Garment.js';
import Outfit from '../models/Outfit.js';
import UserProfile from '../models/UserProfile.js';
import { buildUserFilter } from '../middleware/userContext.js';
import {
  SUPPORTED_OCCASIONS,
  generateRuleBasedCandidates,
} from '../services/recommendationEngine.js';
import {
  getOrCreateUserProfile,
  normalizeFeedbackReasons,
  parseAndValidateRating,
  personalizeOutfitCandidates,
  recordFeedbackAndUpdateProfile,
  resolvePreferredDefaultOccasion,
} from '../services/personalizationService.js';
import {
  computeOutfitPurchaseStatus,
  enrichMissingItemsWithShoppingGuidance,
  resolveAuthoritativeOutfitPurchaseState,
} from '../services/shoppingService.js';
import { enrichOutfitWithStylistIntelligence } from '../services/stylistIntelligenceService.js';
import { evaluateOutfitStyling } from '../services/outfitFeedbackService.js';
import { parseStrictBooleanFlag } from '../services/visionStylingService.js';
import { fetchWeatherContext } from '../services/weatherService.js';
import {
  analyzeWeatherWardrobeNeeds,
  mergeWeatherMissingItems,
} from '../services/weatherStylingService.js';

export const recommendOutfits = async (req, res) => {
  try {
    const rawOccasion = req.query.occasion
      ? String(req.query.occasion).trim()
      : null;
    const colorHint = req.query.color ? String(req.query.color).trim() : null;
    const seasonHint = req.query.season ? String(req.query.season).trim() : null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 5, 1), 10);

    const garments = await Garment.find(buildUserFilter(req.userId)).lean();
    const profile = await getOrCreateUserProfile(req.userId);

    const hasCoords =
      req.query.lat !== undefined &&
      req.query.lon !== undefined &&
      req.query.lat !== '' &&
      req.query.lon !== '';
    const rawLocation =
      typeof req.query.location === 'string' ? req.query.location.trim() : '';
    const effectiveLocation = rawLocation || String(profile?.defaultLocation || '').trim();
    const shouldFetchWeather =
      req.query.weather !== '0' && Boolean(hasCoords || effectiveLocation);
    const liveWeather = shouldFetchWeather
      ? await fetchWeatherContext({
          latitude: req.query.lat,
          longitude: req.query.lon,
          locationName: effectiveLocation || null,
          targetDay: req.query.targetDay === 'tomorrow' ? 'tomorrow' : 'today',
          departureHour: req.query.departureHour ?? null,
          timeOfDay: req.query.timeOfDay ?? null,
        })
      : null;

    const isAutoOccasion =
      !rawOccasion || rawOccasion.toLowerCase() === 'auto';
    const occasion = isAutoOccasion
      ? resolvePreferredDefaultOccasion({
          garments,
          profile,
          seasonHint:
            seasonHint ||
            (liveWeather?.ok && liveWeather.inferredSeason !== 'All-Season'
              ? liveWeather.inferredSeason
              : null),
        })
      : rawOccasion;

    const ruleResult = generateRuleBasedCandidates(garments, {
      occasion,
      colorHint,
      seasonHint,
      weatherContext: liveWeather?.ok ? liveWeather : null,
      limit: Math.max(limit * 3, 12),
    });

    if (ruleResult.outfits.length === 0) {
      return res.json({
        success: true,
        occasion,
        supportedOccasions: SUPPORTED_OCCASIONS,
        engineMode: 'rule-based',
        message: ruleResult.readinessMessage,
        missingCategories: ruleResult.missingCategories,
        count: 0,
        outfits: [],
      });
    }

    const personalizedResult = await personalizeOutfitCandidates(
      req.userId,
      ruleResult.outfits,
      { preloadedProfile: profile }
    );

    const topOutfits = personalizedResult.outfits.slice(0, limit);
    const enrichedOutfits = await Promise.all(
      topOutfits.map(async (outfit) => {
        const weatherGuidance = liveWeather?.ok
          ? analyzeWeatherWardrobeNeeds({
              garments,
              outfit,
              weatherContext: liveWeather,
            })
          : null;
        const missingWithWeather = weatherGuidance
          ? mergeWeatherMissingItems(outfit.missingItems || [], weatherGuidance)
          : outfit.missingItems;

        const enrichedMissing = await enrichMissingItemsWithShoppingGuidance(
          missingWithWeather,
          {
            occasion: outfit.occasion,
            budgetPreference: personalizedResult.profile.budgetPreference,
            overallBudgetInr:
              personalizedResult.profile.overallBudgetInr ?? null,
            categoryBudgetsInr:
              personalizedResult.profile.categoryBudgetsInr ?? null,
            pairedColors: (outfit.items || [])
              .map((i) => i?.garment?.color)
              .filter(Boolean),
          }
        );

        const reconciled = resolveAuthoritativeOutfitPurchaseState({
          missingItems: enrichedMissing,
          weatherGuidance,
          weatherVerified: Boolean(liveWeather?.ok),
          occasion: outfit.occasion,
          pairedColors: (outfit.items || [])
            .map((i) => i?.garment?.color)
            .filter(Boolean),
        });

        return enrichOutfitWithStylistIntelligence({
          outfit: {
            ...outfit,
            ...(weatherGuidance ? { weatherGuidance } : {}),
            missingItems: reconciled.authoritativeMissingItems,
            purchaseStatus: reconciled.purchaseStatus,
          },
          allGarments: garments,
          profile: personalizedResult.profile,
          weatherContext: liveWeather?.ok ? liveWeather : null,
          season: personalizedResult.profile?.preferredSeason || 'All-Season',
        });
      })
    );

    res.json({
      success: true,
      occasion,
      supportedOccasions: SUPPORTED_OCCASIONS,
      engineMode: personalizedResult.engineMode,
      allCandidatesRejectedFallback: Boolean(
        personalizedResult.allCandidatesRejectedFallback
      ),
      weather: liveWeather?.ok ? liveWeather : null,
      weatherFallback:
        liveWeather && !liveWeather.ok
          ? { code: liveWeather.code, message: liveWeather.message }
          : null,
      count: enrichedOutfits.length,
      outfits: enrichedOutfits,
    });
  } catch (error) {
    console.error('Outfit recommendation error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to generate outfit recommendations',
    });
  }
};

export const saveOutfit = async (req, res) => {
  try {
    const {
      title,
      occasion = 'Casual',
      items = [],
      garmentIds = [],
      missingItems = [],
      explanation = '',
      score = 0,
      source = 'rule-engine',
    } = req.body;

    const resolvedGarmentIds =
      garmentIds.length > 0
        ? garmentIds
        : items.map((item) => item.garment?._id || item.garment).filter(Boolean);

    if (resolvedGarmentIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one garment is required to save an outfit.',
      });
    }

    const formattedItems = items
      .map((item) => ({
        slot: item.slot || 'item',
        garment: item.garment?._id || item.garment,
      }))
      .filter((item) => item.garment);

    const normalizedMissingInput = Array.isArray(missingItems)
      ? missingItems
          .filter((m) => m && m.slot && m.label)
          .map((m) => ({
            slot: m.slot,
            label: m.label,
            reason: m.reason || '',
            priority: m.priority || 'recommended',
          }))
      : [];

    const outfit = await Outfit.create({
      userId: req.userId,
      title: title?.trim() || `${occasion} Outfit`,
      occasion,
      items: formattedItems,
      garmentIds: resolvedGarmentIds,
      missingItems: normalizedMissingInput,
      explanation,
      score,
      source,
    });

    const populated = await Outfit.findById(outfit._id)
      .populate('items.garment')
      .populate('garmentIds');

    // Record positive save feedback for personalization
    const garments = await Garment.find({
      _id: { $in: resolvedGarmentIds },
    }).lean();

    await recordFeedbackAndUpdateProfile({
      userId: req.userId,
      outfitId: outfit._id,
      garmentIds: resolvedGarmentIds,
      occasion,
      action: 'saved',
      colors: garments.map((g) => g.color),
      styles: garments.map((g) => g.style),
    });

    res.status(201).json({
      success: true,
      message: 'Outfit saved to your collection!',
      outfit: populated,
    });
  } catch (error) {
    console.error('Save outfit error:', error);
    res.status(400).json({
      success: false,
      message: 'Unable to save outfit',
    });
  }
};

const readSavedOutfitsProfile = async (userId) => {
  try {
    const query = UserProfile.findOne({ userId });
    if (!query) return null;
    const doc =
      typeof query.lean === 'function' ? await query.lean() : await query;
    if (!doc) return null;
    return typeof doc.toObject === 'function' ? doc.toObject() : doc;
  } catch {
    return null;
  }
};

export const getSavedOutfits = async (req, res) => {
  try {
    const rawOutfits = await Outfit.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .populate('items.garment')
      .populate('garmentIds');

    const plainOutfits = (Array.isArray(rawOutfits) ? rawOutfits : []).map(
      (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : { ...doc })
    );

    const hasAnyMissingItems = plainOutfits.some(
      (outfit) =>
        Array.isArray(outfit?.missingItems) &&
        outfit.missingItems.some((m) => m && m.slot && m.label)
    );

    const profile = hasAnyMissingItems
      ? await readSavedOutfitsProfile(req.userId)
      : null;

    const outfits = await Promise.all(
      plainOutfits.map(async (outfit) => {
        const storedMissing = Array.isArray(outfit?.missingItems)
          ? outfit.missingItems
              .filter((m) => m && m.slot && m.label)
              .map((m) => ({
                slot: m.slot,
                label: m.label,
                reason: m.reason || '',
                priority: m.priority || 'recommended',
              }))
          : [];

        if (storedMissing.length === 0) {
          return {
            ...outfit,
            missingItems: [],
            purchaseStatus: computeOutfitPurchaseStatus({
              missingItems: [],
              weatherGuidance: null,
              weatherVerified: false,
            }),
          };
        }

        const itemColors = (Array.isArray(outfit.items) ? outfit.items : [])
          .map((i) => i?.garment?.color)
          .filter(Boolean);
        const garmentColors =
          itemColors.length > 0
            ? itemColors
            : (Array.isArray(outfit.garmentIds) ? outfit.garmentIds : [])
                .map((g) => g?.color)
                .filter(Boolean);

        // Restore budget-aware guidance and verified search links on read without live catalog requests
        const restoredMissingItems = await enrichMissingItemsWithShoppingGuidance(
          storedMissing,
          {
            occasion: outfit.occasion || 'Casual',
            budgetPreference: profile?.budgetPreference || '2000-5000',
            overallBudgetInr: profile?.overallBudgetInr ?? null,
            categoryBudgetsInr: profile?.categoryBudgetsInr ?? null,
            pairedColors: garmentColors,
            catalogFetcher: null,
          }
        );

        return {
          ...outfit,
          missingItems: restoredMissingItems,
          purchaseStatus: computeOutfitPurchaseStatus({
            missingItems: restoredMissingItems,
            weatherGuidance: null,
            weatherVerified: false,
          }),
        };
      })
    );

    res.json({
      success: true,
      count: outfits.length,
      outfits,
    });
  } catch (error) {
    console.error('Get saved outfits error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch saved outfits',
    });
  }
};

export const deleteSavedOutfit = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid outfit ID',
      });
    }

    const deleted = await Outfit.findOneAndDelete({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Saved outfit not found',
      });
    }

    res.json({
      success: true,
      message: 'Saved outfit removed.',
    });
  } catch (error) {
    console.error('Delete saved outfit error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to delete saved outfit',
    });
  }
};

export const submitOutfitFeedback = async (req, res) => {
  try {
    const {
      outfitId = null,
      garmentIds = [],
      occasion = 'Casual',
      action,
      rating = null,
      reasons = undefined,
      reason = '',
      worn = false,
    } = req.body;

    if (!['accepted', 'rejected', 'saved', 'worn', 'rated'].includes(action)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid feedback action.',
      });
    }

    const ratingCheck = parseAndValidateRating(rating, {
      required: action === 'rated',
    });
    if (!ratingCheck.valid) {
      return res.status(400).json({
        success: false,
        message: ratingCheck.message,
      });
    }

    const reasonsCheck = normalizeFeedbackReasons(reasons);
    if (!reasonsCheck.valid) {
      return res.status(400).json({
        success: false,
        message: reasonsCheck.message,
      });
    }

    let verifiedOutfitId = null;
    let candidateGarmentIds = Array.isArray(garmentIds)
      ? garmentIds.filter((id) => mongoose.Types.ObjectId.isValid(id))
      : [];

    if (outfitId !== null && outfitId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(outfitId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid outfit ID.',
        });
      }
      const ownedOutfit = await Outfit.findOne({
        _id: outfitId,
        userId: req.userId,
      }).lean();
      if (!ownedOutfit) {
        return res.status(404).json({
          success: false,
          message: 'Outfit not found for this user.',
        });
      }
      verifiedOutfitId = ownedOutfit._id;
      if (candidateGarmentIds.length === 0) {
        candidateGarmentIds = (ownedOutfit.garmentIds || [])
          .map(String)
          .filter((id) => mongoose.Types.ObjectId.isValid(id));
      }
    }

    const garments =
      candidateGarmentIds.length > 0
        ? await Garment.find({
            _id: { $in: candidateGarmentIds },
            ...buildUserFilter(req.userId),
          }).lean()
        : [];

    const verifiedGarmentIds = garments.map((g) => g._id);
    if (verifiedGarmentIds.length === 0 && !verifiedOutfitId) {
      return res.status(400).json({
        success: false,
        message:
          'At least one verified garment ID or outfit ID is required to record feedback.',
      });
    }

    const result = await recordFeedbackAndUpdateProfile({
      userId: req.userId,
      outfitId: verifiedOutfitId,
      garmentIds: verifiedGarmentIds,
      occasion,
      action,
      rating: ratingCheck.rating,
      reasons: reasonsCheck.reasons,
      reason,
      worn: Boolean(worn || action === 'worn'),
      colors: garments.map((g) => g.color),
      styles: garments.map((g) => g.style),
    });

    res.status(201).json({
      success: true,
      message:
        action === 'rejected'
          ? 'Feedback recorded. Future recommendations will adjust accordingly.'
          : action === 'rated'
            ? `Thanks! Your ${ratingCheck.rating}/5 rating has been saved.`
            : 'Thanks! Your styling preference has been saved.',
      feedback: result.feedback,
      signalUpdated: result.signalUpdated,
    });
  } catch (error) {
    console.error('Submit outfit feedback error:', error);
    res.status(400).json({
      success: false,
      message: 'Unable to record feedback',
    });
  }
};

export const checkOutfitStyling = async (req, res) => {
  try {
    const occasion = String(req.body?.occasion || 'Casual').trim() || 'Casual';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes : '';
    const photoConsentGranted = parseStrictBooleanFlag(
      req.body?.photoConsentGranted
    );
    const nonPersonalImageConfirmed = parseStrictBooleanFlag(
      req.body?.nonPersonalImageConfirmed
    );
    let garmentIds = [];

    if (req.body?.garmentIds) {
      if (Array.isArray(req.body.garmentIds)) {
        garmentIds = req.body.garmentIds;
      } else if (typeof req.body.garmentIds === 'string') {
        try {
          const parsed = JSON.parse(req.body.garmentIds);
          garmentIds = Array.isArray(parsed) ? parsed : [];
        } catch {
          garmentIds = req.body.garmentIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }
      }
    }

    const validIds = garmentIds.filter((id) =>
      mongoose.Types.ObjectId.isValid(id)
    );
    const garments =
      validIds.length > 0
        ? await Garment.find({
            _id: { $in: validIds },
            ...buildUserFilter(req.userId),
          }).lean()
        : [];

    const evaluation = await evaluateOutfitStyling({
      userId: req.userId,
      garments,
      occasion,
      hasPhoto: Boolean(req.file),
      photoBuffer: req.file?.buffer || null,
      photoMimeType: req.file?.mimetype || null,
      photoConsentGranted,
      nonPersonalImageConfirmed,
      notes,
    });

    res.json({
      success: true,
      evaluation,
    });
  } catch {
    console.warn('[vybe:style-check]', {
      operation: 'checkOutfitStyling',
      code: 'STYLE_CHECK_INTERNAL_ERROR',
    });
    res.status(500).json({
      success: false,
      message: 'Unable to analyze outfit styling',
    });
  }
};

