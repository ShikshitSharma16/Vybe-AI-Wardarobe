import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import {
  BUDGET_OPTIONS,
  COMMON_COLORS,
  OCCASIONS,
  STYLES,
  VybeTheme,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import {
  BudgetPreference,
  PreferredSeason,
  UserProfile,
} from '@/types/vybe';
import {
  TODAY_SEASONS,
  resolveInitialTodaySeason,
} from '@/utils/todaysPick';

const toggleSelection = (list: string[], value: string): string[] => {
  const exists = list.some((item) => item.toLowerCase() === value.toLowerCase());
  if (exists) {
    return list.filter((item) => item.toLowerCase() !== value.toLowerCase());
  }
  return [...list, value];
};

const CATEGORY_BUDGET_SLOTS = [
  { key: 'shoes', label: 'Shoes' },
  { key: 'outerwear', label: 'Blazer / Jacket' },
  { key: 'top', label: 'Shirts & Tops' },
  { key: 'bottom', label: 'Trousers & Jeans' },
  { key: 'accessory', label: 'Ties & Watches' },
] as const;

const parseOptionalInrInput = (raw: string): number | null | 'invalid' => {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return 'invalid';
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return 'invalid';
  return Math.round(parsed);
};

export default function ProfileScreen() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const [stylePreferences, setStylePreferences] = useState<string[]>([]);
  const [favoriteColors, setFavoriteColors] = useState<string[]>([]);
  const [dislikedColors, setDislikedColors] = useState<string[]>([]);
  const [preferredOccasions, setPreferredOccasions] = useState<string[]>([]);
  const [preferredSeason, setPreferredSeason] =
    useState<PreferredSeason>('All-Season');
  const [budgetPreference, setBudgetPreference] =
    useState<BudgetPreference>('2000-5000');
  const [overallBudgetText, setOverallBudgetText] = useState('');
  const [categoryBudgetTexts, setCategoryBudgetTexts] = useState<
    Record<string, string>
  >({});
  const [personalizationEnabled, setPersonalizationEnabled] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const hydrateState = (p: UserProfile) => {
    setProfile(p);
    setName(p.name || 'VYBE Stylist Demo');
    setStylePreferences(p.stylePreferences || []);
    setFavoriteColors(p.favoriteColors || []);
    setDislikedColors(p.dislikedColors || []);
    setPreferredOccasions(p.preferredOccasions || []);
    setPreferredSeason(resolveInitialTodaySeason(p.preferredSeason));
    setBudgetPreference(p.budgetPreference || '2000-5000');
    setOverallBudgetText(
      typeof p.overallBudgetInr === 'number' && p.overallBudgetInr > 0
        ? String(p.overallBudgetInr)
        : ''
    );
    const nextCatTexts: Record<string, string> = {};
    for (const slot of CATEGORY_BUDGET_SLOTS) {
      const val = p.categoryBudgetsInr?.[slot.key];
      if (typeof val === 'number' && val > 0) {
        nextCatTexts[slot.key] = String(val);
      }
    }
    setCategoryBudgetTexts(nextCatTexts);
    setPersonalizationEnabled(p.personalizationEnabled ?? true);
  };

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSaveStatus(null);
    try {
      const res = await vybeApi.getProfile();
      hydrateState(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile])
  );

  const handleSave = async () => {
    if (loading && !profile) return;

    const parsedOverall = parseOptionalInrInput(overallBudgetText);
    if (parsedOverall === 'invalid') {
      setSaveStatus({
        type: 'error',
        message:
          'Overall budget must be a whole INR amount (e.g. 3500) or left blank.',
      });
      return;
    }

    const parsedCategoryBudgets: Record<string, number> = {};
    for (const slot of CATEGORY_BUDGET_SLOTS) {
      const parsedVal = parseOptionalInrInput(categoryBudgetTexts[slot.key] || '');
      if (parsedVal === 'invalid') {
        setSaveStatus({
          type: 'error',
          message: `Budget for ${slot.label} must be a whole INR amount or left blank.`,
        });
        return;
      }
      if (parsedVal !== null && parsedVal > 0) {
        parsedCategoryBudgets[slot.key] = parsedVal;
      }
    }

    try {
      setSaving(true);
      setSaveStatus(null);
      const res = await vybeApi.updateProfile({
        name: name.trim() || 'VYBE Stylist Demo',
        stylePreferences,
        favoriteColors,
        dislikedColors,
        preferredOccasions,
        preferredSeason,
        budgetPreference,
        overallBudgetInr: parsedOverall,
        categoryBudgetsInr: parsedCategoryBudgets,
        personalizationEnabled,
      });
      hydrateState(res.profile);
      setSaveStatus({
        type: 'success',
        message: 'Preferences saved and applied to recommendations.',
      });
      Alert.alert(
        'Preferences Saved',
        'VYBE will use these preferences for your outfit recommendations.'
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not save preferences.';
      setSaveStatus({
        type: 'error',
        message: `${message} Your previous saved preferences remain unchanged.`,
      });
      Alert.alert('Error', message);
    } finally {
      setSaving(false);
    }
  };

  const handleResetLearning = () => {
    Alert.alert(
      'Reset learned signals?',
      'This clears automatic preference signals learned from past likes and rejections.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await vybeApi.resetLearning();
              hydrateState(res.profile);
              Alert.alert('Cleared', res.message);
            } catch {
              Alert.alert('Error', 'Unable to reset learned signals.');
            }
          },
        },
      ]
    );
  };

  const acceptedColorsCount = Object.keys(
    profile?.learnedSignals?.acceptedColors || {}
  ).length;
  const rejectedColorsCount = Object.keys(
    profile?.learnedSignals?.rejectedColors || {}
  ).length;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.eyebrow}>PERSONALIZATION ENGINE</Text>
      <Text style={styles.title}>Profile &amp; Preferences</Text>

      <StatusBanner
        loading={loading && !profile}
        loadingText="Loading preferences..."
        error={error}
        onRetry={loadProfile}
      />

      {/* Quick link to Outfit History */}
      <Pressable
        style={styles.historyBanner}
        onPress={() => router.push('/history')}
      >
        <View style={styles.historyIcon}>
          <AppIcon
            name={{ ios: 'clock.fill', android: 'history', web: 'history' }}
            size={20}
            color={VybeTheme.olivePrimary}
            fallback="◷"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.historyTitle}>Outfit History &amp; Insights</Text>
          <Text style={styles.historySub}>
            View worn combinations, dates, and rotation analytics
          </Text>
        </View>
        <AppIcon
          name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
          size={18}
          color={VybeTheme.muted}
          fallback="›"
        />
      </Pressable>

      {/* Profile Form */}
      <View style={styles.card}>
        <Text style={styles.label}>Display Name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={(text) => {
            setSaveStatus(null);
            setName(text);
          }}
          placeholder="Your name"
          placeholderTextColor={VybeTheme.mutedLight}
        />

        <View style={styles.switchRow}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={styles.label}>Personalized Styling</Text>
            <Text style={styles.helper}>
              Adjust outfit ranking based on your favorite colors, styles, and
              feedback.
            </Text>
          </View>
          <Switch
            value={personalizationEnabled}
            onValueChange={(value) => {
              setSaveStatus(null);
              setPersonalizationEnabled(value);
            }}
            trackColor={{
              false: VybeTheme.inputBorder,
              true: VybeTheme.oliveAccent,
            }}
            thumbColor="#FFFFFF"
          />
        </View>

        <Text style={styles.label}>Style Preferences</Text>
        <ChipSelector
          options={STYLES}
          selected={stylePreferences}
          onSelect={(val) => {
            setSaveStatus(null);
            setStylePreferences((prev) => toggleSelection(prev, val));
          }}
        />

        <Text style={styles.label}>Favorite Colors</Text>
        <ChipSelector
          options={COMMON_COLORS}
          selected={favoriteColors}
          onSelect={(val) => {
            setSaveStatus(null);
            setFavoriteColors((prev) => toggleSelection(prev, val));
          }}
        />

        <Text style={styles.label}>Colors I Prefer to Avoid</Text>
        <Text style={styles.sectionHelper}>
          Outfits containing these colors receive a personalization penalty
          {personalizationEnabled
            ? '.'
            : ' (paused while Personalized Styling is off).'}
        </Text>
        <ChipSelector
          options={COMMON_COLORS}
          selected={dislikedColors}
          onSelect={(val) => {
            setSaveStatus(null);
            setDislikedColors((prev) => toggleSelection(prev, val));
          }}
        />
        <Text style={styles.selectionSummary}>
          {dislikedColors.length > 0
            ? `Avoiding: ${dislikedColors.join(', ')}`
            : 'No colors currently avoided.'}
        </Text>

        <Text style={styles.label}>Preferred Occasions</Text>
        <ChipSelector
          options={OCCASIONS}
          selected={preferredOccasions}
          onSelect={(val) => {
            setSaveStatus(null);
            setPreferredOccasions((prev) => toggleSelection(prev, val));
          }}
        />

        <Text style={styles.label}>Preferred Default Season</Text>
        <Text style={styles.sectionHelper}>
          Initializes Today&apos;s Pick on the Home screen when the app opens.
        </Text>
        <ChipSelector
          options={TODAY_SEASONS}
          selected={preferredSeason}
          onSelect={(val) => {
            setSaveStatus(null);
            setPreferredSeason(resolveInitialTodaySeason(val));
          }}
        />

        <Text style={styles.label}>Shopping Budget Range</Text>
        <View style={styles.budgetGrid}>
          {BUDGET_OPTIONS.map((option) => {
            const active = budgetPreference === option.value;
            return (
              <Pressable
                key={option.value}
                style={[styles.budgetChip, active && styles.budgetChipActive]}
                onPress={() => {
                  setSaveStatus(null);
                  setBudgetPreference(option.value);
                }}
              >
                <Text
                  style={[
                    styles.budgetChipText,
                    active && styles.budgetChipTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Custom Overall Max Budget (₹ INR, optional)</Text>
        <Text style={styles.sectionHelper}>
          Overrides the preset tier when set (leave blank to use tier above).
        </Text>
        <TextInput
          style={styles.input}
          value={overallBudgetText}
          onChangeText={(text) => {
            setSaveStatus(null);
            setOverallBudgetText(text);
          }}
          placeholder="e.g. 3500"
          placeholderTextColor={VybeTheme.mutedLight}
          keyboardType="numeric"
        />

        <Text style={styles.label}>Per-Category Max Budgets (₹ INR, optional)</Text>
        <Text style={styles.sectionHelper}>
          Set tighter INR limits for specific missing categories (overrides overall budget).
        </Text>
        <View style={styles.catBudgetGrid}>
          {CATEGORY_BUDGET_SLOTS.map((slot) => (
            <View key={slot.key} style={styles.catBudgetItem}>
              <Text style={styles.catBudgetLabel}>{slot.label}</Text>
              <TextInput
                style={styles.catBudgetInput}
                value={categoryBudgetTexts[slot.key] || ''}
                onChangeText={(text) => {
                  setSaveStatus(null);
                  setCategoryBudgetTexts((prev) => ({
                    ...prev,
                    [slot.key]: text,
                  }));
                }}
                placeholder="₹ Any"
                placeholderTextColor={VybeTheme.mutedLight}
                keyboardType="numeric"
              />
            </View>
          ))}
        </View>

        {saveStatus ? (
          <View
            style={[
              styles.saveFeedbackBox,
              saveStatus.type === 'success'
                ? styles.saveFeedbackSuccess
                : styles.saveFeedbackError,
            ]}
          >
            <Text
              style={[
                styles.saveFeedbackText,
                saveStatus.type === 'success'
                  ? styles.saveFeedbackTextSuccess
                  : styles.saveFeedbackTextError,
              ]}
            >
              {saveStatus.message}
            </Text>
            {saveStatus.type === 'error' && profile ? (
              <Pressable
                style={styles.revertBtn}
                onPress={() => {
                  hydrateState(profile);
                  setSaveStatus(null);
                }}
              >
                <Text style={styles.revertBtnText}>Restore Last Saved</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <Pressable
          style={[
            styles.saveBtn,
            (saving || (loading && !profile)) && { opacity: 0.6 },
          ]}
          onPress={handleSave}
          disabled={saving || (loading && !profile)}
        >
          {saving ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.saveBtnText}>Save Preferences</Text>
          )}
        </Pressable>
      </View>

      {/* Learned Signals Summary */}
      <View style={styles.card}>
        <Text style={styles.sectionEyebrow}>ADAPTIVE LEARNING</Text>
        <Text style={styles.learnedText}>
          Liked color signals tracked: {acceptedColorsCount} · Disliked color
          signals tracked: {rejectedColorsCount}
        </Text>
        <Pressable style={styles.resetBtn} onPress={handleResetLearning}>
          <Text style={styles.resetBtnText}>Reset Learned Signals</Text>
        </Pressable>
      </View>

      <View style={styles.footerNote}>
        <Text style={styles.footerTitle}>DEMO PROFILE MODE</Text>
        <Text style={styles.footerText}>
          Running with default user ID ({profile?.userId || 'default-vybe-user'}).
          Database models and API headers are ready for multi-user login in a
          future release.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: VybeTheme.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 36,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: VybeTheme.oliveAccent,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: VybeTheme.ink,
    marginTop: 2,
    marginBottom: 16,
  },
  historyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: VybeTheme.sageTint,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
  },
  historyIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: VybeTheme.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: VybeTheme.ink,
  },
  historySub: {
    fontSize: 12,
    color: VybeTheme.inkSecondary,
    marginTop: 2,
  },
  card: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: VybeTheme.ink,
    marginTop: 14,
    marginBottom: 8,
  },
  helper: {
    fontSize: 12,
    lineHeight: 17,
    color: VybeTheme.muted,
  },
  sectionHelper: {
    fontSize: 12,
    lineHeight: 17,
    color: VybeTheme.muted,
    marginBottom: 8,
  },
  selectionSummary: {
    fontSize: 12,
    color: VybeTheme.inkSecondary,
    marginTop: 8,
  },
  saveFeedbackBox: {
    borderRadius: 12,
    padding: 12,
    marginTop: 18,
  },
  saveFeedbackSuccess: {
    backgroundColor: VybeTheme.successBg,
  },
  saveFeedbackError: {
    backgroundColor: VybeTheme.dangerBg,
  },
  saveFeedbackText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  saveFeedbackTextSuccess: {
    color: VybeTheme.successText,
  },
  saveFeedbackTextError: {
    color: VybeTheme.dangerText,
  },
  revertBtn: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: VybeTheme.surface,
  },
  revertBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: VybeTheme.dangerText,
  },
  input: {
    borderWidth: 1,
    borderColor: VybeTheme.inputBorder,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: VybeTheme.ink,
    backgroundColor: VybeTheme.background,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 6,
  },
  budgetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catBudgetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  catBudgetItem: {
    width: '47%',
  },
  catBudgetLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: VybeTheme.inkSecondary,
    marginBottom: 4,
  },
  catBudgetInput: {
    borderWidth: 1,
    borderColor: VybeTheme.inputBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: VybeTheme.ink,
    backgroundColor: VybeTheme.background,
  },
  budgetChip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    backgroundColor: VybeTheme.background,
  },
  budgetChipActive: {
    backgroundColor: VybeTheme.olivePrimary,
    borderColor: VybeTheme.olivePrimary,
  },
  budgetChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: VybeTheme.inkSecondary,
  },
  budgetChipTextActive: {
    color: '#FFFFFF',
  },
  saveBtn: {
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 22,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  sectionEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: VybeTheme.oliveAccent,
    marginBottom: 6,
  },
  learnedText: {
    fontSize: 13,
    lineHeight: 19,
    color: VybeTheme.inkSecondary,
    marginBottom: 12,
  },
  resetBtn: {
    alignSelf: 'flex-start',
    backgroundColor: VybeTheme.background,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  resetBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: VybeTheme.inkSecondary,
  },
  footerNote: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  footerTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: VybeTheme.oliveAccent,
    marginBottom: 4,
  },
  footerText: {
    fontSize: 12,
    lineHeight: 18,
    color: VybeTheme.muted,
  },
});

