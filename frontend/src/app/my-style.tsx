import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { ConfirmationDialog } from '@/components/vybe/ConfirmationDialog';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import { VybeButton } from '@/components/vybe/VybeButton';
import { VybeTextInput } from '@/components/vybe/VybeTextInput';
import {
  BUDGET_OPTIONS,
  COMMON_COLORS,
  FRAGRANCE_NOTES,
  OCCASIONS,
  STYLES,
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import {
  BudgetPreference,
  PreferredSeason,
  UserProfile,
} from '@/types/vybe';
import { TODAY_SEASONS, resolveInitialTodaySeason } from '@/utils/todaysPick';

const toggleSelection = (list: string[], value: string) =>
  list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];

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

export default function MyStyleScreen() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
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
  const [preferredFragranceNotes, setPreferredFragranceNotes] = useState<string[]>([]);
  const [avoidFragranceNotes, setAvoidFragranceNotes] = useState<string[]>([]);
  const [ownedFragrances, setOwnedFragrances] = useState<string[]>([]);
  const [ownedFragranceDraft, setOwnedFragranceDraft] = useState('');
  const [categoryBudgetsOpen, setCategoryBudgetsOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const hydrateState = useCallback((p: UserProfile) => {
    setProfile(p);
    setStylePreferences(p.stylePreferences || []);
    setFavoriteColors(p.favoriteColors || []);
    setDislikedColors(p.dislikedColors || []);
    setPreferredOccasions(p.preferredOccasions || []);
    setPreferredSeason(resolveInitialTodaySeason(p.preferredSeason));
    setBudgetPreference(p.budgetPreference || '2000-5000');
    setOverallBudgetText(
      p.overallBudgetInr !== undefined && p.overallBudgetInr !== null
        ? String(p.overallBudgetInr)
        : ''
    );
    const catTexts: Record<string, string> = {};
    for (const slot of CATEGORY_BUDGET_SLOTS) {
      const val = p.categoryBudgetsInr?.[slot.key];
      catTexts[slot.key] =
        val !== undefined && val !== null ? String(val) : '';
    }
    setCategoryBudgetTexts(catTexts);
    setPersonalizationEnabled(p.personalizationEnabled ?? true);
    setPreferredFragranceNotes(p.fragrancePreferences?.preferredNotes || []);
    setAvoidFragranceNotes(p.fragrancePreferences?.avoidNotes || []);
    setOwnedFragrances(p.fragrancePreferences?.ownedFragrances || []);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.getProfile();
      hydrateState(res.profile);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load style preferences.'
      );
    } finally {
      setLoading(false);
    }
  }, [hydrateState]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const handleSave = async () => {
    const parsedOverall = parseOptionalInrInput(overallBudgetText);
    if (parsedOverall === 'invalid') {
      setSaveStatus({
        type: 'error',
        message: 'Overall shopping budget must be a whole number in INR.',
      });
      return;
    }

    const parsedCategories: Record<string, number> = {};
    for (const slot of CATEGORY_BUDGET_SLOTS) {
      const parsedVal = parseOptionalInrInput(
        categoryBudgetTexts[slot.key] || ''
      );
      if (parsedVal === 'invalid') {
        setSaveStatus({
          type: 'error',
          message: `${slot.label} budget cap must be a whole number in INR.`,
        });
        return;
      }
      if (parsedVal !== null) {
        parsedCategories[slot.key] = parsedVal;
      }
    }

    setSaving(true);
    setSaveStatus(null);
    try {
      const res = await vybeApi.updateProfile({
        stylePreferences,
        favoriteColors,
        dislikedColors,
        preferredOccasions,
        preferredSeason,
        budgetPreference,
        overallBudgetInr: parsedOverall,
        categoryBudgetsInr: parsedCategories,
        personalizationEnabled,
        fragrancePreferences: {
          preferredNotes: preferredFragranceNotes,
          avoidNotes: avoidFragranceNotes,
          ownedFragrances,
        },
      });
      hydrateState(res.profile);
      setSaveStatus({
        type: 'success',
        message: 'Your style, palette, and fragrance preferences are saved.',
      });
    } catch (err) {
      setSaveStatus({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to save style preferences.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetSignals = async () => {
    setResetBusy(true);
    try {
      const res = await vybeApi.resetLearning();
      hydrateState(res.profile);
      setResetConfirmOpen(false);
      setSaveStatus({
        type: 'success',
        message: 'Adaptive learning history has been reset.',
      });
    } catch (err) {
      setResetConfirmOpen(false);
      setSaveStatus({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to reset signals.',
      });
    } finally {
      setResetBusy(false);
    }
  };

  const acceptedColorsCount = Object.keys(
    profile?.learnedSignals?.acceptedColors || {}
  ).length;
  const acceptedOccasionsCount = Object.keys(
    profile?.learnedSignals?.acceptedOccasions || {}
  ).length;

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScreenContainer edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <AppIcon name="chevron.left" size={18} color={VybeColors.ink} />
          </Pressable>
          <View style={styles.flexOne}>
            <Text style={styles.eyebrow}>PERSONAL IDENTITY</Text>
            <Text style={styles.title}>My Style</Text>
          </View>
        </View>

        <StatusBanner
          loading={loading && !profile}
          loadingText="Loading style profile..."
          error={error}
          onRetry={() => void loadData()}
        />

        {/* 1. Style Preferences & Occasions */}
        <SectionCard variant="elevated" padding={VybeSpacing.md} style={styles.card}>
          <Text style={styles.sectionLabel}>STYLE &amp; OCCASIONS</Text>

          <Text style={styles.fieldLabel}>STYLE PREFERENCES</Text>
          <ChipSelector
            options={STYLES}
            selected={stylePreferences}
            onSelect={(val) => {
              setSaveStatus(null);
              setStylePreferences((prev) => toggleSelection(prev, val));
            }}
          />

          <Text style={styles.fieldLabel}>PREFERRED OCCASIONS</Text>
          <ChipSelector
            options={OCCASIONS}
            selected={preferredOccasions}
            scrollable
            onSelect={(val) => {
              setSaveStatus(null);
              setPreferredOccasions((prev) => toggleSelection(prev, val));
            }}
          />

          <Text style={styles.fieldLabel}>DEFAULT SEASON</Text>
          <ChipSelector
            options={TODAY_SEASONS}
            selected={preferredSeason}
            scrollable
            onSelect={(val) => {
              setSaveStatus(null);
              setPreferredSeason(resolveInitialTodaySeason(val));
            }}
          />
        </SectionCard>

        {/* 2. Palette Boundaries */}
        <SectionCard variant="elevated" padding={VybeSpacing.md} style={styles.card}>
          <Text style={styles.sectionLabel}>PALETTE BOUNDARIES</Text>

          <Text style={styles.fieldLabel}>FAVORITE COLORS</Text>
          <ChipSelector
            options={COMMON_COLORS}
            selected={favoriteColors}
            scrollable
            onSelect={(val) => {
              setSaveStatus(null);
              setFavoriteColors((prev) => toggleSelection(prev, val));
            }}
          />

          <Text style={styles.fieldLabel}>COLORS TO AVOID</Text>
          <ChipSelector
            options={COMMON_COLORS}
            selected={dislikedColors}
            scrollable
            onSelect={(val) => {
              setSaveStatus(null);
              setDislikedColors((prev) => toggleSelection(prev, val));
            }}
          />
        </SectionCard>

        {/* 3. Budget Preferences & Category Caps */}
        <SectionCard variant="elevated" padding={VybeSpacing.md} style={styles.card}>
          <Text style={styles.sectionLabel}>STYLE BUDGET TIER</Text>
          <View style={styles.ownedChipsRow}>
            {BUDGET_OPTIONS.map((opt) => {
              const active = budgetPreference === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    setSaveStatus(null);
                    setBudgetPreference(opt.value);
                  }}
                  style={[styles.ownedChip, active && styles.budgetTierActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.ownedChipText,
                      active && styles.budgetTierTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <VybeTextInput
            label="OVERALL SHOPPING CAP (INR)"
            value={overallBudgetText}
            onChangeText={(text) => {
              setSaveStatus(null);
              setOverallBudgetText(text.replace(/[^0-9]/g, ''));
            }}
            onClear={() => setOverallBudgetText('')}
            placeholder="e.g. 3000"
            keyboardType="numeric"
            containerStyle={styles.fieldGap}
          />

          <Pressable
            onPress={() => setCategoryBudgetsOpen((prev) => !prev)}
            style={styles.expandBtn}
            accessibilityRole="button"
          >
            <Text style={styles.expandBtnText}>
              {categoryBudgetsOpen ? 'Hide Category Caps' : 'Category Caps (Optional)'}
            </Text>
          </Pressable>

          {categoryBudgetsOpen ? (
            <View style={styles.catBudgetGrid}>
              {CATEGORY_BUDGET_SLOTS.map((slot) => (
                <VybeTextInput
                  key={slot.key}
                  label={slot.label.toUpperCase()}
                  value={categoryBudgetTexts[slot.key] || ''}
                  onChangeText={(text) => {
                    setSaveStatus(null);
                    setCategoryBudgetTexts((prev) => ({
                      ...prev,
                      [slot.key]: text.replace(/[^0-9]/g, ''),
                    }));
                  }}
                  onClear={() =>
                    setCategoryBudgetTexts((prev) => ({
                      ...prev,
                      [slot.key]: '',
                    }))
                  }
                  placeholder="Optional INR"
                  keyboardType="numeric"
                  containerStyle={styles.catBudgetInput}
                />
              ))}
            </View>
          ) : null}
        </SectionCard>

        {/* 4. Fragrance Preferences */}
        <SectionCard variant="elevated" padding={VybeSpacing.md} style={styles.card}>
          <Text style={styles.sectionLabel}>FRAGRANCE PREFERENCES</Text>

          <Text style={styles.fieldLabel}>PREFERRED NOTES</Text>
          <ChipSelector
            options={FRAGRANCE_NOTES}
            selected={preferredFragranceNotes}
            scrollable
            onSelect={(val) => {
              setSaveStatus(null);
              setPreferredFragranceNotes((prev) => toggleSelection(prev, val));
            }}
          />

          <Text style={styles.fieldLabel}>NOTES TO AVOID</Text>
          <ChipSelector
            options={FRAGRANCE_NOTES}
            selected={avoidFragranceNotes}
            scrollable
            onSelect={(val) => {
              setSaveStatus(null);
              setAvoidFragranceNotes((prev) => toggleSelection(prev, val));
            }}
          />

          <Text style={styles.fieldLabel}>OWNED FRAGRANCES</Text>
          <View style={styles.ownedRow}>
            <View style={styles.flexOne}>
              <VybeTextInput
                value={ownedFragranceDraft}
                onChangeText={setOwnedFragranceDraft}
                placeholder="e.g. Bleu de Chanel"
                onClear={() => setOwnedFragranceDraft('')}
                accessibilityLabel="Owned fragrance name"
              />
            </View>
            <VybeButton
              label="Add"
              variant="secondary"
              size="compact"
              onPress={() => {
                const trimmed = ownedFragranceDraft.trim();
                if (!trimmed) return;
                if (
                  !ownedFragrances.some(
                    (f) => f.toLowerCase() === trimmed.toLowerCase()
                  )
                ) {
                  setSaveStatus(null);
                  setOwnedFragrances((prev) => [...prev, trimmed]);
                }
                setOwnedFragranceDraft('');
              }}
            />
          </View>

          {ownedFragrances.length > 0 ? (
            <View style={styles.ownedChipsRow}>
              {ownedFragrances.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => {
                    setSaveStatus(null);
                    setOwnedFragrances((prev) => prev.filter((f) => f !== item));
                  }}
                  style={styles.ownedChip}
                >
                  <Text style={styles.ownedChipText}>{item} ×</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </SectionCard>

        {/* 5. Personalization & Adaptive Signals */}
        <SectionCard variant="elevated" padding={VybeSpacing.md} style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.flexOne}>
              <Text style={styles.switchTitle}>Personalized Styling</Text>
              <Text style={styles.helper}>
                Adapt outfit ranking ({acceptedColorsCount} color, {acceptedOccasionsCount} occasion signals)
              </Text>
            </View>
            <Switch
              value={personalizationEnabled}
              onValueChange={(value) => {
                setSaveStatus(null);
                setPersonalizationEnabled(value);
              }}
              trackColor={{
                false: VybeColors.warmTaupe,
                true: VybeColors.atelierOlive,
              }}
              thumbColor={VybeColors.white}
            />
          </View>

          <VybeButton
            label="Reset Learned Signals"
            variant="ghost"
            size="compact"
            onPress={() => setResetConfirmOpen(true)}
            style={styles.resetBtn}
          />
        </SectionCard>

        {saveStatus ? (
          <ToastBanner
            variant={saveStatus.type === 'success' ? 'success' : 'error'}
            title={saveStatus.type === 'success' ? 'Saved' : 'Attention'}
            message={saveStatus.message}
            onDismiss={() => setSaveStatus(null)}
            style={styles.card}
          />
        ) : null}

        <VybeButton
          label="Save Style Preferences"
          loadingLabel="Saving..."
          variant="primary"
          loading={saving}
          disabled={saving || (loading && !profile)}
          onPress={() => void handleSave()}
          style={styles.saveBtn}
        />

        <ConfirmationDialog
          visible={resetConfirmOpen}
          eyebrow="ADAPTIVE MEMORY"
          title="Reset learned signals?"
          message="Clears adaptive color and occasion signals while keeping your saved preferences."
          confirmLabel="Reset"
          cancelLabel="Keep"
          destructive
          busy={resetBusy}
          onConfirm={() => void handleResetSignals()}
          onCancel={() => setResetConfirmOpen(false)}
        />
      </ScreenContainer>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    paddingBottom: VybeSpacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
    marginBottom: VybeSpacing.md,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    letterSpacing: 1.4,
    color: VybeColors.mutedStone,
  },
  title: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 22,
    color: VybeColors.ink,
  },
  card: { marginBottom: VybeSpacing.md },
  sectionLabel: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    letterSpacing: 1.3,
    color: VybeColors.atelierOlive,
    marginBottom: VybeSpacing.xs,
  },
  fieldLabel: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    color: VybeColors.mutedStone,
    marginTop: VybeSpacing.sm,
    marginBottom: 4,
  },
  fieldGap: { marginTop: VybeSpacing.sm },
  expandBtn: { paddingTop: VybeSpacing.sm },
  expandBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  catBudgetGrid: { marginTop: VybeSpacing.xs, gap: VybeSpacing.xs },
  catBudgetInput: { marginTop: 2 },
  ownedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    marginTop: 4,
  },
  ownedChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: VybeSpacing.xs,
  },
  ownedChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.sageMist,
  },
  ownedChipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11.5,
    color: VybeColors.atelierOlive,
  },
  budgetTierActive: {
    backgroundColor: VybeColors.atelierOlive,
  },
  budgetTierTextActive: {
    color: VybeColors.white,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
  },
  switchTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    color: VybeColors.ink,
  },
  helper: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  resetBtn: { alignSelf: 'flex-start', marginTop: VybeSpacing.xs },
  saveBtn: { marginBottom: VybeSpacing.xl },
});
