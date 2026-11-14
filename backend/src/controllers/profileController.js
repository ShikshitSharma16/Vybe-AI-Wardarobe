import { getOrCreateUserProfile } from '../services/personalizationService.js';
import PreferenceFeedback from '../models/PreferenceFeedback.js';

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
      'budgetPreference',
      'personalizationEnabled',
    ];

    for (const field of updatableFields) {
      if (req.body[field] !== undefined) {
        profile[field] = req.body[field];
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

