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
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import {
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import {
  Garment,
  OutfitRecommendation,
  UserProfile,
  WardrobeStats,
  WearHistoryEntry,
} from '@/types/vybe';
import {
  TODAY_SEASONS,
  TodaySeasonOption,
  hasExactSeasonMatch,
  resolveInitialTodaySeason,
  resolveSeasonQueryParam,
  selectTodaysPick,
} from '@/utils/todaysPick';

export default function HomeScreen() {
  const [stats, setStats] = useState<WardrobeStats | null>(null);
  const [recentHistory, setRecentHistory] = useState<WearHistoryEntry[]>([]);
  const [recentGarments, setRecentGarments] = useState<Garment[]>([]);
  const [selectedSeason, setSelectedSeason] =
    useState<TodaySeasonOption>('All-Season');
  const [featuredOutfit, setFeaturedOutfit] =
    useState<OutfitRecommendation | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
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
      const [statsRes, historyRes, profileRes, garmentsRes] = await Promise.all([
        vybeApi.getWardrobeStats(),
        vybeApi.getWearHistory(),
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

      setStats(statsRes.stats);
      setRecentHistory(historyRes.history.slice(0, 3));
      setRecentGarments(garmentsRes.garments.slice(0, 6));
      setFeaturedOutfit(selectTodaysPick(recRes.outfits, activeSeason));
      setProfile(profileRes.profile);
      setFailedImageKeys({});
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
      setFeaturedOutfit(selectTodaysPick(recRes.outfits, season));
    } catch {
      // Keep existing pick if quick season refresh fails transiently
    }
  };

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard])
  );

  const initials = (profile?.name || 'V').trim().charAt(0).toUpperCase();

  const topCategories = useMemo(() => {
    if (!stats?.categoryBreakdown) return [];
    return Object.entries(stats.categoryBreakdown)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
  }, [stats]);

  const featuredPrimary = featuredOutfit?.items?.[0] || null;
  const featuredSecondary = featuredOutfit?.items?.slice(1, 3) || [];
  const featuredExtraCount = Math.max(
    0,
    (featuredOutfit?.items?.length || 0) - 3
  );
  const safeMatchScore = Number.isFinite(featuredOutfit?.score)
    ? Math.max(0, Math.min(100, Math.round(featuredOutfit?.score || 0)))
    : 0;

  return (
    <ScreenContainer
      edges={['top']}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadDashboard(true)}
          tintColor={VybeColors.champagneBronze}
        />
      }
    >
      {/* Masthead */}
      <View style={styles.masthead}>
        <View>
          <Text style={styles.wordmark}>VYBE</Text>
          <Text style={styles.mastheadTag}>WARDROBE INTELLIGENCE</Text>
        </View>

        <View style={styles.mastheadActions}>
          <Pressable
            style={({ pressed }) => [
              styles.aiShortcutPill,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/outfits')}
            accessibilityRole="button"
            accessibilityLabel="Open AI Styling Studio"
          >
            <AppIcon
              name="sparkles"
              size={14}
              color={VybeColors.champagneBronze}
              active
            />
            <Text style={styles.aiShortcutText}>AI STUDIO</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.profileCircle,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/profile')}
            accessibilityRole="button"
            accessibilityLabel="Open Profile and Preferences"
          >
            <Text style={styles.profileText}>{initials}</Text>
          </Pressable>
        </View>
      </View>

      {/* Editorial Lead */}
      <View style={styles.heroHeader}>
        <Text style={styles.heroEyebrow}>PERSONAL LOOKBOOK</Text>
        <Text style={styles.heroHeadline}>
          Curated daily silhouettes,{' '}
          <Text style={styles.heroHeadlineItalic}>styled from your archive.</Text>
        </Text>

        <View style={styles.quickActionRail}>
          <Pressable
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/add')}
            accessibilityRole="button"
            accessibilityLabel="Add Clothing"
          >
            <AppIcon name="add" size={18} color={VybeColors.canvas} />
            <Text style={styles.primaryBtnText}>Add Piece</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.secondaryBtn,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(tabs)/outfits')}
            accessibilityRole="button"
            accessibilityLabel="Generate Outfits"
          >
            <AppIcon name="sparkles" size={16} color={VybeColors.obsidian} />
            <Text style={styles.secondaryBtnText}>Generate Look</Text>
          </Pressable>
        </View>
      </View>

      <StatusBanner
        loading={loading && !stats}
        loadingText="Composing your daily lookbook..."
        error={error}
        onRetry={() => loadDashboard()}
      />

      {/* Featured Lookbook Spread (Today's Pick) */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionTitleRow}>
          <View>
            <Text style={styles.sectionEyebrow}>TODAY&apos;S EDIT</Text>
            <Text style={styles.sectionSerifTitle}>Featured Look</Text>
          </View>
          <Pressable
            style={styles.textLinkBtn}
            onPress={() => router.push('/(tabs)/outfits')}
            accessibilityRole="button"
            accessibilityLabel="Open Outfits Studio"
          >
            <Text style={styles.textLink}>OPEN STUDIO</Text>
            <AppIcon
              name="chevron_right"
              size={14}
              color={VybeColors.champagneBronze}
            />
          </Pressable>
        </View>

        <View style={styles.seasonRail}>
          <ChipSelector
            options={TODAY_SEASONS}
            selected={selectedSeason}
            onSelect={(val) => void handleSeasonSelect(val)}
            scrollable
            variant="underline"
          />
        </View>

        {featuredOutfit && featuredPrimary ? (
          <Pressable
            style={({ pressed }) => [pressed && styles.pressed]}
            onPress={() => router.push('/(tabs)/outfits')}
            accessibilityRole="button"
            accessibilityLabel={`Inspect ${featuredOutfit.title} in Studio`}
          >
            {/* Asymmetric Fashion Spread Collage */}
            <View style={styles.collageRow}>
              <View
                style={[
                  styles.heroPieceFrame,
                  featuredSecondary.length === 0 && styles.heroPieceFull,
                ]}
              >
                {(() => {
                  const heroUri =
                    typeof featuredPrimary.garment.imageUrl === 'string'
                      ? featuredPrimary.garment.imageUrl.trim()
                      : '';
                  const heroKey = `hero-${featuredPrimary.garment._id}-${heroUri}`;
                  if (!heroUri || failedImageKeys[heroKey]) {
                    return (
                      <View style={styles.imageFallbackCenter}>
                        <AppIcon
                          name="hanger"
                          size={28}
                          color={VybeColors.champagneBronze}
                        />
                      </View>
                    );
                  }
                  return (
                    <Image
                      source={{ uri: heroUri }}
                      style={styles.fillImage}
                      contentFit="cover"
                      transition={250}
                      cachePolicy="memory-disk"
                      onError={() => markImageFailed(heroKey)}
                    />
                  );
                })()}
                <View style={styles.matchPill}>
                  <View style={styles.matchDot} />
                  <Text style={styles.matchPillText}>
                    MATCH {safeMatchScore}/100
                  </Text>
                </View>
                <View style={styles.anchorCaptionOverlay}>
                  <Text style={styles.anchorSlotText} numberOfLines={1}>
                    {featuredPrimary.garment.category}
                  </Text>
                  <Text style={styles.anchorNameText} numberOfLines={1}>
                    {featuredPrimary.garment.name}
                  </Text>
                </View>
              </View>

              {featuredSecondary.length > 0 ? (
                <View style={styles.sidePiecesCol}>
                  {featuredSecondary.map((slotItem, idx) => {
                    const showMore = idx === 1 && featuredExtraCount > 0;
                    const sideUri =
                      typeof slotItem.garment.imageUrl === 'string'
                        ? slotItem.garment.imageUrl.trim()
                        : '';
                    const sideKey = `side-${slotItem.garment._id}-${sideUri}`;
                    return (
                      <View key={slotItem.garment._id} style={styles.sidePieceFrame}>
                        {!sideUri || failedImageKeys[sideKey] ? (
                          <View style={styles.imageFallbackCenter}>
                            <AppIcon
                              name="hanger"
                              size={20}
                              color={VybeColors.champagneBronze}
                            />
                          </View>
                        ) : (
                          <Image
                            source={{ uri: sideUri }}
                            style={styles.fillImage}
                            contentFit="cover"
                            transition={250}
                            cachePolicy="memory-disk"
                            onError={() => markImageFailed(sideKey)}
                          />
                        )}
                        <View style={styles.sidePieceFooter}>
                          <Text style={styles.sidePieceText} numberOfLines={1}>
                            {slotItem.garment.name}
                          </Text>
                        </View>
                        {showMore ? (
                          <View style={styles.extraCountPill}>
                            <Text style={styles.extraCountText}>
                              +{featuredExtraCount}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>

            {/* Open Editorial Caption Below Imagery */}
            <View style={styles.lookCaption}>
              <Text style={styles.lookMetaEyebrow}>
                {featuredOutfit.title?.includes('Closest Available')
                  ? `CLOSEST AVAILABLE · ${featuredOutfit.occasion.toUpperCase()}`
                  : `${featuredOutfit.occasion.toUpperCase()} CURATION · ${selectedSeason.toUpperCase()}`}
              </Text>
              <Text style={styles.lookTitle}>{featuredOutfit.title}</Text>
              {selectedSeason !== 'All-Season' &&
              !hasExactSeasonMatch(featuredOutfit, selectedSeason) ? (
                <Text style={styles.seasonFallbackNote}>
                  No {selectedSeason}-tagged items found yet; showing closest{' '}
                  {selectedSeason} match from your wardrobe.
                </Text>
              ) : null}
              <Text style={styles.lookRationale} numberOfLines={3}>
                {featuredOutfit.explanation}
              </Text>
            </View>
          </Pressable>
        ) : (
          <EmptyStateCard
            title="Begin your lookbook"
            description="Add at least one top and one bottom so VYBE can compose curated outfits from what you own."
            actionLabel="Add Clothing"
            onAction={() => router.push('/(tabs)/add')}
          />
        )}
      </View>

      {/* Subtle Obsidian AI Stylist Entry Banner */}
      <Pressable
        style={({ pressed }) => [pressed && styles.pressed]}
        onPress={() => router.push('/(tabs)/outfits')}
        accessibilityRole="button"
        accessibilityLabel="Open AI Stylist and Style Check"
      >
        <SectionCard variant="obsidian" style={styles.aiEntryStrip}>
          <View style={styles.aiEntryRow}>
            <View style={styles.aiEntryIconBox}>
              <AppIcon
                name="sparkles"
                size={18}
                color={VybeColors.champagneBronze}
                active
              />
            </View>
            <View style={styles.aiEntryBody}>
              <Text style={styles.aiEntryEyebrow}>VYBE INTELLIGENCE</Text>
              <Text style={styles.aiEntryTitle}>
                Consult AI Stylist or Run Visual Style Check
              </Text>
            </View>
            <AppIcon
              name="chevron_right"
              size={18}
              color={VybeColors.sageMist}
            />
          </View>
        </SectionCard>
      </Pressable>

      {/* Wardrobe Telemetry Ledger (No 4-box grid) */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionTitleRow}>
          <View>
            <Text style={styles.sectionEyebrow}>CLOSET INDEX</Text>
            <Text style={styles.sectionSerifTitle}>Wardrobe Summary</Text>
          </View>
          <Pressable
            style={styles.textLinkBtn}
            onPress={() => router.push('/(tabs)/wardrobe')}
            accessibilityRole="button"
            accessibilityLabel="View full wardrobe"
          >
            <Text style={styles.textLink}>VIEW ALL</Text>
            <AppIcon
              name="chevron_right"
              size={14}
              color={VybeColors.champagneBronze}
            />
          </Pressable>
        </View>

        <View style={styles.ledgerRow}>
          <View style={styles.ledgerCell}>
            <Text style={styles.ledgerValue}>{stats?.totalItems ?? 0}</Text>
            <Text style={styles.ledgerLabel}>PIECES</Text>
          </View>
          <View style={styles.ledgerDivider} />
          <View style={styles.ledgerCell}>
            <Text style={styles.ledgerValue}>{stats?.totalWears ?? 0}</Text>
            <Text style={styles.ledgerLabel}>WEARS</Text>
          </View>
          <View style={styles.ledgerDivider} />
          <View style={styles.ledgerCell}>
            <Text style={styles.ledgerValue}>{stats?.neverWornCount ?? 0}</Text>
            <Text style={styles.ledgerLabel}>UNWORN</Text>
          </View>
          <View style={styles.ledgerDivider} />
          <View style={styles.ledgerCell}>
            <Text style={styles.ledgerValue}>{stats?.savedOutfitsCount ?? 0}</Text>
            <Text style={styles.ledgerLabel}>SAVED</Text>
          </View>
        </View>

        {topCategories.length > 0 ? (
          <View style={styles.categoryMixRow}>
            {topCategories.map(([cat, count]) => (
              <View key={cat} style={styles.categoryCountPill}>
                <Text style={styles.categoryCountText}>
                  {cat} · {count}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {stats && stats.totalItems > 0 ? (
          <View style={styles.rotationBlock}>
            <Text style={styles.rotationLine}>
              <Text style={styles.rotationKey}>MOST WORN </Text>
              {stats.mostWorn[0]
                ? `${stats.mostWorn[0].name} (${stats.mostWorn[0].wearCount}×)`
                : 'No wears logged yet'}
            </Text>
            <Text style={styles.rotationLine}>
              <Text style={styles.rotationKey}>READY TO ROTATE </Text>
              {stats.leastWorn[0]
                ? `${stats.leastWorn[0].name} (${stats.leastWorn[0].wearCount}×)`
                : 'Even rotation across items'}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Recently Added Pieces */}
      {recentGarments.length > 0 ? (
        <View style={styles.sectionBlock}>
          <View style={styles.sectionTitleRow}>
            <View>
              <Text style={styles.sectionEyebrow}>NEWEST IN ARCHIVE</Text>
              <Text style={styles.sectionSerifTitle}>Recently Added</Text>
            </View>
            <Pressable
              style={styles.textLinkBtn}
              onPress={() => router.push('/(tabs)/wardrobe')}
            >
              <Text style={styles.textLink}>COLLECTION</Text>
              <AppIcon
                name="chevron_right"
                size={14}
                color={VybeColors.champagneBronze}
              />
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.recentStripContent}
          >
            {recentGarments.map((item) => {
              const recentUri =
                typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '';
              const recentKey = `recent-${item._id}-${recentUri}`;
              return (
                <Pressable
                  key={item._id}
                  style={({ pressed }) => [
                    styles.recentPieceCard,
                    pressed && styles.pressed,
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: '/garment/[id]',
                      params: { id: item._id },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`View ${item.name}`}
                >
                  <View style={styles.recentPieceImageWrap}>
                    {!recentUri || failedImageKeys[recentKey] ? (
                      <View style={styles.imageFallbackCenter}>
                        <AppIcon
                          name="hanger"
                          size={22}
                          color={VybeColors.champagneBronze}
                        />
                      </View>
                    ) : (
                      <Image
                        source={{ uri: recentUri }}
                        style={styles.fillImage}
                        contentFit="cover"
                        transition={200}
                        cachePolicy="memory-disk"
                        onError={() => markImageFailed(recentKey)}
                      />
                    )}
                  </View>
                  <Text style={styles.recentPieceCat} numberOfLines={1}>
                    {item.category}
                  </Text>
                  <Text style={styles.recentPieceName} numberOfLines={1}>
                    {item.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Recently Worn Editorial Timeline */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionTitleRow}>
          <View>
            <Text style={styles.sectionEyebrow}>WEAR LEDGER</Text>
            <Text style={styles.sectionSerifTitle}>Recently Worn</Text>
          </View>
          <Pressable
            style={styles.textLinkBtn}
            onPress={() => router.push('/history')}
            accessibilityRole="button"
            accessibilityLabel="View full wear history"
          >
            <Text style={styles.textLink}>FULL HISTORY</Text>
            <AppIcon
              name="chevron_right"
              size={14}
              color={VybeColors.champagneBronze}
            />
          </Pressable>
        </View>

        {recentHistory.length === 0 ? (
          <View style={styles.emptyActivity}>
            <Text style={styles.emptyActivityText}>
              No worn outfits logged yet. Mark a generated outfit or wardrobe
              piece as worn to build your wear history.
            </Text>
          </View>
        ) : (
          <View style={styles.historyList}>
            {recentHistory.map((entry, idx) => {
              const rawLeadPhoto = entry.garments?.[0]?.imageUrl;
              const leadPhoto =
                typeof rawLeadPhoto === 'string' ? rawLeadPhoto.trim() : '';
              const histKey = `hist-${entry._id}-${leadPhoto}`;
              return (
                <Pressable
                  key={entry._id}
                  style={({ pressed }) => [
                    styles.historyRow,
                    idx < recentHistory.length - 1 && styles.historyRowBorder,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => router.push('/history')}
                  accessibilityRole="button"
                  accessibilityLabel={`Inspect ${entry.outfitTitle} in wear history`}
                >
                  <View style={styles.historyThumbBox}>
                    {leadPhoto && !failedImageKeys[histKey] ? (
                      <Image
                        source={{ uri: leadPhoto }}
                        style={styles.fillImage}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        onError={() => markImageFailed(histKey)}
                      />
                    ) : (
                      <AppIcon
                        name="history"
                        size={18}
                        color={VybeColors.champagneBronze}
                      />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.historyTitle} numberOfLines={1}>
                      {entry.outfitTitle}
                    </Text>
                    <Text style={styles.historyMeta}>
                      {entry.occasion} ·{' '}
                      {new Date(entry.wornAt).toLocaleDateString()}
                    </Text>
                  </View>
                  <Text style={styles.historyCount}>
                    {entry.garments?.length || 0} pcs
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.84,
  },
  masthead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: VybeSpacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
    marginBottom: VybeSpacing.lg,
  },
  wordmark: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 30,
    letterSpacing: 4.5,
    color: VybeColors.obsidian,
    lineHeight: 34,
  },
  mastheadTag: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9,
    color: VybeColors.mutedStone,
    marginTop: 2,
  },
  mastheadActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  aiShortcutPill: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: VybeColors.obsidian,
    paddingHorizontal: 12,
    borderRadius: VybeRadii.pill,
  },
  aiShortcutText: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    color: VybeColors.canvas,
  },
  profileCircle: {
    width: VybeLayout.touchTargetMin,
    height: VybeLayout.touchTargetMin,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileText: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 18,
    color: VybeColors.obsidian,
  },
  heroHeader: {
    marginBottom: VybeSpacing.lg,
  },
  heroEyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
    marginBottom: VybeSpacing.xs,
  },
  heroHeadline: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 32,
    lineHeight: 37,
    color: VybeColors.ink,
    letterSpacing: -0.3,
  },
  heroHeadlineItalic: {
    fontFamily: VybeFonts.serifItalic,
    color: VybeColors.atelierOliveSoft,
  },
  quickActionRail: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
    marginTop: VybeSpacing.md,
  },
  primaryBtn: {
    flex: 1,
    minHeight: VybeLayout.buttonHeight,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
  },
  primaryBtnText: {
    ...VybeTypeScale.button,
    color: VybeColors.canvas,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: VybeLayout.buttonHeight,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
  },
  secondaryBtnText: {
    ...VybeTypeScale.button,
    color: VybeColors.obsidian,
  },
  sectionBlock: {
    marginBottom: VybeSpacing.xl,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: VybeSpacing.sm,
  },
  sectionEyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
    marginBottom: 2,
  },
  sectionSerifTitle: {
    ...VybeTypeScale.lookTitle,
    fontSize: 24,
    lineHeight: 28,
    color: VybeColors.ink,
  },
  textLinkBtn: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  textLink: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.slateInk,
  },
  seasonRail: {
    marginBottom: VybeSpacing.md,
  },
  collageRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.md,
  },
  heroPieceFrame: {
    flex: 1.55,
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.lg,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    ...VybeElevation.subtleCard,
  },
  heroPieceFull: {
    flex: 1,
    aspectRatio: 4 / 5,
  },
  fillImage: {
    width: '100%',
    height: '100%',
  },
  imageFallbackCenter: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  matchPill: {
    position: 'absolute',
    top: VybeSpacing.sm,
    left: VybeSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(20, 21, 19, 0.84)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: VybeRadii.pill,
  },
  matchDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: VybeColors.champagneBronze,
  },
  matchPillText: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    color: VybeColors.canvas,
  },
  anchorCaptionOverlay: {
    position: 'absolute',
    left: VybeSpacing.sm,
    right: VybeSpacing.sm,
    bottom: VybeSpacing.sm,
    backgroundColor: 'rgba(246, 244, 239, 0.92)',
    borderRadius: VybeRadii.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  anchorSlotText: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9,
    color: VybeColors.champagneBronze,
  },
  anchorNameText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    color: VybeColors.obsidian,
  },
  sidePiecesCol: {
    flex: 1,
    gap: VybeSpacing.sm,
  },
  sidePieceFrame: {
    flex: 1,
    borderRadius: VybeRadii.md,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    ...VybeElevation.subtleCard,
  },
  sidePieceFooter: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(246, 244, 239, 0.9)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  sidePieceText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.obsidian,
  },
  extraCountPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  extraCountText: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    color: VybeColors.canvas,
  },
  lookCaption: {
    paddingBottom: VybeSpacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  lookMetaEyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.atelierOlive,
    marginBottom: 4,
  },
  lookTitle: {
    ...VybeTypeScale.lookTitle,
    fontSize: 23,
    color: VybeColors.ink,
    marginBottom: 6,
  },
  seasonFallbackNote: {
    ...VybeTypeScale.caption,
    color: VybeColors.warning,
    marginBottom: 4,
  },
  lookRationale: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
  },
  aiEntryStrip: {
    marginBottom: VybeSpacing.xl,
  },
  aiEntryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
  },
  aiEntryIconBox: {
    width: 38,
    height: 38,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.graphite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiEntryBody: {
    flex: 1,
  },
  aiEntryEyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
    marginBottom: 2,
  },
  aiEntryTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    lineHeight: 19,
    color: VybeColors.canvas,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: VybeSpacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  ledgerCell: {
    flex: 1,
    alignItems: 'center',
  },
  ledgerDivider: {
    width: StyleSheet.hairlineWidth,
    height: 32,
    backgroundColor: VybeColors.hairline,
  },
  ledgerValue: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 28,
    lineHeight: 32,
    color: VybeColors.ink,
  },
  ledgerLabel: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9,
    color: VybeColors.mutedStone,
    marginTop: 2,
  },
  categoryMixRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.sm,
  },
  categoryCountPill: {
    backgroundColor: VybeColors.linen,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: VybeRadii.pill,
  },
  categoryCountText: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
  },
  rotationBlock: {
    marginTop: VybeSpacing.sm,
    gap: 4,
  },
  rotationLine: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
  },
  rotationKey: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    color: VybeColors.champagneBronze,
  },
  recentStripContent: {
    gap: VybeSpacing.sm,
    paddingRight: VybeSpacing.sm,
  },
  recentPieceCard: {
    width: 112,
  },
  recentPieceImageWrap: {
    width: 112,
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.md,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    ...VybeElevation.subtleCard,
  },
  recentPieceCat: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9,
    color: VybeColors.champagneBronze,
    marginTop: 6,
  },
  recentPieceName: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    color: VybeColors.ink,
    marginTop: 1,
  },
  emptyActivity: {
    paddingVertical: VybeSpacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  emptyActivityText: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.mutedStone,
  },
  historyList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  historyRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    paddingVertical: VybeSpacing.sm,
  },
  historyRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  historyThumbBox: {
    width: 44,
    height: 54,
    borderRadius: VybeRadii.sm,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    color: VybeColors.ink,
  },
  historyMeta: {
    ...VybeTypeScale.caption,
    color: VybeColors.mutedStone,
    marginTop: 2,
  },
  historyCount: {
    ...VybeTypeScale.telemetry,
    color: VybeColors.atelierOlive,
  },
});
