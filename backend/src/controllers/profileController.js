import { getOrCreateUserProfile } from '../services/personalizationService.js';
import PreferenceFeedback from '../models/PreferenceFeedback.js';
import {
  LANGUAGE_PREFERENCE_VALUES,
  normalizeLanguagePreference,
} from '../services/languageService.js';

export const getProfile = async (req, res) => {
  try {
    const profile = await getOrCreateUserProfile(req.userId);
    const recentFeedback = await PreferenceFeedback.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

    res.json({
      success: true,
      profile,
      recentFeedback,
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch user profile',
    });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const profile = await getOrCreateUserProfile(req.userId);

    const updatableFields = [
      'name',
      'stylePreferences',
      'favoriteColors',
      'dislikedColors',
      'favoriteCategories',
      'preferredOccasions',
      'preferredSeason',
      'defaultLocation',
      'budgetPreference',
      'personalizationEnabled',
    ];

    for (const field of updatableFields) {
      if (req.body[field] !== undefined) {
        profile[field] = req.body[field];
      }
    }

    if (req.body.preferredLanguage !== undefined) {
      const rawLang = String(req.body.preferredLanguage || '').trim().toLowerCase();
      if (!LANGUAGE_PREFERENCE_VALUES.includes(rawLang)) {
        return res.status(400).json({
          success: false,
          message: `preferredLanguage must be one of: ${LANGUAGE_PREFERENCE_VALUES.join(', ')}`,
        });
      }
      profile.preferredLanguage = normalizeLanguagePreference(rawLang);
    }

    if (
      req.body.fragrancePreferences &&
      typeof req.body.fragrancePreferences === 'object'
    ) {
      const fp = req.body.fragrancePreferences;
      profile.fragrancePreferences = {
        preferredNotes: Array.isArray(fp.preferredNotes)
          ? fp.preferredNotes.map((s) => String(s).trim()).filter(Boolean)
          : profile.fragrancePreferences?.preferredNotes || [],
        avoidNotes: Array.isArray(fp.avoidNotes)
          ? fp.avoidNotes.map((s) => String(s).trim()).filter(Boolean)
          : profile.fragrancePreferences?.avoidNotes || [],
        ownedFragrances: Array.isArray(fp.ownedFragrances)
          ? fp.ownedFragrances.map((s) => String(s).trim()).filter(Boolean)
          : profile.fragrancePreferences?.ownedFragrances || [],
      };
    }

    if (req.body.overallBudgetInr !== undefined) {
      const rawOverall = req.body.overallBudgetInr;
      if (rawOverall === null || rawOverall === '') {
        profile.overallBudgetInr = null;
      } else if (
        typeof rawOverall !== 'number' ||
        !Number.isFinite(rawOverall) ||
        rawOverall < 0
      ) {
        return res.status(400).json({
          success: false,
          message: 'overallBudgetInr must be a non-negative INR amount or null.',
        });
      } else {
        profile.overallBudgetInr = Math.round(rawOverall);
      }
    }

    if (req.body.categoryBudgetsInr !== undefined) {
      const rawCatMap = req.body.categoryBudgetsInr;
      if (rawCatMap === null) {
        profile.categoryBudgetsInr = new Map();
      } else if (typeof rawCatMap !== 'object' || Array.isArray(rawCatMap)) {
        return res.status(400).json({
          success: false,
          message: 'categoryBudgetsInr must be an object mapping category slots to INR amounts.',
        });
      } else {
        const nextMap = new Map();
        const allowedSlots = new Set([
          'top',
          'bottom',
          'outerwear',
          'shoes',
          'traditional',
          'accessory',
        ]);
        for (const [slotKey, rawVal] of Object.entries(rawCatMap)) {
          const cleanSlot = String(slotKey).trim().toLowerCase();
          if (!allowedSlots.has(cleanSlot)) {
            return res.status(400).json({
              success: false,
              message: `Unsupported budget category: ${slotKey}`,
            });
          }
          if (rawVal === null || rawVal === '') continue;
          if (
            typeof rawVal !== 'number' ||
            !Number.isFinite(rawVal) ||
            rawVal < 0
          ) {
            return res.status(400).json({
              success: false,
              message: `Budget for ${slotKey} must be a non-negative INR amount.`,
            });
          }
          nextMap.set(cleanSlot, Math.round(rawVal));
        }
        profile.categoryBudgetsInr = nextMap;
      }
    }

    await profile.save();

    res.json({
      success: true,
      message: 'Preferences updated successfully!',
      profile,
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(400).json({
      success: false,
      message: 'Unable to update preferences',
    });
  }
};

export const resetLearnedPreferences = async (req, res) => {
  try {
    const profile = await getOrCreateUserProfile(req.userId);
    profile.learnedSignals = {
      acceptedColors: new Map(),
      rejectedColors: new Map(),
      acceptedStyles: new Map(),
      rejectedStyles: new Map(),
      acceptedOccasions: new Map(),
    };
    await profile.save();

    res.json({
      success: true,
      message: 'Learned personalization signals cleared.',
      profile,
    });
  } catch (error) {
    console.error('Reset learning error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to reset learned signals',
    });
  }
};

