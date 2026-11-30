import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EditorialHeader } from '@/components/vybe/EditorialHeader';
import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import { GarmentCard } from '@/components/vybe/GarmentCard';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import {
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

export default function WardrobeScreen() {
  const [garments, setGarments] = useState<Garment[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<Garment> | null>(null);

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

  const filteredGarments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return garments.filter((item) => {
      const matchesCategory =
        selectedCategory === 'All' ||
        item.category.toLowerCase() === selectedCategory.toLowerCase();

      if (!matchesCategory) return false;
      if (!query) return true;

      return [item.name, item.category, item.color, item.brand, item.style]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(query));
    });
  }, [garments, selectedCategory, searchQuery]);

  const hasActiveFilter =
    selectedCategory !== 'All' || searchQuery.trim().length > 0;

  return (
    <ScreenContainer scrollable={false} edges={['top']} style={styles.screenWrap}>
      <View style={styles.topHeaderSection}>
        <EditorialHeader
          eyebrow={`DIGITAL ARCHIVE · ${garments.length} ${
            garments.length === 1 ? 'PIECE' : 'PIECES'
          }`}
          title="My Wardrobe"
          rightSlot={
            <Pressable
              style={({ pressed }) => [
                styles.addButton,
                pressed && styles.pressed,
              ]}
              onPress={() => router.push('/(tabs)/add')}
              accessibilityRole="button"
              accessibilityLabel="Add Clothing"
            >
              <AppIcon name="add" size={18} color={VybeColors.canvas} />
              <Text style={styles.addButtonText}>Add Piece</Text>
            </Pressable>
          }
        />

        {/* Hairline Search Input */}
        <View style={styles.searchBar}>
          <AppIcon name="search" size={17} color={VybeColors.mutedStone} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search pieces, colors, labels..."
            placeholderTextColor={VybeColors.mutedStone}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
            accessibilityLabel="Search wardrobe"
          />
          {searchQuery.length > 0 ? (
            <Pressable
              onPress={() => setSearchQuery('')}
              style={styles.clearSearchBtn}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <AppIcon name="close" size={16} color={VybeColors.slateInk} />
            </Pressable>
          ) : null}
        </View>

        {/* Minimal Editorial Underline Category Rail */}
        <ChipSelector
          options={categoryFilters}
          selected={selectedCategory}
          onSelect={(cat) => {
            setSelectedCategory(cat);
            listRef.current?.scrollToOffset({ offset: 0, animated: false });
          }}
          scrollable
          variant="underline"
        />

        {hasActiveFilter ? (
          <View style={styles.filterStatusRow}>
            <Text style={styles.filterStatusText}>
              {filteredGarments.length} MATCHING{' '}
              {selectedCategory !== 'All'
                ? selectedCategory.toUpperCase()
                : 'ITEMS'}
            </Text>
            <Pressable
              onPress={() => {
                setSelectedCategory('All');
                setSearchQuery('');
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Reset wardrobe filters"
            >
              <Text style={styles.resetLink}>Reset</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <View style={styles.gridArea}>
        <StatusBanner
          loading={loading && garments.length === 0}
          loadingText="Curating wardrobe archive..."
          error={error}
          onRetry={() => loadWardrobe()}
        />

        <FlatList
          ref={listRef}
          data={filteredGarments}
          keyExtractor={(item) => item._id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.gridContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadWardrobe(true)}
              tintColor={VybeColors.champagneBronze}
            />
          }
          renderItem={({ item }) => (
            <View style={styles.gridItem}>
              <GarmentCard
                garment={item}
                onPress={() =>
                  router.push({
                    pathname: '/garment/[id]',
                    params: { id: item._id },
                  })
                }
              />
            </View>
          )}
          ListEmptyComponent={
            !loading && !error ? (
              garments.length === 0 ? (
                <EmptyStateCard
                  icon="hanger"
                  title="Your archive is empty"
                  description="Upload crisp garment photos to unlock occasion-aware outfit curation and visual lookbooks."
                  actionLabel="Add Clothing"
                  onAction={() => router.push('/(tabs)/add')}
                />
              ) : (
                <EmptyStateCard
                  icon="search"
                  title="No matching pieces"
                  description="Clear your search keyword or switch category filters to browse the rest of your wardrobe."
                  actionLabel="Show All Pieces"
                  onAction={() => {
                    setSelectedCategory('All');
                    setSearchQuery('');
                  }}
                />
              )
            ) : null
          }
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screenWrap: {
    flex: 1,
  },
  topHeaderSection: {
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.sm,
  },
  pressed: {
    opacity: 0.84,
  },
  addButton: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: VybeColors.obsidian,
    paddingHorizontal: 14,
    borderRadius: VybeRadii.pill,
  },
  addButtonText: {
    ...VybeTypeScale.button,
    fontSize: 13,
    color: VybeColors.canvas,
  },
  searchBar: {
    height: VybeLayout.inputHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    borderRadius: VybeRadii.md,
    paddingHorizontal: VybeSpacing.sm,
  },
  searchInput: {
    flex: 1,
    fontFamily: VybeFonts.sansRegular,
    fontSize: 14,
    color: VybeColors.ink,
    padding: 0,
  },
  clearSearchBtn: {
    minWidth: VybeLayout.touchTargetMin,
    minHeight: VybeLayout.touchTargetMin,
    marginRight: -10,
    alignItems: 'center',
    justifyContent: 'center',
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
  },
  resetLink: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.champagneBronze,
  },
  gridArea: {
    flex: 1,
  },
  gridContent: {
    paddingTop: VybeSpacing.xs,
    paddingBottom: VybeSpacing.xl,
  },
  gridRow: {
    justifyContent: 'space-between',
    marginBottom: VybeSpacing.md,
  },
  gridItem: {
    width: '48%',
  },
});
