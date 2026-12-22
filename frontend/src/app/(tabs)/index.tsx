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
  VybeAlpha,
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeLayout,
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
import { getMaterialRipple } from '@/utils/androidMaterial';
import {
  formatGarmentDisplayName,
  formatShortOutfitName,
  resolveGarmentCatalogueDisplay,
} from '@/utils/cataloguePresentation';
import {
  TODAY_SEASONS,
  TodaySeasonOption,
  hasExactSeasonMatch,
  resolveInitialTodaySeason,
  resolveSeasonQueryParam,
  selectTodaysPick,
} from '@/utils/todaysPick';

const STYLIST_DISCOVERY_IMAGE = require('../../../assets/tryon-models/model-woman-studio.jpg');
const TRYON_DISCOVERY_IMAGE = require('../../../assets/tryon-models/model-man-studio.jpg');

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
      setRecentGarments(garmentsRes.garments.slice(0, 8));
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
          : 'Couldn’t load your wardrobe. Pull down to try again.'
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
  const featuredCompanion = featuredOutfit?.items?.slice(1, 3) || [];
  const hasMultipleOutfits = recommendedOutfits.length > 1;

  const initials = (profile?.name || 'V').trim().charAt(0).toUpperCase();
  const cityShort = profile?.defaultLocation?.split(',')[0]?.trim() || null;

  const topCategories = useMemo(() => {
    if (!stats?.categoryBreakdown) return [];
    return Object.entries(stats.categoryBreakdown)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2);
  }, [stats]);

  const wardrobeCoverGarments = useMemo(
    () => recentGarments.slice(0, 2),
    [recentGarments]
  );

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

  const heroSubtitleText = useMemo(() => {
    if (!featuredOutfit) return '';
    const pieces = (featuredOutfit.items || [])
      .slice(0, 3)
      .map((s) => formatGarmentDisplayName(s.garment))
      .join(' · ');
    if (
      selectedSeason !== 'All-Season' &&
      !hasExactSeasonMatch(featuredOutfit, selectedSeason)
    ) {
      return `${pieces} · Closest ${selectedSeason}`;
    }
    return pieces;
  }, [featuredOutfit, selectedSeason]);

  const wardrobeSummaryLine = useMemo(() => {
    if (!stats) return null;
    const parts = [`${stats.totalItems} pieces`];
    if (stats.neverWornCount > 0) parts.push(`${stats.neverWornCount} unworn`);
    if (topCategories[0]) parts.push(topCategories[0][0]);
    return parts.join(' · ');
  }, [stats, topCategories]);

  return (
    <ScreenContainer
      edges={['top']}
      backgroundColor={VybeColors.canvas}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadDashboard(true)}
          tintColor={VybeColors.accent}
        />
      }
    >
      {/* A. COMPACT PORCELAIN HEADER */}
      <View style={styles.headerBar}>
        <VybeBrandMark tone="light" size="compact" showTagline={false} />

        <View style={styles.headerActions}>
          {weather || cityShort ? (
            <Pressable
              android_ripple={getMaterialRipple()}
              hitSlop={6}
              style={({ pressed }) => [
                styles.tempPill,
                pressed && styles.pressed,
              ]}
              onPress={() => router.push('/(tabs)/outfits')}
              accessibilityRole="button"
              accessibilityLabel="Open weather-aware outfits"
            >
              <AppIcon
                name="cloud"
                size={13}
                color={VybeColors.accent}
              />
              <Text style={styles.tempPillText} numberOfLines={1}>
                {weather
                  ? `${Math.round(weather.temperatureC)}°C`
                  : cityShort}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            android_ripple={getMaterialRipple()}
            hitSlop={6}
            style={({ pressed }) => [
              styles.iconCircle,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/wardrobe')}
            accessibilityRole="button"
            accessibilityLabel="Search wardrobe"
          >
            <AppIcon name="search" size={18} color={VybeColors.ink} />
          </Pressable>

          <Pressable
            android_ripple={getMaterialRipple('dark')}
            hitSlop={6}
            style={({ pressed }) => [
              styles.avatarCircle,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/profile')}
            accessibilityRole="button"
            accessibilityLabel="Open Profile and Preferences"
          >
            <Text style={styles.avatarInitial}>{initials}</Text>
          </Pressable>
        </View>
      </View>

      <StatusBanner
        loading={false}
        error={error}
        onRetry={() => loadDashboard()}
      />

      {/* B. PERSONALIZED OUTFIT FEED — DOMINANT PORTRAIT HERO */}
      <View style={styles.feedSection}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.seasonTabsRow}
        >
          {TODAY_SEASONS.map((season) => {
            const active = selectedSeason === season;
            return (
              <Pressable
                key={season}
                hitSlop={8}
                onPress={() => void handleSeasonSelect(season)}
                style={styles.seasonTab}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.seasonTabText,
                    active && styles.seasonTabTextActive,
                  ]}
                >
                  {season}
                </Text>
                <View
                  style={[
                    styles.seasonTabIndicator,
                    active && styles.seasonTabIndicatorActive,
                  ]}
                />
              </Pressable>
            );
          })}
        </ScrollView>

        {loading && !featuredOutfit ? (
          <HeroLookSkeleton />
        ) : featuredOutfit && featuredPrimary ? (
          <View style={styles.heroCard}>
            <Pressable
              onPress={() => router.push('/(tabs)/outfits')}
              accessibilityRole="button"
              accessibilityLabel={`View ${featuredOutfit.title}`}
            >
              <View style={styles.heroCollage}>
                {/* Dominant Lead Piece */}
                <View
                  style={[
                    styles.heroLeadPane,
                    featuredCompanion.length === 0 && styles.flexOne,
                  ]}
                >
                  {renderGarmentImage(featuredPrimary.garment, 'hero-lead', 36)}
                </View>

                {/* Stacked Editorial Companion Column */}
                {featuredCompanion.length > 0 ? (
                  <View style={styles.heroSideColumn}>
                    {featuredCompanion.map((slotItem, idx) => (
                      <View
                        key={slotItem.garment._id}
                        style={[
                          styles.heroSidePane,
                          idx > 0 && styles.heroSidePaneDivider,
                        ]}
                      >
                        {renderGarmentImage(
                          slotItem.garment,
                          'hero-comp',
                          22
                        )}
                      </View>
                    ))}
                  </View>
                ) : null}

                {/* Minimal Editorial Floating Tags */}
                <View style={styles.heroOverlayRow}>
                  <View style={styles.heroMinimalPill}>
                    <Text style={styles.heroMinimalPillText}>
                      {featuredOutfit.occasion.toUpperCase()}
                    </Text>
                  </View>
                  {hasMultipleOutfits ? (
                    <View style={styles.heroCounterPill}>
                      <Text style={styles.heroCounterText}>
                        {featuredIndex + 1} / {recommendedOutfits.length}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>

            <View style={styles.heroFooter}>
              <View style={styles.heroTitleBlock}>
                <Text style={styles.heroTitle} numberOfLines={1}>
                  {formatShortOutfitName(featuredOutfit, featuredIndex)}
                </Text>
                <Text style={styles.heroMeta} numberOfLines={1}>
                  {heroSubtitleText}
                </Text>
              </View>

              <View style={styles.heroControls}>
                <VybeButton
                  label="View Look"
                  variant="primary"
                  size="compact"
                  onPress={() => router.push('/(tabs)/outfits')}
                  style={styles.heroPrimaryBtn}
                  accessibilityLabel="View complete outfit"
                />
                {hasMultipleOutfits ? (
                  <Pressable
                    android_ripple={getMaterialRipple()}
                    hitSlop={4}
                    style={({ pressed }) => [
                      styles.nextLookBtn,
                      pressed && styles.pressed,
                    ]}
                    onPress={handleCycleOutfit}
                    accessibilityRole="button"
                    accessibilityLabel="Next recommended look"
                  >
                    <Text style={styles.nextLookText}>Next Look</Text>
                    <AppIcon
                      name="chevron_right"
                      size={14}
                      color={VybeColors.ink}
                    />
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        ) : (
          <EmptyStateCard
            title="No outfit pick yet"
            description="Add a top and a bottom, or generate a fresh look."
            actionLabel="Generate Look"
            onAction={() => router.push('/(tabs)/outfits')}
          />
        )}
      </View>

      {/* C. STYLE DISCOVERY — EDITORIAL PORTRAIT TILES */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionHeading}>Style Discovery</Text>

        <View style={styles.discoveryRow}>
          {/* My Wardrobe — Real Garment Collage */}
          <Pressable
            android_ripple={getMaterialRipple()}
            style={({ pressed }) => [
              styles.discoveryTile,
              styles.discoveryWardrobeBg,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/wardrobe')}
            accessibilityRole="button"
            accessibilityLabel="Open My Wardrobe"
          >
            <View style={styles.discoveryWardrobeStage}>
              {wardrobeCoverGarments.length > 0 ? (
                wardrobeCoverGarments.map((garment, idx) => (
                  <View
                    key={garment._id}
                    style={[
                      styles.discoveryGarmentSlot,
                      idx === 1 && styles.discoveryGarmentSecondary,
                    ]}
                  >
                    {renderGarmentImage(garment, 'disc-wardrobe', 20)}
                  </View>
                ))
              ) : (
                <AppIcon name="hanger" size={26} color={VybeColors.charcoal} />
              )}
            </View>
            <View style={styles.discoveryScrim}>
              <Text style={styles.discoveryTitle} numberOfLines={1}>
                My Wardrobe
              </Text>
              <Text style={styles.discoverySub} numberOfLines={1}>
                {stats ? `${stats.totalItems} pieces` : 'Catalogue'}
              </Text>
            </View>
          </Pressable>

          {/* AI Stylist — Studio Editorial Portrait */}
          <Pressable
            android_ripple={getMaterialRipple()}
            style={({ pressed }) => [
              styles.discoveryTile,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/outfits')}
            accessibilityRole="button"
            accessibilityLabel="Open AI Stylist"
          >
            <Image
              source={STYLIST_DISCOVERY_IMAGE}
              style={styles.discoveryPhoto}
              contentFit="cover"
              contentPosition="top"
              transition={220}
            />
            <View style={styles.discoveryScrim}>
              <View style={styles.discoveryLabelRow}>
                <AppIcon
                  name="chat"
                  size={12}
                  color={VybeColors.accent}
                  active
                />
                <Text style={styles.discoveryTitle} numberOfLines={1}>
                  AI Stylist
                </Text>
              </View>
              <Text style={styles.discoverySub} numberOfLines={1}>
                Chat &amp; voice
              </Text>
            </View>
          </Pressable>

          {/* Inspiration & Try-On — Studio Editorial Portrait */}
          <Pressable
            android_ripple={getMaterialRipple()}
            style={({ pressed }) => [
              styles.discoveryTile,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/tryon' as never)}
            accessibilityRole="button"
            accessibilityLabel="Open Virtual Try-On Studio"
          >
            <Image
              source={TRYON_DISCOVERY_IMAGE}
              style={styles.discoveryPhoto}
              contentFit="cover"
              contentPosition="top"
              transition={220}
            />
            <View style={styles.discoveryScrim}>
              <View style={styles.discoveryLabelRow}>
                <AppIcon
                  name="camera"
                  size={12}
                  color={VybeColors.accent}
                />
                <Text style={styles.discoveryTitle} numberOfLines={1}>
                  Inspiration
                </Text>
              </View>
              <Text style={styles.discoverySub} numberOfLines={1}>
                Try-On Studio
              </Text>
            </View>
          </Pressable>
        </View>
      </View>

      {/* D. FROM YOUR WARDROBE — CUTOUT GALLERY */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleGroup}>
            <Text style={styles.sectionHeading}>From Your Wardrobe</Text>
            {wardrobeSummaryLine ? (
              <Text style={styles.sectionMetaLine} numberOfLines={1}>
                {wardrobeSummaryLine}
              </Text>
            ) : null}
          </View>
          <Pressable
            android_ripple={getMaterialRipple()}
            hitSlop={8}
            style={({ pressed }) => [
              styles.addPiecePill,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/add')}
            accessibilityRole="button"
            accessibilityLabel="Add new garment"
          >
            <AppIcon name="plus" size={14} color={VybeColors.accent} />
            <Text style={styles.addPiecePillText}>Add</Text>
          </Pressable>
        </View>

        {recentGarments.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.galleryRow}
          >
            {recentGarments.map((item) => (
              <Pressable
                key={item._id}
                android_ripple={getMaterialRipple()}
                style={({ pressed }) => [
                  styles.galleryCard,
                  pressed && styles.pressed,
                ]}
                onPress={() =>
                  router.push({
                    pathname: '/garment/[id]',
                    params: { id: item._id },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`Inspect ${formatGarmentDisplayName(item)}`}
              >
                <View style={styles.galleryStage}>
                  {renderGarmentImage(item, 'gallery', 22)}
                </View>
                <Text style={styles.galleryName} numberOfLines={1}>
                  {formatGarmentDisplayName(item)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <EmptyStateCard
            title="Start your digital wardrobe"
            description="Upload a garment photo to build your style feed."
            actionLabel="Add Piece"
            onAction={() => router.push('/(tabs)/add')}
          />
        )}
      </View>

      {/* E. CLIMATE & SHOPPING — COMPACT PAIRED STRIP */}
      <View style={styles.sectionBlock}>
        <View style={styles.contextPairRow}>
          <Pressable
            android_ripple={getMaterialRipple()}
            style={({ pressed }) => [
              styles.contextTile,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/outfits')}
            accessibilityRole="button"
            accessibilityLabel="Open weather styling context"
          >
            <View style={styles.contextTileTop}>
              <View style={styles.contextIconBadge}>
                <AppIcon
                  name="cloud"
                  size={15}
                  color={VybeColors.accent}
                />
              </View>
              <AppIcon
                name="chevron_right"
                size={14}
                color={VybeColors.mutedStone}
              />
            </View>
            <Text style={styles.contextValue} numberOfLines={1}>
              {weather
                ? `${Math.round(weather.temperatureC)}°C`
                : cityShort || 'Set city'}
            </Text>
            <Text style={styles.contextCaption} numberOfLines={1}>
              {weather
                ? weather.conditionLabel || `Feels ${Math.round(weather.feelsLikeC)}°C`
                : weatherError || 'Weather styling'}
            </Text>
          </Pressable>

          <Pressable
            android_ripple={getMaterialRipple()}
            style={({ pressed }) => [
              styles.contextTile,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/shopping-intelligence' as never)}
            accessibilityRole="button"
            accessibilityLabel="Open Shopping Intelligence"
          >
            <View style={styles.contextTileTop}>
              <View style={styles.contextIconBadge}>
                <AppIcon name="bag" size={15} color={VybeColors.accent} />
              </View>
              <AppIcon
                name="chevron_right"
                size={14}
                color={VybeColors.mutedStone}
              />
            </View>
            <Text style={styles.contextValue} numberOfLines={1}>
              {remainingBudgetStr ? `${remainingBudgetStr} left` : 'Shopping'}
            </Text>
            <Text style={styles.contextCaption} numberOfLines={1}>
              {currentSpendStr
                ? `${currentSpendStr} spent · Deals`
                : 'Budget & deals'}
            </Text>
          </Pressable>
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  pressed: { opacity: 0.88, transform: [{ scale: VybeMotion.pressScale }] },

  // A. Compact Header
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    marginBottom: VybeSpacing.sm,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  tempPill: {
    height: 36,
    maxWidth: 112,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  tempPillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.ink,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 16,
    color: VybeColors.white,
  },

  // B. Personalized Outfit Feed Hero
  feedSection: {
    marginBottom: VybeSpacing.lg,
    gap: VybeSpacing.sm,
  },
  seasonTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.md,
    paddingVertical: 2,
  },
  seasonTab: {
    alignItems: 'center',
    gap: 5,
  },
  seasonTabText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 13,
    color: VybeColors.mutedStone,
  },
  seasonTabTextActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.ink,
  },
  seasonTabIndicator: {
    width: 18,
    height: 2,
    borderRadius: VybeRadii.pill,
    backgroundColor: 'transparent',
  },
  seasonTabIndicatorActive: {
    backgroundColor: VybeColors.obsidian,
  },
  heroCard: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    overflow: 'hidden',
    ...VybeElevation.subtleCard,
  },
  heroCollage: {
    width: '100%',
    aspectRatio: 4 / 5,
    maxHeight: 440,
    flexDirection: 'row',
    backgroundColor: VybeColors.linen,
    position: 'relative',
  },
  heroLeadPane: {
    width: '62%',
    height: '100%',
    padding: VybeSpacing.sm,
    backgroundColor: VybeColors.linen,
  },
  heroSideColumn: {
    width: '38%',
    height: '100%',
    borderLeftWidth: 2,
    borderLeftColor: VybeColors.white,
    backgroundColor: VybeColors.canvasWarm,
  },
  heroSidePane: {
    flex: 1,
    padding: VybeSpacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSidePaneDivider: {
    borderTopWidth: 2,
    borderTopColor: VybeColors.white,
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
  heroOverlayRow: {
    position: 'absolute',
    top: VybeSpacing.sm,
    left: VybeSpacing.sm,
    right: VybeSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    pointerEvents: 'none',
  },
  heroMinimalPill: {
    backgroundColor: VybeAlpha.ivoryOverlay92,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: VybeRadii.xs,
  },
  heroMinimalPillText: {
    ...VybeTypeScale.telemetry,
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeColors.ink,
  },
  heroCounterPill: {
    backgroundColor: VybeAlpha.obsidianOverlay48,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: VybeRadii.xs,
  },
  heroCounterText: {
    ...VybeTypeScale.telemetry,
    fontSize: 12,
    color: VybeColors.white,
  },
  heroFooter: {
    paddingHorizontal: VybeSpacing.md,
    paddingTop: VybeSpacing.md,
    paddingBottom: VybeSpacing.md,
    gap: VybeSpacing.sm,
    backgroundColor: VybeColors.white,
  },
  heroTitleBlock: {
    gap: 2,
  },
  heroTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 25,
    lineHeight: 29,
    letterSpacing: -0.3,
    color: VybeColors.ink,
  },
  heroMeta: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12.5,
    lineHeight: 17,
    color: VybeColors.mutedStone,
  },
  heroControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  heroPrimaryBtn: {
    flex: 1,
    borderRadius: VybeRadii.pill,
  },
  nextLookBtn: {
    minHeight: VybeLayout.touchTargetMin,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvasWarm,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  nextLookText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 17,
    color: VybeColors.ink,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },

  // Shared Sections
  sectionBlock: {
    marginBottom: VybeSpacing.lg,
    gap: VybeSpacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
  },
  sectionTitleGroup: {
    flex: 1,
    gap: 1,
  },
  sectionHeading: {
    ...VybeTypeScale.sectionHeading,
    color: VybeColors.ink,
  },
  sectionMetaLine: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  addPiecePill: {
    minHeight: 34,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.accentTint,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addPiecePillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.accent,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },

  // C. Style Discovery Portrait Tiles
  discoveryRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
  },
  discoveryTile: {
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.md,
    overflow: 'hidden',
    backgroundColor: VybeColors.obsidian,
    position: 'relative',
  },
  discoveryWardrobeBg: {
    backgroundColor: VybeColors.linen,
  },
  discoveryWardrobeStage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 42,
    left: 0,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discoveryGarmentSlot: {
    width: '82%',
    height: '82%',
  },
  discoveryGarmentSecondary: {
    position: 'absolute',
    width: '56%',
    height: '56%',
    right: 4,
    bottom: 4,
    opacity: 0.92,
  },
  discoveryPhoto: {
    width: '100%',
    height: '100%',
  },
  discoveryScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: VybeSpacing.xs,
    paddingVertical: VybeSpacing.xs,
    backgroundColor: VybeAlpha.ivoryOverlay92,
    gap: 1,
  },
  discoveryLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  discoveryTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.ink,
    flexShrink: 1,
  },
  discoverySub: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },

  // D. From Your Wardrobe Gallery
  galleryRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
    paddingVertical: 2,
  },
  galleryCard: {
    width: 118,
    gap: 6,
  },
  galleryStage: {
    width: 118,
    height: 146,
    borderRadius: VybeRadii.md,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: 8,
    overflow: 'hidden',
  },
  galleryName: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.charcoal,
    paddingHorizontal: 2,
  },

  // E. Climate & Shopping Paired Tiles
  contextPairRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
  },
  contextTile: {
    flex: 1,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: VybeSpacing.md,
    gap: 4,
  },
  contextTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  contextIconBadge: {
    width: 30,
    height: 30,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.accentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextValue: {
    fontFamily: VybeFonts.sansBold,
    fontSize: 16,
    color: VybeColors.ink,
  },
  contextCaption: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
});
