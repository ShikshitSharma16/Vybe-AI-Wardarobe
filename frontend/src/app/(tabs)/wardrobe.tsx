import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { BottomSheetModal } from '@/components/vybe/BottomSheetModal';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import { GarmentCard } from '@/components/vybe/GarmentCard';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { GarmentGridSkeleton } from '@/components/vybe/SkeletonLoader';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { VybeButton } from '@/components/vybe/VybeButton';
import { VybeTextInput } from '@/components/vybe/VybeTextInput';
import {
  VybeAlpha,
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
  WARDROBE_CATEGORIES,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import { Garment } from '@/types/vybe';
import {
  resolveFrontendCategoryFraming,
  resolveGarmentCatalogueDisplay,
} from '@/utils/cataloguePresentation';

type WardrobeSortMode = 'Newest' | 'Least Worn' | 'Most Worn';
const SORT_OPTIONS: readonly WardrobeSortMode[] = [
  'Newest',
  'Least Worn',
  'Most Worn',
];

export default function WardrobeScreen() {
  const [garments, setGarments] = useState<Garment[]>([]);
  const [aspectRatioById, setAspectRatioById] = useState<Record<string, number>>(
    {}
  );
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedColor, setSelectedColor] = useState<string>('All');
  const [selectedSeason, setSelectedSeason] = useState<string>('All');
  const [unwornOnly, setUnwornOnly] = useState(false);
  const [sortMode, setSortMode] = useState<WardrobeSortMode>('Newest');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<string> | null>(null);

  const loadWardrobe = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const response = await vybeApi.getGarments();
      setGarments(response.garments);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load your wardrobe.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadWardrobe();
    }, [loadWardrobe])
  );

  const handleMeasureAspectRatio = useCallback(
    (garmentId: string, ratio: number) => {
      setAspectRatioById((prev) => {
        if (prev[garmentId] && Math.abs(prev[garmentId] - ratio) < 0.02) {
          return prev;
        }
        return { ...prev, [garmentId]: ratio };
      });
    },
    []
  );

  const categoryFilters = useMemo(() => {
    const existingExtras = garments
      .map((g) => g.category)
      .filter(
        (cat) =>
          !WARDROBE_CATEGORIES.some(
            (std) => std.toLowerCase() === cat.toLowerCase()
          )
      );
    const uniqueExtras = Array.from(new Set(existingExtras));
    return ['All', ...WARDROBE_CATEGORIES, ...uniqueExtras];
  }, [garments]);

  const categoryChips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of garments) {
      const key = (g.category || '').trim().toLowerCase();
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    return categoryFilters.map((cat) => ({
      label: cat,
      count: cat === 'All' ? garments.length : counts.get(cat.toLowerCase()) || 0,
    }));
  }, [categoryFilters, garments]);

  const colorFilters = useMemo(() => {
    const colors = Array.from(
      new Set(
        garments
          .map((g) => (typeof g.color === 'string' ? g.color.trim() : ''))
          .filter(Boolean)
      )
    ).sort();
    return ['All', ...colors];
  }, [garments]);

  const seasonFilters = useMemo(() => {
    const seasons = Array.from(
      new Set(
        garments
          .map((g) => (typeof g.season === 'string' ? g.season.trim() : ''))
          .filter(Boolean)
      )
    );
    return ['All', ...seasons];
  }, [garments]);

  const activeFacetCount =
    (selectedColor !== 'All' ? 1 : 0) +
    (selectedSeason !== 'All' ? 1 : 0) +
    (unwornOnly ? 1 : 0) +
    (sortMode !== 'Newest' ? 1 : 0);

  const filteredGarments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = garments.filter((item) => {
      const matchesCategory =
        selectedCategory === 'All' ||
        item.category.toLowerCase() === selectedCategory.toLowerCase();
      if (!matchesCategory) return false;

      if (
        selectedColor !== 'All' &&
        item.color?.trim().toLowerCase() !== selectedColor.toLowerCase()
      ) {
        return false;
      }

      if (
        selectedSeason !== 'All' &&
        (item.season || 'All-Season').toLowerCase() !==
          selectedSeason.toLowerCase()
      ) {
        return false;
      }

      if (unwornOnly && (item.wearCount ?? 0) > 0) {
        return false;
      }

      if (!query) return true;

      return [item.name, item.category, item.color, item.brand, item.style]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(query));
    });

    if (sortMode === 'Most Worn') {
      return [...list].sort(
        (a, b) => (b.wearCount ?? 0) - (a.wearCount ?? 0)
      );
    }
    if (sortMode === 'Least Worn') {
      return [...list].sort(
        (a, b) => (a.wearCount ?? 0) - (b.wearCount ?? 0)
      );
    }
    return list;
  }, [
    garments,
    selectedCategory,
    selectedColor,
    selectedSeason,
    unwornOnly,
    sortMode,
    searchQuery,
  ]);

  // Genuine shortest-column-first Pinterest masonry distribution using actual/category aspect ratios
  const masonryColumns = useMemo(() => {
    const left: Garment[] = [];
    const right: Garment[] = [];
    let leftHeight = 0;
    let rightHeight = 0;

    filteredGarments.forEach((item, index) => {
      const ratio =
        aspectRatioById[item._id] ??
        resolveFrontendCategoryFraming(item.category, item.catalogueFraming)
          .aspectRatio;
      // Subtle natural cadence when initial ratios match before onLoad
      const estimatedPinHeight = 1 / Math.max(0.6, ratio) + 0.24;
      const placeLeft =
        leftHeight < rightHeight ||
        (Math.abs(leftHeight - rightHeight) < 0.02 && index % 2 === 0);

      if (placeLeft) {
        left.push(item);
        leftHeight += estimatedPinHeight;
      } else {
        right.push(item);
        rightHeight += estimatedPinHeight;
      }
    });

    return { left, right };
  }, [filteredGarments, aspectRatioById]);

  const hasActiveFilter =
    selectedCategory !== 'All' ||
    searchQuery.trim().length > 0 ||
    activeFacetCount > 0;

  const resetAllFilters = () => {
    setSelectedCategory('All');
    setSelectedColor('All');
    setSelectedSeason('All');
    setUnwornOnly(false);
    setSortMode('Newest');
    setSearchQuery('');
  };

  const coverUri = garments[0]
    ? resolveGarmentCatalogueDisplay(garments[0], false).displayUri
    : '';

  const renderHeader = () => (
    <View style={styles.headerContainer}>
      {/* A. Editorial Wardrobe Cover */}
      <View style={styles.editorialCover}>
        {coverUri ? (
          <Image
            source={{ uri: coverUri }}
            style={styles.coverBgImage}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : null}
        <View
          style={[
            styles.coverScrim,
            !coverUri && styles.coverScrimEmpty,
          ]}
        />

        <View style={styles.coverContent}>
          <View style={styles.coverTextCol}>
            <Text
              style={[
                styles.coverCount,
                !coverUri && styles.coverCountDark,
              ]}
            >
              {garments.length} {garments.length === 1 ? 'PIECE' : 'PIECES'}
            </Text>
            <Text
              style={[
                styles.coverTitle,
                !coverUri && styles.coverTitleDark,
              ]}
            >
              My Wardrobe
            </Text>
            <Text
              style={[
                styles.coverSubtitle,
                !coverUri && styles.coverSubtitleDark,
              ]}
            >
              Your pieces. Your style.
            </Text>
          </View>

          <Pressable
            onPress={() => router.push('/(tabs)/add')}
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Add Clothing"
          >
            <AppIcon name="add" size={15} color={VybeColors.ink} />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        </View>
      </View>

      {/* Search & Filter Controls */}
      <View style={styles.searchFilterRow}>
        <VybeTextInput
          leftIcon="search"
          placeholder="Search moodboard..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          onClear={() => setSearchQuery('')}
          returnKeyType="search"
          accessibilityLabel="Search wardrobe"
          containerStyle={styles.searchFlex}
          inputWrapperStyle={styles.searchBarInput}
        />

        <Pressable
          onPress={() => setFilterSheetOpen(true)}
          style={({ pressed }) => [
            styles.filterPillBtn,
            activeFacetCount > 0 && styles.filterPillBtnActive,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Open wardrobe filters${
            activeFacetCount > 0 ? `, ${activeFacetCount} active` : ''
          }`}
        >
          <AppIcon
            name="layers"
            size={15}
            color={activeFacetCount > 0 ? VybeColors.white : VybeColors.charcoal}
            active={activeFacetCount > 0}
          />
          <Text
            style={[
              styles.filterPillText,
              activeFacetCount > 0 && styles.filterPillTextActive,
            ]}
          >
            {activeFacetCount > 0 ? `Filter (${activeFacetCount})` : 'Filter'}
          </Text>
        </Pressable>
      </View>

      {/* B. Horizontal Category Chips with Real Counts */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryChipsRow}
      >
        {categoryChips.map((cat) => {
          const active =
            selectedCategory.toLowerCase() === cat.label.toLowerCase();
          return (
            <Pressable
              key={cat.label}
              onPress={() => {
                setSelectedCategory(cat.label);
                listRef.current?.scrollToOffset({ offset: 0, animated: false });
              }}
              style={({ pressed }) => [
                styles.catChip,
                active && styles.catChipActive,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${cat.label}, ${cat.count} pieces`}
            >
              <Text
                style={[
                  styles.catChipText,
                  active && styles.catChipTextActive,
                ]}
              >
                {cat.label}
              </Text>
              <Text
                style={[
                  styles.catChipCount,
                  active && styles.catChipCountActive,
                ]}
              >
                {cat.count}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {hasActiveFilter ? (
        <View style={styles.filterStatusRow}>
          <Text style={styles.filterStatusText}>
            {filteredGarments.length} MATCHING{' '}
            {selectedCategory !== 'All'
              ? selectedCategory.toUpperCase()
              : 'PIECES'}
            {selectedColor !== 'All' ? ` · ${selectedColor.toUpperCase()}` : ''}
            {unwornOnly ? ' · UNWORN' : ''}
          </Text>
          <Pressable
            onPress={resetAllFilters}
            hitSlop={8}
            style={styles.resetHit}
            accessibilityRole="button"
            accessibilityLabel="Reset wardrobe filters"
          >
            <Text style={styles.resetLink}>Reset</Text>
          </Pressable>
        </View>
      ) : null}

      <StatusBanner
        loading={false}
        error={error}
        onRetry={() => void loadWardrobe()}
      />
    </View>
  );

  return (
    <ScreenContainer scrollable={false} edges={['top']} style={styles.screenWrap}>
      {loading && garments.length === 0 ? (
        <View style={styles.flexOne}>
          {renderHeader()}
          <GarmentGridSkeleton count={6} />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={filteredGarments.length > 0 ? ['masonry-board'] : []}
          keyExtractor={(item) => item}
          ListHeaderComponent={renderHeader()}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadWardrobe(true)}
              tintColor={VybeColors.atelierOlive}
            />
          }
          renderItem={() => (
            <View style={styles.masonryBoard}>
              <View style={styles.masonryCol}>
                {masonryColumns.left.map((item) => (
                  <View key={item._id} style={styles.masonryPinWrap}>
                    <GarmentCard
                      garment={item}
                      imageFit="contain"
                      measuredAspectRatio={aspectRatioById[item._id]}
                      onMeasureAspectRatio={handleMeasureAspectRatio}
                      onPress={() =>
                        router.push({
                          pathname: '/garment/[id]',
                          params: { id: item._id },
                        })
                      }
                    />
                  </View>
                ))}
              </View>
              <View style={styles.masonryCol}>
                {masonryColumns.right.map((item) => (
                  <View key={item._id} style={styles.masonryPinWrap}>
                    <GarmentCard
                      garment={item}
                      imageFit="contain"
                      measuredAspectRatio={aspectRatioById[item._id]}
                      onMeasureAspectRatio={handleMeasureAspectRatio}
                      onPress={() =>
                        router.push({
                          pathname: '/garment/[id]',
                          params: { id: item._id },
                        })
                      }
                    />
                  </View>
                ))}
              </View>
            </View>
          )}
          ListEmptyComponent={
            !loading && !error ? (
              garments.length === 0 ? (
                <EmptyStateCard
                  icon="hanger"
                  title="Your moodboard awaits"
                  description="Upload your first garment to start curating your personal fashion board."
                  actionLabel="Add Garment"
                  onAction={() => router.push('/(tabs)/add')}
                />
              ) : (
                <EmptyStateCard
                  icon="search"
                  title="No matching pieces"
                  description="Reset filters to browse your full moodboard."
                  actionLabel="Show All Pieces"
                  onAction={resetAllFilters}
                />
              )
            ) : null
          }
        />
      )}

      <BottomSheetModal
        visible={filterSheetOpen}
        eyebrow="MOODBOARD FILTERS"
        title="Filter & Sort Wardrobe"
        onClose={() => setFilterSheetOpen(false)}
        footer={
          <View style={styles.sheetFooterRow}>
            <VybeButton
              label="Reset"
              variant="secondary"
              size="compact"
              onPress={resetAllFilters}
              style={styles.sheetFlex}
            />
            <VybeButton
              label={`Show ${filteredGarments.length} ${
                filteredGarments.length === 1 ? 'Piece' : 'Pieces'
              }`}
              variant="primary"
              size="compact"
              onPress={() => setFilterSheetOpen(false)}
              style={styles.sheetFlexPrimary}
            />
          </View>
        }
      >
        <Text style={styles.sheetLabel}>ROTATION STATUS</Text>
        <View style={styles.unwornRow}>
          <Pressable
            onPress={() => setUnwornOnly((prev) => !prev)}
            style={({ pressed }) => [
              styles.unwornChip,
              unwornOnly && styles.unwornChipActive,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: unwornOnly }}
          >
            <Text
              style={[
                styles.unwornChipText,
                unwornOnly && styles.unwornChipTextActive,
              ]}
            >
              Unworn Pieces Only (0×)
            </Text>
          </Pressable>
        </View>

        <Text style={styles.sheetLabel}>COLOR PALETTE</Text>
        <ChipSelector
          options={colorFilters}
          selected={selectedColor}
          onSelect={setSelectedColor}
          scrollable
        />

        <Text style={styles.sheetLabel}>SEASONAL TAG</Text>
        <ChipSelector
          options={seasonFilters}
          selected={selectedSeason}
          onSelect={setSelectedSeason}
          scrollable
        />

        <Text style={styles.sheetLabel}>SORT BY</Text>
        <ChipSelector
          options={SORT_OPTIONS}
          selected={sortMode}
          onSelect={(val) => setSortMode(val as WardrobeSortMode)}
        />
      </BottomSheetModal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screenWrap: {
    flex: 1,
    backgroundColor: VybeColors.canvasWarm,
  },
  flexOne: {
    flex: 1,
  },
  pressed: {
    opacity: 0.86,
  },
  headerContainer: {
    gap: VybeSpacing.xs + 2,
    paddingTop: VybeSpacing.xs,
    paddingBottom: VybeSpacing.sm,
  },
  editorialCover: {
    height: 112,
    borderRadius: VybeRadii.sm,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'flex-end',
    backgroundColor: VybeColors.linen,
  },
  coverBgImage: {
    ...StyleSheet.absoluteFill,
  },
  coverScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: VybeAlpha.obsidianOverlay48,
  },
  coverScrimEmpty: {
    backgroundColor: VybeColors.linen,
  },
  coverContent: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.sm + 2,
  },
  coverTextCol: {
    flex: 1,
    gap: 1,
  },
  coverCount: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    letterSpacing: 1.4,
    color: VybeColors.champagneSoft,
  },
  coverCountDark: {
    color: VybeColors.mutedStone,
  },
  coverTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 25,
    lineHeight: 28,
    color: VybeColors.white,
  },
  coverTitleDark: {
    color: VybeColors.ink,
  },
  coverSubtitle: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.champagneSoft,
  },
  coverSubtitleDark: {
    color: VybeColors.charcoal,
  },
  addBtn: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  addBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.ink,
  },
  searchFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  searchFlex: {
    flex: 1,
  },
  searchBarInput: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    minHeight: 40,
    borderColor: VybeColors.hairline,
  },
  filterPillBtn: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.sm + 2,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  filterPillBtnActive: {
    backgroundColor: VybeColors.atelierOlive,
    borderColor: VybeColors.atelierOlive,
  },
  filterPillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.charcoal,
  },
  filterPillTextActive: {
    color: VybeColors.white,
  },
  categoryChipsRow: {
    flexDirection: 'row',
    gap: 7,
    paddingVertical: 2,
  },
  catChip: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  catChipActive: {
    backgroundColor: VybeColors.atelierOlive,
    borderColor: VybeColors.atelierOlive,
  },
  catChipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.charcoal,
  },
  catChipTextActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.white,
  },
  catChipCount: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    color: VybeColors.mutedStone,
  },
  catChipCountActive: {
    color: VybeColors.champagneSoft,
  },
  filterStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  filterStatusText: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    color: VybeColors.mutedStone,
    flex: 1,
  },
  resetHit: {
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    paddingLeft: VybeSpacing.sm,
  },
  resetLink: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  listContent: {
    paddingBottom: VybeSpacing.xxl,
  },
  masonryBoard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: VybeSpacing.sm + 2,
  },
  masonryCol: {
    flex: 1,
    gap: VybeSpacing.md,
  },
  masonryPinWrap: {
    width: '100%',
  },
  sheetLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.3,
    color: VybeColors.slateInk,
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  unwornRow: {
    flexDirection: 'row',
  },
  unwornChip: {
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
  },
  unwornChipActive: {
    backgroundColor: VybeColors.obsidian,
    borderColor: VybeColors.obsidian,
  },
  unwornChipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12.5,
    color: VybeColors.ink,
  },
  unwornChipTextActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.canvas,
  },
  sheetFooterRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
  },
  sheetFlex: {
    flex: 1,
  },
  sheetFlexPrimary: {
    flex: 1.4,
  },
});
