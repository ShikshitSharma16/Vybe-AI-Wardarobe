import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { HeroLookSkeleton } from '@/components/vybe/SkeletonLoader';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { VybeBrandMark } from '@/components/vybe/VybeBrandMark';
import { VybeButton } from '@/components/vybe/VybeButton';
import {
  VybeColors,
  VybeFonts,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import {
  Garment,
  OutfitRecommendation,
  ShoppingIntelligenceOverview,
  UserProfile,
  WardrobeStats,
  WeatherContextSummary,
} from '@/types/vybe';
import { resolveGarmentCatalogueDisplay } from '@/utils/cataloguePresentation';
import {
  TODAY_SEASONS,
  TodaySeasonOption,
  hasExactSeasonMatch,
  resolveInitialTodaySeason,
  resolveSeasonQueryParam,
  selectTodaysPick,
} from '@/utils/todaysPick';

const getContextualGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const formatInr = (amount?: number | null) => {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return null;
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
};

export default function HomeScreen() {
  const [stats, setStats] = useState<WardrobeStats | null>(null);
  const [recentGarments, setRecentGarments] = useState<Garment[]>([]);
  const [selectedSeason, setSelectedSeason] =
    useState<TodaySeasonOption>('All-Season');
  const [recommendedOutfits, setRecommendedOutfits] = useState<
    OutfitRecommendation[]
  >([]);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [weather, setWeather] = useState<WeatherContextSummary | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [shoppingOverview, setShoppingOverview] =
    useState<ShoppingIntelligenceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedImageKeys, setFailedImageKeys] = useState<
    Record<string, boolean>
  >({});

  const markImageFailed = (key: string) => {
    setFailedImageKeys((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  const selectedSeasonRef = useRef<TodaySeasonOption>('All-Season');
  const hasHydratedProfileSeasonRef = useRef(false);
  const lastSavedProfileSeasonRef = useRef<TodaySeasonOption>('All-Season');
  const hasManualSeasonOverrideRef = useRef(false);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [statsRes, profileRes, garmentsRes] = await Promise.all([
        vybeApi.getWardrobeStats(),
        vybeApi.getProfile(),
        vybeApi.getGarments(),
      ]);

      const savedSeason = resolveInitialTodaySeason(
        profileRes.profile?.preferredSeason
      );
      const profileSeasonChanged =
        hasHydratedProfileSeasonRef.current &&
        savedSeason !== lastSavedProfileSeasonRef.current;

      let activeSeason = selectedSeasonRef.current;
      if (!hasHydratedProfileSeasonRef.current) {
        if (!hasManualSeasonOverrideRef.current) {
          activeSeason = savedSeason;
          selectedSeasonRef.current = savedSeason;
          setSelectedSeason(savedSeason);
        }
        hasHydratedProfileSeasonRef.current = true;
      } else if (profileSeasonChanged) {
        activeSeason = savedSeason;
        hasManualSeasonOverrideRef.current = false;
        selectedSeasonRef.current = savedSeason;
        setSelectedSeason(savedSeason);
      }

      lastSavedProfileSeasonRef.current = savedSeason;

      const recRes = await vybeApi.recommendOutfits(
        'auto',
        6,
        resolveSeasonQueryParam(activeSeason)
      );

      const picks = recRes.outfits || [];
      const initialPick = selectTodaysPick(picks, activeSeason);
      const initialIdx = initialPick
        ? Math.max(
            0,
            picks.findIndex((o) => o === initialPick)
          )
        : 0;

      setStats(statsRes.stats);
      setRecentGarments(garmentsRes.garments.slice(0, 6));
      setRecommendedOutfits(picks);
      setFeaturedIndex(initialIdx);
      setProfile(profileRes.profile);
      setFailedImageKeys({});

      // Non-blocking weather & shopping intelligence enrichment
      const savedCity = profileRes.profile?.defaultLocation?.trim();
      if (savedCity) {
        vybeApi
          .getCurrentWeather({ location: savedCity, targetDay: 'today' })
          .then((wRes) => {
            setWeather(wRes.weather || null);
            setWeatherError(wRes.weather ? null : wRes.message || null);
          })
          .catch(() => {
            setWeather(null);
            setWeatherError('Weather unavailable');
          });
      } else {
        setWeather(null);
        setWeatherError(null);
      }

      vybeApi
        .getShoppingIntelligenceOverview()
        .then((sRes) => setShoppingOverview(sRes))
        .catch(() => setShoppingOverview(null));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach VYBE backend. Pull down to retry.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const handleSeasonSelect = async (seasonValue: string) => {
    const season = resolveInitialTodaySeason(seasonValue);
    hasManualSeasonOverrideRef.current = true;
    selectedSeasonRef.current = season;
    setSelectedSeason(season);
    try {
      const recRes = await vybeApi.recommendOutfits(
        'auto',
        6,
        resolveSeasonQueryParam(season)
      );
      const picks = recRes.outfits || [];
      const best = selectTodaysPick(picks, season);
      setRecommendedOutfits(picks);
      setFeaturedIndex(
        best ? Math.max(0, picks.findIndex((o) => o === best)) : 0
      );
    } catch {
      // Keep existing pick if quick season refresh fails transiently
    }
  };

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard])
  );

  const featuredOutfit = recommendedOutfits[featuredIndex] || null;
  const featuredPrimary = featuredOutfit?.items?.[0] || null;
  const featuredCompanion = featuredOutfit?.items?.slice(1, 4) || [];
  const hasMultipleOutfits = recommendedOutfits.length > 1;

  const firstName = (profile?.name || '').trim().split(' ')[0] || '';
  const initials = (profile?.name || 'V').trim().charAt(0).toUpperCase();
  const cityShort = profile?.defaultLocation?.split(',')[0]?.trim() || null;

  const safeMatchScore = Number.isFinite(featuredOutfit?.score)
    ? Math.max(0, Math.min(100, Math.round(featuredOutfit?.score || 0)))
    : 0;

  const topCategories = useMemo(() => {
    if (!stats?.categoryBreakdown) return [];
    return Object.entries(stats.categoryBreakdown)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  }, [stats]);

  const wardrobeCoverUri =
    recentGarments[0]
      ? resolveGarmentCatalogueDisplay(recentGarments[0], false).displayUri
      : '';

  const handleCycleOutfit = () => {
    if (recommendedOutfits.length <= 1) return;
    setFeaturedIndex((prev) => (prev + 1) % recommendedOutfits.length);
  };

  const renderGarmentImage = (
    garment: Garment,
    keyPrefix: string,
    iconSize = 24
  ) => {
    const catalogue = resolveGarmentCatalogueDisplay(garment, false);
    const uri = catalogue.displayUri;
    const key = `${keyPrefix}-${garment._id}-${uri}`;
    if (!uri || failedImageKeys[key]) {
      return (
        <View style={styles.imageFallback}>
          <AppIcon name="hanger" size={iconSize} color={VybeColors.mutedStone} />
        </View>
      );
    }
    return catalogue.isModelWorn ? (
      <Image
        source={{ uri }}
        style={styles.fillImage}
        contentFit="cover"
        contentPosition={catalogue.framingSpec.contentPosition}
        transition={220}
        cachePolicy="memory-disk"
        onError={() => markImageFailed(key)}
      />
    ) : (
      <Image
        source={{ uri }}
        style={styles.fillImage}
        contentFit="contain"
        transition={220}
        cachePolicy="memory-disk"
        onError={() => markImageFailed(key)}
      />
    );
  };

  const remainingBudgetStr = formatInr(
    shoppingOverview?.budget?.remainingMonthlyBudgetInr
  );
  const currentSpendStr = formatInr(
    shoppingOverview?.budget?.currentMonthSpentInr
  );

  return (
    <ScreenContainer
      edges={['top']}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadDashboard(true)}
          tintColor={VybeColors.atelierOlive}
        />
      }
    >
      {/* 1. COMPACT EDITORIAL HEADER */}
      <View style={styles.headerBar}>
        <View style={styles.headerBrandBlock}>
          <VybeBrandMark tone="light" size="compact" showTagline={false} />
          <Text style={styles.greetingLine} numberOfLines={1}>
            {getContextualGreeting()}
            {firstName ? `, ${firstName}` : ''}
          </Text>
        </View>

        <View style={styles.headerRight}>
          {weather || cityShort ? (
            <Pressable
              style={({ pressed }) => [
                styles.weatherPill,
                pressed && styles.pressed,
              ]}
              onPress={() => router.push('/(tabs)/outfits')}
              accessibilityRole="button"
              accessibilityLabel="Open weather-aware outfit studio"
            >
              <AppIcon
                name="location"
                size={12}
                color={VybeColors.atelierOlive}
              />
              <Text style={styles.weatherPillText} numberOfLines={1}>
                {weather
                  ? `${Math.round(weather.temperatureC)}°C · ${cityShort || weather.location.label.split(',')[0]}`
                  : cityShort}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.profileBtn,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/profile')}
            accessibilityRole="button"
            accessibilityLabel="Open Profile and Preferences"
          >
            <Text style={styles.profileInitial}>{initials}</Text>
          </Pressable>
        </View>
      </View>

      <StatusBanner
        loading={false}
        error={error}
        onRetry={() => loadDashboard()}
      />

      {/* 2. TODAY'S OUTFIT — PRIMARY HERO */}
      <View style={styles.heroSection}>
        <View style={styles.heroTopRow}>
          <Text style={styles.sectionEyebrow}>TODAY&apos;S OUTFIT</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.seasonChipsRow}
          >
            {TODAY_SEASONS.map((season) => {
              const active = selectedSeason === season;
              return (
                <Pressable
                  key={season}
                  onPress={() => void handleSeasonSelect(season)}
                  style={[styles.seasonChip, active && styles.seasonChipActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.seasonChipText,
                      active && styles.seasonChipTextActive,
                    ]}
                  >
                    {season}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {loading && !featuredOutfit ? (
          <HeroLookSkeleton />
        ) : featuredOutfit && featuredPrimary ? (
          <View style={styles.heroCard}>
            <Pressable
              onPress={() => router.push('/(tabs)/outfits')}
              accessibilityRole="button"
              accessibilityLabel={`View ${featuredOutfit.title}`}
            >
              {/* Dominant Lead Outfit Photograph */}
              <View style={styles.heroStage}>
                {renderGarmentImage(featuredPrimary.garment, 'hero-lead', 32)}

                <View style={styles.heroTagLeft}>
                  <Text style={styles.heroTagLeftText}>
                    {featuredOutfit.occasion.toUpperCase()}
                  </Text>
                </View>

                <View style={styles.heroTagRight}>
                  <Text style={styles.heroTagRightText}>
                    {safeMatchScore}% MATCH
                  </Text>
                </View>
              </View>

              {/* Companion Pieces Strip */}
              {featuredCompanion.length > 0 ? (
                <View style={styles.companionStrip}>
                  {featuredCompanion.map((slotItem) => (
                    <View
                      key={slotItem.garment._id}
                      style={styles.companionThumb}
                    >
                      {renderGarmentImage(slotItem.garment, 'hero-comp', 18)}
                    </View>
                  ))}
                </View>
              ) : null}
            </Pressable>

            <View style={styles.heroBody}>
              <Text style={styles.heroTitle} numberOfLines={1}>
                {featuredOutfit.title}
              </Text>
              <Text style={styles.heroSubtitle} numberOfLines={2}>
                {(featuredOutfit.items || [])
                  .map((s) => s.garment.name)
                  .join(' · ')}
                {selectedSeason !== 'All-Season' &&
                !hasExactSeasonMatch(featuredOutfit, selectedSeason)
                  ? ` · Closest ${selectedSeason} match`
                  : ''}
              </Text>

              <View style={styles.heroActionsRow}>
                <VybeButton
                  label="View Complete Look"
                  variant="primary"
                  size="compact"
                  onPress={() => router.push('/(tabs)/outfits')}
                  style={styles.heroPrimaryBtn}
                  accessibilityLabel="View complete outfit in Outfits Studio"
                />
                {hasMultipleOutfits ? (
                  <VybeButton
                    label="Next Look"
                    variant="secondary"
                    size="compact"
                    onPress={handleCycleOutfit}
                    accessibilityLabel="Explore another recommended outfit"
                  />
                ) : null}
              </View>
            </View>
          </View>
        ) : (
          <EmptyStateCard
            title="No outfit pick yet"
            description="Add at least one top and one bottom, or generate a fresh look."
            actionLabel="Generate Look"
            onAction={() => router.push('/(tabs)/outfits')}
          />
        )}
      </View>

      {/* 3. VISUAL FASHION STUDIO SHORTCUTS */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionEyebrow}>FASHION STUDIO</Text>
        <View style={styles.studioGrid}>
          <Pressable
            style={({ pressed }) => [
              styles.studioTile,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/wardrobe')}
            accessibilityRole="button"
            accessibilityLabel="Open My Wardrobe"
          >
            <View style={styles.studioThumbBox}>
              {wardrobeCoverUri && !failedImageKeys[`studio-${wardrobeCoverUri}`] ? (
                <Image
                  source={{ uri: wardrobeCoverUri }}
                  style={styles.fillImage}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                  onError={() => markImageFailed(`studio-${wardrobeCoverUri}`)}
                />
              ) : (
                <AppIcon name="hanger" size={20} color={VybeColors.charcoal} />
              )}
            </View>
            <Text style={styles.studioTitle} numberOfLines={1}>
              My Wardrobe
            </Text>
            <Text style={styles.studioSub} numberOfLines={1}>
              {stats ? `${stats.totalItems} pieces` : 'Catalogue'}
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.studioTile,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/outfits')}
            accessibilityRole="button"
            accessibilityLabel="Open AI Stylist"
          >
            <View style={[styles.studioThumbBox, styles.studioOliveBox]}>
              <AppIcon
                name="sparkles"
                size={20}
                color={VybeColors.white}
                active
              />
            </View>
            <Text style={styles.studioTitle} numberOfLines={1}>
              AI Stylist
            </Text>
            <Text style={styles.studioSub} numberOfLines={1}>
              Voice &amp; chat
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.studioTile,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/outfits')}
            accessibilityRole="button"
            accessibilityLabel="Open Outfit Inspiration"
          >
            <View style={styles.studioThumbBox}>
              <AppIcon name="camera" size={20} color={VybeColors.charcoal} />
            </View>
            <Text style={styles.studioTitle} numberOfLines={1}>
              Inspiration
            </Text>
            <Text style={styles.studioSub} numberOfLines={1}>
              Try-On &amp; looks
            </Text>
          </Pressable>
        </View>
      </View>

      {/* 4. COMPACT WARDROBE INSIGHTS */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionEyebrow}>WARDROBE INSIGHTS</Text>
          <Pressable
            onPress={() => router.push('/(tabs)/add')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Add new garment"
          >
            <Text style={styles.inlineLink}>+ Add Piece</Text>
          </Pressable>
        </View>

        <View style={styles.insightStrip}>
          <View style={styles.insightCell}>
            <Text style={styles.insightValue}>{stats?.totalItems ?? 0}</Text>
            <Text style={styles.insightLabel}>Total Pieces</Text>
          </View>
          <View style={styles.insightDivider} />
          <View style={styles.insightCell}>
            <Text style={styles.insightValue}>{stats?.neverWornCount ?? 0}</Text>
            <Text style={styles.insightLabel}>Unworn</Text>
          </View>
          <View style={styles.insightDivider} />
          <View style={styles.insightCell}>
            <Text style={styles.insightValue} numberOfLines={1}>
              {topCategories[0] ? topCategories[0][0] : '—'}
            </Text>
            <Text style={styles.insightLabel}>Top Category</Text>
          </View>
        </View>

        {recentGarments.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.miniPiecesRow}
          >
            {recentGarments.map((item) => (
              <Pressable
                key={item._id}
                style={({ pressed }) => [
                  styles.miniPieceTile,
                  pressed && styles.pressed,
                ]}
                onPress={() =>
                  router.push({
                    pathname: '/garment/[id]',
                    params: { id: item._id },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`Inspect ${item.name}`}
              >
                <View style={styles.miniPieceThumb}>
                  {renderGarmentImage(item, 'mini', 16)}
                </View>
                <Text style={styles.miniPieceName} numberOfLines={1}>
                  {item.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>

      {/* 5. WEATHER & SHOPPING CONTEXT */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionEyebrow}>CLIMATE &amp; SHOPPING</Text>

        <View style={styles.contextCard}>
          <Pressable
            style={styles.contextRow}
            onPress={() => router.push('/(tabs)/outfits')}
            accessibilityRole="button"
            accessibilityLabel="Open weather styling context"
          >
            <AppIcon name="cloud" size={16} color={VybeColors.atelierOlive} />
            <View style={styles.flexOne}>
              <Text style={styles.contextTitle} numberOfLines={1}>
                {weather
                  ? `${Math.round(weather.temperatureC)}°C · ${weather.conditionLabel}`
                  : cityShort
                    ? `City: ${cityShort}`
                    : 'Set your city for weather styling'}
              </Text>
              <Text style={styles.contextSub} numberOfLines={1}>
                {weather
                  ? `Feels like ${Math.round(weather.feelsLikeC)}°C · ${weather.conditionLabel || 'Synced with Outfits'}`
                  : weatherError || 'Open Profile or Studio to update location'}
              </Text>
            </View>
            <AppIcon
              name="chevron_right"
              size={14}
              color={VybeColors.mutedStone}
            />
          </Pressable>

          {shoppingOverview ? (
            <>
              <View style={styles.contextDivider} />
              <Pressable
                style={styles.contextRow}
                onPress={() => router.push('/shopping-intelligence' as never)}
                accessibilityRole="button"
                accessibilityLabel="Open Shopping Intelligence"
              >
                <AppIcon name="bag" size={16} color={VybeColors.atelierOlive} />
                <View style={styles.flexOne}>
                  <Text style={styles.contextTitle} numberOfLines={1}>
                    {remainingBudgetStr
                      ? `Remaining Budget: ${remainingBudgetStr}`
                      : 'Shopping Budget & Verified Sales'}
                  </Text>
                  <Text style={styles.contextSub} numberOfLines={1}>
                    {currentSpendStr
                      ? `This month spend: ${currentSpendStr} · View deals & history`
                      : 'Track wardrobe spending & find verified deals'}
                  </Text>
                </View>
                <AppIcon
                  name="chevron_right"
                  size={14}
                  color={VybeColors.mutedStone}
                />
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  pressed: { opacity: 0.86, transform: [{ scale: VybeMotion.pressScale }] },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: VybeSpacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
    marginBottom: VybeSpacing.md,
  },
  headerBrandBlock: {
    flex: 1,
    gap: 2,
  },
  greetingLine: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  weatherPill: {
    height: 34,
    maxWidth: 140,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  weatherPillText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.ink,
  },
  profileBtn: {
    width: 34,
    height: 34,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.charcoal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInitial: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 16,
    color: VybeColors.white,
  },
  sectionEyebrow: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    letterSpacing: 1.4,
    color: VybeColors.mutedStone,
  },
  heroSection: {
    marginBottom: VybeSpacing.lg,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.xs + 2,
  },
  seasonChipsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  seasonChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  seasonChipActive: {
    backgroundColor: VybeColors.atelierOlive,
    borderColor: VybeColors.atelierOlive,
  },
  seasonChipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.charcoal,
  },
  seasonChipTextActive: {
    color: VybeColors.white,
  },
  heroCard: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    overflow: 'hidden',
  },
  heroStage: {
    width: '100%',
    aspectRatio: 4 / 3,
    backgroundColor: VybeColors.canvas,
    position: 'relative',
    padding: VybeSpacing.sm,
  },
  fillImage: {
    width: '100%',
    height: '100%',
  },
  imageFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTagLeft: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: VybeRadii.xs,
  },
  heroTagLeftText: {
    ...VybeTypeScale.telemetry,
    fontSize: 9,
    color: VybeColors.ink,
  },
  heroTagRight: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: VybeColors.atelierOlive,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: VybeRadii.xs,
  },
  heroTagRightText: {
    ...VybeTypeScale.telemetry,
    fontSize: 9,
    color: VybeColors.white,
  },
  companionStrip: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs + 2,
    backgroundColor: VybeColors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  companionThumb: {
    flex: 1,
    height: 68,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.canvas,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: 4,
    overflow: 'hidden',
  },
  heroBody: {
    padding: VybeSpacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
    gap: 4,
  },
  heroTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 21,
    lineHeight: 25,
    color: VybeColors.ink,
  },
  heroSubtitle: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12.5,
    lineHeight: 17,
    color: VybeColors.mutedStone,
  },
  heroActionsRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.xs + 2,
  },
  heroPrimaryBtn: {
    flex: 1,
  },
  sectionBlock: {
    marginBottom: VybeSpacing.lg,
    gap: VybeSpacing.xs + 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  inlineLink: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  studioGrid: {
    flexDirection: 'row',
    gap: VybeSpacing.xs + 2,
  },
  studioTile: {
    flex: 1,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: VybeSpacing.sm,
    gap: 6,
  },
  studioThumbBox: {
    width: '100%',
    height: 54,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 4,
  },
  studioOliveBox: {
    backgroundColor: VybeColors.atelierOlive,
  },
  studioTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.ink,
  },
  studioSub: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 11,
    color: VybeColors.mutedStone,
  },
  insightStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    paddingVertical: VybeSpacing.sm,
  },
  insightCell: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  insightDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    backgroundColor: VybeColors.hairline,
  },
  insightValue: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 18,
    color: VybeColors.ink,
  },
  insightLabel: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 10.5,
    color: VybeColors.mutedStone,
  },
  miniPiecesRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs + 2,
    paddingTop: 4,
  },
  miniPieceTile: {
    width: 82,
    gap: 4,
  },
  miniPieceThumb: {
    width: 82,
    height: 92,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: 4,
    overflow: 'hidden',
  },
  miniPieceName: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.charcoal,
  },
  contextCard: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    overflow: 'hidden',
  },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.sm + 2,
  },
  contextDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: VybeColors.hairline,
    marginHorizontal: VybeSpacing.md,
  },
  contextTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    color: VybeColors.ink,
  },
  contextSub: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 11.5,
    color: VybeColors.mutedStone,
  },
});
