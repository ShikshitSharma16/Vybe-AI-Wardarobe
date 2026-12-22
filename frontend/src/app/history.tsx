import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { normalizeDisplayTypos } from '@/utils/assistantPresentation';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EditorialHeader } from '@/components/vybe/EditorialHeader';
import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { OutfitCardSkeleton } from '@/components/vybe/SkeletonLoader';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { VybeButton } from '@/components/vybe/VybeButton';
import {
  VybeAlpha,
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import { WardrobeStats, WearHistoryEntry } from '@/types/vybe';
import {
  formatGarmentDisplayName,
  resolveGarmentCatalogueDisplay,
} from '@/utils/cataloguePresentation';

function getTimelineBucket(wornAt: string): string {
  const date = new Date(wornAt);
  if (Number.isNaN(date.getTime())) return 'Archive';

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const startOfEntry = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfEntry.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays <= 7) return 'This Week';

  return date.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function formatEntryDate(wornAt: string): string {
  const date = new Date(wornAt);
  if (Number.isNaN(date.getTime())) return wornAt;
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function WearHistoryScreen() {
  const [history, setHistory] = useState<WearHistoryEntry[]>([]);
  const [stats, setStats] = useState<WardrobeStats | null>(null);
  const [selectedOccasion, setSelectedOccasion] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>(
    {}
  );

  const loadHistory = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [historyRes, statsRes] = await Promise.all([
        vybeApi.getWearHistory(),
        vybeApi.getWardrobeStats().catch(() => null),
      ]);
      setHistory(historyRes.history);
      if (statsRes?.stats) {
        setStats(statsRes.stats);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load wear history.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadHistory();
    }, [loadHistory])
  );

  const occasionOptions = useMemo(() => {
    const distinct = Array.from(
      new Set(history.map((h) => h.occasion).filter(Boolean))
    );
    return distinct.length > 0 ? ['All', ...distinct] : [];
  }, [history]);

  const filteredHistory = useMemo(() => {
    if (selectedOccasion === 'All') return history;
    return history.filter(
      (item) =>
        item.occasion?.trim().toLowerCase() === selectedOccasion.toLowerCase()
    );
  }, [history, selectedOccasion]);

  const groupedSections = useMemo(() => {
    const groups: { bucket: string; entries: WearHistoryEntry[] }[] = [];
    for (const entry of filteredHistory) {
      const bucket = getTimelineBucket(entry.wornAt);
      const existing = groups.find((g) => g.bucket === bucket);
      if (existing) {
        existing.entries.push(entry);
      } else {
        groups.push({ bucket, entries: [entry] });
      }
    }
    return groups;
  }, [filteredHistory]);

  return (
    <ScreenContainer
      edges={['top', 'bottom']}
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadHistory(true)}
          tintColor={VybeColors.atelierOlive}
        />
      }
    >
      <View style={styles.topNavRow}>
        <VybeButton
          label="Back"
          icon="arrow_back"
          variant="secondary"
          size="compact"
          onPress={() => router.back()}
          accessibilityLabel="Back to profile"
        />

        <VybeButton
          label="Outfits"
          icon="layers"
          variant="ghost"
          size="compact"
          onPress={() => router.push('/(tabs)/outfits')}
          accessibilityLabel="Open Outfits"
        />
      </View>

      <EditorialHeader
        eyebrow="ACTIVITY"
        title="Wear History"
        rightSlot={
          history.length > 0 ? (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>
                {history.length} {history.length === 1 ? 'LOOK' : 'LOOKS'}
              </Text>
            </View>
          ) : null
        }
      />

      <StatusBanner
        loading={false}
        error={error}
        onRetry={() => void loadHistory()}
      />

      {loading && history.length === 0 ? (
        <OutfitCardSkeleton />
      ) : null}

      {stats ? (
        <SectionCard
          variant="obsidian"
          padding={VybeSpacing.lg}
          style={styles.telemetryCard}
        >
          <View style={styles.telemetryTopRow}>
            <Text style={styles.telemetryEyebrow}>WARDROBE USAGE TELEMETRY</Text>
            {typeof stats.neverWornCount === 'number' &&
            stats.neverWornCount > 0 ? (
              <View style={styles.unwornPill}>
                <Text style={styles.unwornPillText}>
                  {stats.neverWornCount} UNWORN
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.metricsGrid}>
            <View style={styles.metricBlock}>
              <Text style={styles.metricValue}>{stats.totalItems}</Text>
              <Text style={styles.metricLabel} numberOfLines={1}>
                CLOTHES
              </Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBlock}>
              <Text style={styles.metricValue}>{stats.totalWears}</Text>
              <Text style={styles.metricLabel} numberOfLines={1}>
                WEARS
              </Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBlock}>
              <Text style={styles.metricValue}>{stats.wearEventsCount}</Text>
              <Text style={styles.metricLabel} numberOfLines={1}>
                LOOKS
              </Text>
            </View>
          </View>

          {stats.mostWorn.length > 0 || stats.leastWorn.length > 0 ? (
            <View style={styles.rotationBlock}>
              {stats.mostWorn.length > 0 ? (
                <View style={styles.rotationGroup}>
                  <Text style={styles.rotationLabel}>FREQUENTLY WORN</Text>
                  <View style={styles.rotationChips}>
                    {stats.mostWorn.map((g) => (
                      <Pressable
                        key={`most-${g._id}`}
                        style={({ pressed }) => [
                          styles.rotationChip,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => router.push(`/garment/${g._id}`)}
                        accessibilityRole="button"
                        accessibilityLabel={`View ${g.name}, worn ${g.wearCount} times`}
                      >
                        <Text style={styles.rotationChipText} numberOfLines={1}>
                          {g.name} · {g.wearCount}×
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              {stats.leastWorn.length > 0 ? (
                <View style={styles.rotationGroup}>
                  <Text style={styles.rotationLabel}>READY FOR ROTATION</Text>
                  <View style={styles.rotationChips}>
                    {stats.leastWorn.map((g) => (
                      <Pressable
                        key={`least-${g._id}`}
                        style={({ pressed }) => [
                          styles.rotationChipMuted,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => router.push(`/garment/${g._id}`)}
                        accessibilityRole="button"
                        accessibilityLabel={`View ${g.name}, worn ${g.wearCount} times`}
                      >
                        <Text
                          style={styles.rotationChipMutedText}
                          numberOfLines={1}
                        >
                          {g.name} · {g.wearCount}×
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
        </SectionCard>
      ) : null}

      {occasionOptions.length > 0 ? (
        <View style={styles.filterSection}>
          <Text style={styles.filterEyebrow}>FILTER BY OCCASION</Text>
          <ChipSelector
            options={occasionOptions}
            selected={selectedOccasion}
            scrollable
            onSelect={setSelectedOccasion}
          />
        </View>
      ) : null}

      {!loading && !error && history.length === 0 ? (
        <EmptyStateCard
          icon="history"
          title="No wear history yet"
          description="Logged worn looks appear here."
          actionLabel="Explore Outfits"
          onAction={() => router.push('/(tabs)/outfits')}
        />
      ) : !loading && !error && filteredHistory.length === 0 ? (
        <EmptyStateCard
          icon="history"
          title="No matching occasions"
          description={`No ${selectedOccasion} looks logged yet.`}
          actionLabel="Show All Looks"
          onAction={() => setSelectedOccasion('All')}
        />
      ) : (
        groupedSections.map((group) => (
          <View key={group.bucket} style={styles.groupSection}>
            <View style={styles.groupHeaderRow}>
              <Text style={styles.groupTitle}>{group.bucket.toUpperCase()}</Text>
              <View style={styles.groupHairline} />
              <Text style={styles.groupCount}>
                {group.entries.length}{' '}
                {group.entries.length === 1 ? 'LOOK' : 'LOOKS'}
              </Text>
            </View>

            {group.entries.map((entry) => {
              const feedbackText = [
                typeof entry.feedback?.rating === 'number'
                  ? `Rated ${entry.feedback.rating}/5`
                  : null,
                entry.feedback?.reasons && entry.feedback.reasons.length > 0
                  ? entry.feedback.reasons.join(', ')
                  : entry.feedback?.comment || null,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <SectionCard
                  key={entry._id}
                  variant="elevated"
                  padding={VybeSpacing.md}
                  style={styles.entryCard}
                >
                  <View style={styles.entryMetaRow}>
                    <View style={styles.occasionPill}>
                      <Text style={styles.occasionPillText}>
                        {(entry.occasion || 'Everyday').toUpperCase()}
                      </Text>
                    </View>
                    <Text style={styles.dateText}>
                      {formatEntryDate(entry.wornAt)}
                    </Text>
                  </View>

                  <Text style={styles.outfitTitle}>
                    {normalizeDisplayTypos(entry.outfitTitle)}
                  </Text>

                  {feedbackText ? (
                    <View style={styles.feedbackRow}>
                      <AppIcon
                        name="star"
                        size={13}
                        color={VybeColors.champagneBronze}
                      />
                      <Text style={styles.feedbackText}>{feedbackText}</Text>
                    </View>
                  ) : null}

                  {entry.notes ? (
                    <Text style={styles.notesText}>{entry.notes}</Text>
                  ) : null}

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.thumbsRow}
                  >
                    {(entry.garments || []).map((g) => {
                      const uri = resolveGarmentCatalogueDisplay(g, false).displayUri;
                      const isMissing = !uri || Boolean(failedThumbIds[g._id]);
                      const label = formatGarmentDisplayName(g);

                      return (
                        <Pressable
                          key={g._id}
                          style={({ pressed }) => [
                            styles.thumbItem,
                            pressed && styles.pressed,
                          ]}
                          onPress={() => router.push(`/garment/${g._id}`)}
                          accessibilityRole="button"
                          accessibilityLabel={`Inspect ${label}`}
                        >
                          <View style={styles.thumbFrame}>
                            {isMissing ? (
                              <View style={styles.thumbFallback}>
                                <AppIcon
                                  name="hanger"
                                  size={20}
                                  color={VybeColors.mutedStone}
                                />
                              </View>
                            ) : (
                              <Image
                                source={{ uri }}
                                style={styles.thumbImage}
                                contentFit="contain"
                                transition={160}
                                onError={() =>
                                  setFailedThumbIds((prev) => ({
                                    ...prev,
                                    [g._id]: true,
                                  }))
                                }
                              />
                            )}
                          </View>
                          <Text style={styles.thumbName} numberOfLines={1}>
                            {g.name}
                          </Text>
                          {g.category ? (
                            <Text style={styles.thumbCategory} numberOfLines={1}>
                              {g.category.toUpperCase()}
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </SectionCard>
              );
            })}
          </View>
        ))
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: VybeSpacing.xxl,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: VybeSpacing.md,
  },
  countBadge: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs,
    borderRadius: VybeRadii.xs,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    backgroundColor: VybeColors.white,
  },
  countBadgeText: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.slateInk,
  },
  telemetryCard: {
    marginBottom: VybeSpacing.lg,
  },
  telemetryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
  },
  telemetryEyebrow: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.champagneSoft,
  },
  unwornPill: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 3,
    borderRadius: VybeRadii.xs,
    borderWidth: 1,
    borderColor: VybeAlpha.champagneBorder30,
    backgroundColor: VybeAlpha.goldTint22,
  },
  unwornPillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    letterSpacing: 0.4,
    color: VybeColors.champagneSoft,
  },
  metricsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: VybeSpacing.md,
    paddingBottom: VybeSpacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeAlpha.whiteLine14,
  },
  metricBlock: {
    flex: 1,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 32,
    backgroundColor: VybeAlpha.whiteLine14,
    marginHorizontal: VybeSpacing.xs,
  },
  metricValue: {
    fontFamily: VybeFonts.serifSemiBold,
    fontSize: 28,
    lineHeight: 32,
    color: VybeColors.white,
  },
  metricLabel: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeAlpha.whiteMuted65,
    marginTop: 2,
  },
  rotationBlock: {
    marginTop: VybeSpacing.md,
    gap: VybeSpacing.sm,
  },
  rotationGroup: {
    gap: VybeSpacing.xs,
  },
  rotationLabel: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    letterSpacing: 0.4,
    color: VybeAlpha.whiteMuted65,
  },
  rotationChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
  },
  rotationChip: {
    minHeight: VybeLayout.touchTargetMin - 8,
    justifyContent: 'center',
    maxWidth: '100%',
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeAlpha.goldTint22,
  },
  rotationChipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    lineHeight: 15,
    color: VybeColors.white,
  },
  rotationChipMuted: {
    minHeight: VybeLayout.touchTargetMin - 8,
    justifyContent: 'center',
    maxWidth: '100%',
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeAlpha.whiteTint08,
  },
  rotationChipMutedText: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    lineHeight: 15,
    color: VybeAlpha.whiteMuted86,
  },
  filterSection: {
    marginBottom: VybeSpacing.lg,
  },
  filterEyebrow: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.slateInk,
    marginBottom: VybeSpacing.xs,
  },
  groupSection: {
    marginBottom: VybeSpacing.lg,
  },
  groupHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    marginBottom: VybeSpacing.md,
    paddingHorizontal: 2,
  },
  groupTitle: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.atelierOlive,
  },
  groupHairline: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: VybeColors.inputBorder,
  },
  groupCount: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 12,
    lineHeight: 14,
    color: VybeColors.mutedStone,
  },
  entryCard: {
    marginBottom: VybeSpacing.md,
  },
  entryMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
  },
  occasionPill: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 4,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.sageMist,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
  },
  occasionPillText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeColors.atelierOlive,
  },
  dateText: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 12,
    lineHeight: 14,
    color: VybeColors.slateInk,
  },
  outfitTitle: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
    marginTop: VybeSpacing.xs,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: VybeSpacing.xs,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 5,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.champagneSoft,
    borderWidth: 1,
    borderColor: VybeAlpha.goldBorder35,
  },
  feedbackText: {
    ...VybeTypeScale.caption,
    color: VybeColors.champagneBronze,
  },
  notesText: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 19,
    color: VybeColors.slateInk,
    marginTop: VybeSpacing.xs,
  },
  thumbsRow: {
    gap: VybeSpacing.sm,
    paddingTop: VybeSpacing.md,
  },
  thumbItem: {
    width: 82,
  },
  thumbFrame: {
    width: 82,
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.sm,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    padding: 4,
    position: 'relative',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbName: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.ink,
    marginTop: 6,
  },
  thumbCategory: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 12,
    letterSpacing: 0.7,
    color: VybeColors.mutedStone,
    marginTop: 1,
  },
});
