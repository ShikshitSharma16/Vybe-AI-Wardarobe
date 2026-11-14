import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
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
import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import { GarmentCard } from '@/components/vybe/GarmentCard';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { VybeTheme, WARDROBE_CATEGORIES } from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import { Garment } from '@/types/vybe';

export default function WardrobeScreen() {
  const [garments, setGarments] = useState<Garment[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <View style={styles.container}>
      <View style={styles.topSection}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.eyebrow}>DIGITAL CLOSET</Text>
            <Text style={styles.title}>My Wardrobe</Text>
          </View>
          <Pressable
            style={styles.addChip}
            onPress={() => router.push('/(tabs)/add')}
          >
            <AppIcon
              name={{ ios: 'plus', android: 'add', web: 'add' }}
              size={16}
              color="#FFFFFF"
              fallback="+"
            />
            <Text style={styles.addChipText}>Add</Text>
          </Pressable>
        </View>

        <View style={styles.searchBar}>
          <AppIcon
            name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
            size={18}
            color={VybeTheme.muted}
            fallback="🔍"
          />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name, color, brand, style..."
            placeholderTextColor={VybeTheme.mutedLight}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 ? (
            <Pressable onPress={() => setSearchQuery('')}>
              <AppIcon
                name={{ ios: 'xmark', android: 'close', web: 'close' }}
                size={16}
                color={VybeTheme.muted}
                fallback="✕"
              />
            </Pressable>
          ) : null}
        </View>

        <ChipSelector
          options={categoryFilters}
          selected={selectedCategory}
          onSelect={setSelectedCategory}
          scrollable
        />
      </View>

      <View style={styles.listWrapper}>
        <StatusBanner
          loading={loading && garments.length === 0}
          loadingText="Loading wardrobe items..."
          error={error}
          onRetry={() => loadWardrobe()}
        />

        <FlatList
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
              tintColor={VybeTheme.olivePrimary}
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
                  title="Your wardrobe is empty"
                  description="Upload photos of your shirts, trousers, shoes, and layers to unlock smart outfit combinations."
                  actionLabel="Add First Item"
                  onAction={() => router.push('/(tabs)/add')}
                />
              ) : (
                <EmptyStateCard
                  title="No matching items"
                  description="Try clearing your search or switching to another category filter."
                  actionLabel="Show All Clothes"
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: VybeTheme.background,
    paddingTop: 54,
  },
  topSection: {
    paddingHorizontal: 20,
    gap: 12,
    paddingBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  },
  addChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: VybeTheme.olivePrimary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  addChipText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: VybeTheme.surface,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: VybeTheme.ink,
    padding: 0,
  },
  listWrapper: {
    flex: 1,
    paddingHorizontal: 20,
  },
  gridContent: {
    paddingTop: 6,
    paddingBottom: 28,
  },
  gridRow: {
    gap: 12,
    marginBottom: 12,
  },
  gridItem: {
    flex: 1,
    maxWidth: '48.5%',
  },
});

