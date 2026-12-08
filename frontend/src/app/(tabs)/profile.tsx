import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EditorialHeader } from '@/components/vybe/EditorialHeader';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import {
  BUDGET_OPTIONS,
  COMMON_COLORS,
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
  WardrobeStats,
} from '@/types/vybe';
import {
  TODAY_SEASONS,
  resolveInitialTodaySeason,
} from '@/utils/todaysPick';
import {
  publishProfileDefaultLocation,
  requestBrowserOrRuntimeLocation,
  resolveCityFromWeatherResult,
} from '@/utils/weatherLocation';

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

const getInitials = (displayName: string) => {
  const parts = displayName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'VY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

export default function ProfileScreen() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<WardrobeStats | null>(null);
  const [name, setName] = useState('');
  const [stylePreferences, setStylePreferences] = useState<string[]>([]);
  const [favoriteColors, setFavoriteColors] = useState<string[]>([]);
  const [dislikedColors, setDislikedColors] = useState<string[]>([]);
  const [preferredOccasions, setPreferredOccasions] = useState<string[]>([]);
  const [preferredSeason, setPreferredSeason] =
    useState<PreferredSeason>('All-Season');
  const [defaultLocation, setDefaultLocation] = useState('');
  const [budgetPreference, setBudgetPreference] =
    useState<BudgetPreference>('2000-5000');
  const [overallBudgetText, setOverallBudgetText] = useState('');
  const [categoryBudgetTexts, setCategoryBudgetTexts] = useState<
    Record<string, string>
  >({});
  const [personalizationEnabled, setPersonalizationEnabled] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [detectingLocation, setDetectingLocation] = useState(false);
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
    setDefaultLocation(p.defaultLocation || '');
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
      const [profileRes, statsRes] = await Promise.all([
        vybeApi.getProfile(),
        vybeApi.getWardrobeStats().catch(() => null),
      ]);
      hydrateState(profileRes.profile);
      if (statsRes?.stats) {
        setStats(statsRes.stats);
      }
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
        defaultLocation: defaultLocation.trim(),
        budgetPreference,
        overallBudgetInr: parsedOverall,
        categoryBudgetsInr: parsedCategoryBudgets,
        personalizationEnabled,
      });
      hydrateState(res.profile);
      publishProfileDefaultLocation(res.profile.defaultLocation || '');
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

  const handleDetectCurrentCity = async () => {
    setDetectingLocation(true);
    setSaveStatus(null);
    try {
      const geo = await requestBrowserOrRuntimeLocation();
      if (!geo.available || geo.lat === null || geo.lon === null) {
        setSaveStatus({
          type: 'error',
          message:
            geo.errorCode === 'permission_denied'
              ? 'Location permission denied. Enter your city manually above.'
              : 'GPS location is unavailable right now. Enter your city manually above.',
        });
        return;
      }

      const weatherRes = await vybeApi.getCurrentWeather({
        lat: geo.lat,
        lon: geo.lon,
      });
      const detectedCity = resolveCityFromWeatherResult(weatherRes.weather);
      if (!detectedCity) {
        setSaveStatus({
          type: 'error',
          message:
            'Detected your coordinates, but could not determine the city name. Enter it manually above.',
        });
        return;
      }

      const currentManual = defaultLocation.trim();
      const applyDetected = async () => {
        setDefaultLocation(detectedCity);
        setSaveStatus({
          type: 'success',
          message: `Detected "${detectedCity}". Tap Save Preferences to keep it.`,
        });
      };

      if (
        currentManual &&
        currentManual.toLowerCase() !== detectedCity.toLowerCase()
      ) {
        if (Platform.OS === 'web' && typeof globalThis.confirm === 'function') {
          if (
            globalThis.confirm(
              `Replace "${currentManual}" with detected city "${detectedCity}"?`
            )
          ) {
            await applyDetected();
          }
        } else {
          Alert.alert(
            'Replace Saved City?',
            `Replace "${currentManual}" with detected city "${detectedCity}"?`,
            [
              { text: 'Keep Current', style: 'cancel' },
              {
                text: 'Replace',
                onPress: () => {
                  void applyDetected();
                },
              },
            ]
          );
        }
        return;
      }

      await applyDetected();
    } catch {
      setSaveStatus({
        type: 'error',
        message: 'Could not detect current city. Enter your city manually.',
      });
    } finally {
      setDetectingLocation(false);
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
  const displayTitle = name.trim() || profile?.name || 'VYBE Stylist';

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScreenContainer edges={['top']} contentContainerStyle={styles.scrollContent}>
      <EditorialHeader
        eyebrow="PERSONALIZATION ENGINE"
        title="Style Dossier"
        subtitle="Calibrate your aesthetic register, color tolerances, INR shopping ceilings, and adaptive styling signals."
        showDivider={false}
      />

      <StatusBanner
        loading={loading && !profile}
        loadingText="Loading style dossier..."
        error={error}
        onRetry={loadProfile}
      />

      {/* Masthead Identity Card */}
      <SectionCard variant="obsidian" padding={VybeSpacing.lg} style={styles.mastheadCard}>
        <View style={styles.mastheadRow}>
          <View style={styles.avatarRing}>
            <Text style={styles.avatarInitials}>{getInitials(displayTitle)}</Text>
          </View>
          <View style={styles.mastheadMeta}>
            <Text style={styles.mastheadName} numberOfLines={1}>
              {displayTitle}
            </Text>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: personalizationEnabled
                      ? VybeColors.champagneSoft
                      : 'rgba(255, 255, 255, 0.36)',
                  },
                ]}
              />
              <Text style={styles.statusText}>
                {personalizationEnabled
                  ? 'PERSONALIZED AI ACTIVE'
                  : 'PERSONALIZED AI PAUSED'}
              </Text>
            </View>
          </View>
        </View>

        {stats ? (
          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statValue}>{stats.totalItems}</Text>
              <Text style={styles.statLabel}>PIECES</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statValue}>{stats.wearEventsCount}</Text>
              <Text style={styles.statLabel}>LOGGED LOOKS</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statValue}>{stats.savedOutfitsCount}</Text>
              <Text style={styles.statLabel}>SAVED LOOKS</Text>
            </View>
          </View>
        ) : null}
      </SectionCard>

      {/* Quick link to Outfit History / Wear Ledger */}
      <Pressable
        style={({ pressed }) => [
          styles.historyBanner,
          pressed && styles.historyBannerPressed,
        ]}
        onPress={() => router.push('/history')}
        accessibilityRole="button"
        accessibilityLabel="Open outfit history and rotation insights"
      >
        <View style={styles.historyIcon}>
          <AppIcon name="history" size={20} color={VybeColors.atelierOlive} />
        </View>
        <View style={styles.historyCopy}>
          <Text style={styles.historyEyebrow}>WEAR LEDGER</Text>
          <Text style={styles.historyTitle}>Outfit History &amp; Insights</Text>
          <Text style={styles.historySub}>
            Review worn ensembles, timestamps, and rotation analytics
          </Text>
        </View>
        <AppIcon name="chevron_right" size={18} color={VybeColors.slateInk} />
      </Pressable>

      {/* Section 01: Identity & Styling Engine */}
      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.sectionCard}>
        <Text style={styles.sectionIndex}>01 · IDENTITY &amp; ENGINE</Text>

        <Text style={styles.fieldLabel}>DISPLAY NAME</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={(text) => {
            setSaveStatus(null);
            setName(text);
          }}
          placeholder="Your name"
          placeholderTextColor={VybeColors.mutedStone}
          accessibilityLabel="Display name"
        />

        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchTitle}>Personalized Styling</Text>
            <Text style={styles.helper}>
              Adjust outfit ranking using your favorite colors, styles, and past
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
              false: VybeColors.inputBorder,
              true: VybeColors.atelierOlive,
            }}
            thumbColor={VybeColors.white}
            accessibilityLabel="Toggle personalized styling"
          />
        </View>
      </SectionCard>

      {/* Section 02: Style, Occasion & Season */}
      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.sectionCard}>
        <Text style={styles.sectionIndex}>02 · AESTHETIC &amp; SEASONALITY</Text>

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
          onSelect={(val) => {
            setSaveStatus(null);
            setPreferredOccasions((prev) => toggleSelection(prev, val));
          }}
        />

        <Text style={styles.fieldLabel}>PREFERRED DEFAULT SEASON</Text>
        <Text style={styles.sectionHelper}>
          Initializes Today&apos;s Pick on Home and Season Context in Outfits Studio.
        </Text>
        <ChipSelector
          options={TODAY_SEASONS}
          selected={preferredSeason}
          onSelect={(val) => {
            setSaveStatus(null);
            setPreferredSeason(resolveInitialTodaySeason(val));
          }}
        />

        <Text style={styles.fieldLabel}>DEFAULT WEATHER CITY (FALLBACK)</Text>
        <Text style={styles.sectionHelper}>
          Used by VYBE Weather-Aware Stylist when device GPS location is unavailable.
        </Text>
        <TextInput
          style={styles.input}
          value={defaultLocation}
          onChangeText={(text) => {
            setSaveStatus(null);
            setDefaultLocation(text);
          }}
          placeholder="e.g. Bengaluru, Mumbai, London"
          placeholderTextColor={VybeColors.mutedStone}
          accessibilityLabel="Default weather city"
        />
        <Pressable
          style={({ pressed }) => [
            styles.detectCityBtn,
            pressed && styles.resetBtnPressed,
          ]}
          onPress={() => void handleDetectCurrentCity()}
          disabled={detectingLocation}
          accessibilityRole="button"
          accessibilityLabel="Detect current city"
        >
          <Text style={styles.detectCityText}>
            {detectingLocation
              ? 'Detecting current city...'
              : 'Detect Current City'}
          </Text>
        </Pressable>
      </SectionCard>

      {/* Section 03: Palette Boundaries */}
      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.sectionCard}>
        <Text style={styles.sectionIndex}>03 · PALETTE BOUNDARIES</Text>

        <Text style={styles.fieldLabel}>FAVORITE COLORS</Text>
        <ChipSelector
          options={COMMON_COLORS}
          selected={favoriteColors}
          onSelect={(val) => {
            setSaveStatus(null);
            setFavoriteColors((prev) => toggleSelection(prev, val));
          }}
        />

        <Text style={styles.fieldLabel}>COLORS I PREFER TO AVOID</Text>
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
      </SectionCard>

      {/* Section 04: INR Shopping Budget Ceilings */}
      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.sectionCard}>
        <Text style={styles.sectionIndex}>04 · SHOPPING BUDGET CEILINGS</Text>

        <Text style={styles.fieldLabel}>SHOPPING BUDGET RANGE</Text>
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
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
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

        <Text style={styles.fieldLabel}>
          CUSTOM OVERALL MAX BUDGET (₹ INR, OPTIONAL)
        </Text>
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
          placeholderTextColor={VybeColors.mutedStone}
          keyboardType="numeric"
          accessibilityLabel="Custom overall max budget in INR"
        />

        <Text style={styles.fieldLabel}>
          PER-CATEGORY MAX BUDGETS (₹ INR, OPTIONAL)
        </Text>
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
                placeholderTextColor={VybeColors.mutedStone}
                keyboardType="numeric"
                accessibilityLabel={`${slot.label} max budget in INR`}
              />
            </View>
          ))}
        </View>
      </SectionCard>

      {/* Inline Save Status + Save Action */}
      {saveStatus ? (
        <View style={styles.statusBannerWrap}>
          <ToastBanner
            variant={saveStatus.type === 'success' ? 'success' : 'error'}
            title={
              saveStatus.type === 'success' ? 'Dossier Updated' : 'Could Not Save'
            }
            message={saveStatus.message}
            onDismiss={() => setSaveStatus(null)}
          />
          {saveStatus.type === 'error' && profile ? (
            <Pressable
              style={styles.revertBtn}
              onPress={() => {
                hydrateState(profile);
                setSaveStatus(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Restore last saved preferences"
            >
              <Text style={styles.revertBtnText}>Restore Last Saved</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Pressable
        style={({ pressed }) => [
          styles.saveBtn,
          (saving || (loading && !profile)) && styles.saveBtnDisabled,
          pressed && !saving && styles.saveBtnPressed,
        ]}
        onPress={handleSave}
        disabled={saving || (loading && !profile)}
        accessibilityRole="button"
        accessibilityLabel="Save preferences"
      >
        {saving ? (
          <View style={styles.savingRow}>
            <ActivityIndicator color={VybeColors.white} size="small" />
            <Text style={styles.saveBtnText}>Saving Preferences...</Text>
          </View>
        ) : (
          <Text style={styles.saveBtnText}>Save Preferences</Text>
        )}
      </Pressable>

      {/* Section 05: Adaptive Learning Telemetry */}
      <SectionCard variant="linen" padding={VybeSpacing.lg} style={styles.learnedCard}>
        <Text style={styles.sectionIndex}>05 · ADAPTIVE LEARNING SIGNALS</Text>
        <View style={styles.learnedGrid}>
          <View style={styles.learnedMetricBox}>
            <Text style={styles.learnedNumber}>{acceptedColorsCount}</Text>
            <Text style={styles.learnedCaption}>LIKED COLOR SIGNALS</Text>
          </View>
          <View style={styles.learnedDivider} />
          <View style={styles.learnedMetricBox}>
            <Text style={styles.learnedNumber}>{rejectedColorsCount}</Text>
            <Text style={styles.learnedCaption}>DISLIKED COLOR SIGNALS</Text>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.resetBtn,
            pressed && styles.resetBtnPressed,
          ]}
          onPress={handleResetLearning}
          accessibilityRole="button"
          accessibilityLabel="Reset learned signals"
        >
          <Text style={styles.resetBtnText}>Reset Learned Signals</Text>
        </Pressable>
      </SectionCard>

      <View style={styles.footerNote}>
        <Text style={styles.footerTitle}>DEMO PROFILE MODE</Text>
        <Text style={styles.footerText}>
          Running with user ID ({profile?.userId || 'default-vybe-user'}). Database
          models and API headers remain prepared for multi-user authentication.
        </Text>
      </View>
    </ScreenContainer>
  </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: VybeSpacing.xxl,
  },
  mastheadCard: {
    marginBottom: VybeSpacing.md,
  },
  mastheadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.md,
  },
  avatarRing: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    borderColor: VybeColors.champagneSoft,
    backgroundColor: 'rgba(154, 123, 79, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontFamily: VybeFonts.serifSemiBold,
    fontSize: 21,
    color: VybeColors.white,
    letterSpacing: 1,
  },
  mastheadMeta: {
    flex: 1,
  },
  mastheadName: {
    fontFamily: VybeFonts.serifSemiBold,
    fontSize: 24,
    lineHeight: 28,
    color: VybeColors.white,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    letterSpacing: 1.2,
    color: 'rgba(255, 255, 255, 0.72)',
  },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: VybeSpacing.md,
    paddingTop: VybeSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
  },
  statCell: {
    flex: 1,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    marginHorizontal: VybeSpacing.xs,
  },
  statValue: {
    fontFamily: VybeFonts.serifSemiBold,
    fontSize: 22,
    lineHeight: 26,
    color: VybeColors.white,
  },
  statLabel: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 9,
    letterSpacing: 1.1,
    color: 'rgba(255, 255, 255, 0.62)',
    marginTop: 2,
  },
  historyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    backgroundColor: VybeColors.sageMist,
    borderRadius: VybeRadii.lg,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
    padding: VybeSpacing.md,
    marginBottom: VybeSpacing.lg,
  },
  historyBannerPressed: {
    opacity: 0.86,
  },
  historyIcon: {
    width: 42,
    height: 42,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyCopy: {
    flex: 1,
  },
  historyEyebrow: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    letterSpacing: 1.3,
    color: VybeColors.atelierOlive,
  },
  historyTitle: {
    fontFamily: VybeFonts.serifSemiBold,
    fontSize: 19,
    lineHeight: 23,
    color: VybeColors.ink,
    marginTop: 1,
  },
  historySub: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
    marginTop: 2,
  },
  sectionCard: {
    marginBottom: VybeSpacing.lg,
  },
  sectionIndex: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.5,
    color: VybeColors.atelierOlive,
  },
  fieldLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.2,
    color: VybeColors.slateInk,
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  sectionHelper: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.slateInk,
    marginTop: -2,
    marginBottom: VybeSpacing.xs,
  },
  input: {
    minHeight: 46,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.sm + 2,
    paddingVertical: VybeSpacing.xs + 3,
    ...VybeTypeScale.body,
    color: VybeColors.ink,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: VybeSpacing.md,
    paddingTop: VybeSpacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  switchCopy: {
    flex: 1,
    paddingRight: VybeSpacing.sm,
  },
  switchTitle: {
    ...VybeTypeScale.cardTitle,
    color: VybeColors.ink,
  },
  helper: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.slateInk,
    marginTop: 3,
  },
  selectionSummary: {
    ...VybeTypeScale.caption,
    color: VybeColors.atelierOlive,
    marginTop: VybeSpacing.xs,
  },
  budgetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
  },
  budgetChip: {
    minHeight: 40,
    justifyContent: 'center',
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.xxs + 3,
  },
  budgetChipActive: {
    backgroundColor: VybeColors.obsidian,
    borderColor: VybeColors.obsidian,
  },
  budgetChipText: {
    ...VybeTypeScale.bodyMedium,
    color: VybeColors.ink,
  },
  budgetChipTextActive: {
    color: VybeColors.white,
  },
  catBudgetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: VybeSpacing.xs,
  },
  catBudgetItem: {
    width: '48%',
  },
  catBudgetLabel: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
    marginBottom: 4,
  },
  catBudgetInput: {
    minHeight: 42,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xxs + 3,
    ...VybeTypeScale.bodySmall,
    color: VybeColors.ink,
  },
  statusBannerWrap: {
    marginBottom: VybeSpacing.md,
    gap: VybeSpacing.xs,
  },
  revertBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xxs + 3,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.error,
  },
  revertBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11,
    lineHeight: 15,
    color: VybeColors.error,
  },
  saveBtn: {
    minHeight: 54,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: VybeSpacing.xl,
    marginBottom: VybeSpacing.lg,
  },
  saveBtnDisabled: {
    opacity: 0.65,
  },
  saveBtnPressed: {
    opacity: 0.9,
  },
  savingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  saveBtnText: {
    ...VybeTypeScale.button,
    letterSpacing: 0.4,
    color: VybeColors.white,
  },
  learnedCard: {
    marginBottom: VybeSpacing.md,
  },
  learnedGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.md,
    paddingBottom: VybeSpacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.inputBorder,
  },
  learnedMetricBox: {
    flex: 1,
  },
  learnedDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: VybeColors.inputBorder,
    marginHorizontal: VybeSpacing.md,
  },
  learnedNumber: {
    fontFamily: VybeFonts.serifSemiBold,
    fontSize: 26,
    lineHeight: 30,
    color: VybeColors.ink,
  },
  learnedCaption: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 9.5,
    letterSpacing: 1.1,
    color: VybeColors.slateInk,
    marginTop: 2,
  },
  resetBtn: {
    minHeight: 44,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtnPressed: {
    opacity: 0.85,
  },
  resetBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: VybeColors.error,
  },
  detectCityBtn: {
    alignSelf: 'flex-start',
    marginTop: VybeSpacing.xs,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: 8,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.sageMist,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
  },
  detectCityText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  footerNote: {
    paddingHorizontal: VybeSpacing.xxs,
    paddingTop: VybeSpacing.xxs,
  },
  footerTitle: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.4,
    color: VybeColors.mutedStone,
    marginBottom: 4,
  },
  footerText: {
    ...VybeTypeScale.caption,
    lineHeight: 18,
    color: VybeColors.mutedStone,
  },
});
