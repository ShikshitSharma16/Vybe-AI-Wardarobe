import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { VybeTheme } from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import { WardrobeStats, WearHistoryEntry } from '@/types/vybe';

export default function OutfitHistoryScreen() {
  const [history, setHistory] = useState<WearHistoryEntry[]>([]);
  const [stats, setStats] = useState<WardrobeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [histRes, statsRes] = await Promise.all([
        vybeApi.getWearHistory(),
        vybeApi.getWardrobeStats(),
      ]);
      setHistory(histRes.history);
      setStats(statsRes.stats);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load outfit history.'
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

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadHistory(true)}
          tintColor={VybeTheme.olivePrimary}
        />
      }
    >
      <StatusBanner
        loading={loading && history.length === 0}
        loadingText="Loading wear history..."
        error={error}
        onRetry={() => loadHistory()}
      />

      {stats ? (
        <View style={styles.summaryCard}>
          <Text style={styles.eyebrow}>WARDROBE USAGE INSIGHTS</Text>
          <View style={styles.metricsRow}>
            <View style={styles.metric}>
              <Text style={styles.metricValue}>{stats.totalItems}</Text>
              <Text style={styles.metricLabel}>Clothes</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricValue}>{stats.totalWears}</Text>
              <Text style={styles.metricLabel}>Item Wears</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricValue}>{stats.wearEventsCount}</Text>
              <Text style={styles.metricLabel}>Outfits Logged</Text>
            </View>
          </View>

          {stats.mostWorn.length > 0 ? (
            <Text style={styles.insightLine}>
              Frequently worn:{' '}
              {stats.mostWorn
                .map((g) => `${g.name} (${g.wearCount}×)`)
                .join(', ')}
            </Text>
          ) : null}

          {stats.leastWorn.length > 0 ? (
            <Text style={styles.insightLine}>
              Less worn:{' '}
              {stats.leastWorn
                .map((g) => `${g.name} (${g.wearCount}×)`)
                .join(', ')}
            </Text>
          ) : null}
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Previously Worn</Text>

      {!loading && !error && history.length === 0 ? (
        <EmptyStateCard
          title="No wear history yet"
          description="When you mark an outfit or clothing item as worn, VYBE records the date and items here."
          actionLabel="Explore Outfits"
          onAction={() => router.push('/(tabs)/outfits')}
        />
      ) : (
        history.map((entry) => (
          <View key={entry._id} style={styles.historyCard}>
            <View style={styles.historyHeader}>
              <Text style={styles.outfitTitle}>{entry.outfitTitle}</Text>
              <Text style={styles.dateText}>
                {new Date(entry.wornAt).toLocaleDateString()}
              </Text>
            </View>
            <Text style={styles.occasionText}>{entry.occasion}</Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbsRow}
            >
              {(entry.garments || []).map((g) => (
                <View key={g._id} style={styles.thumbItem}>
                  <Image
                    source={{ uri: g.imageUrl }}
                    style={styles.thumbImage}
                    contentFit="cover"
                  />
                  <Text style={styles.thumbName} numberOfLines={1}>
                    {g.name}
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: VybeTheme.background,
  },
  content: {
    padding: 20,
    paddingBottom: 36,
  },
  summaryCard: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    marginBottom: 20,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.3,
    color: VybeTheme.oliveAccent,
    marginBottom: 12,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  metric: {
    flex: 1,
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 22,
    fontWeight: '800',
    color: VybeTheme.ink,
  },
  metricLabel: {
    fontSize: 12,
    color: VybeTheme.muted,
    marginTop: 2,
  },
  insightLine: {
    fontSize: 12,
    lineHeight: 18,
    color: VybeTheme.inkSecondary,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: VybeTheme.ink,
    marginBottom: 12,
  },
  historyCard: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    marginBottom: 12,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  outfitTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: VybeTheme.ink,
    flex: 1,
  },
  dateText: {
    fontSize: 12,
    fontWeight: '600',
    color: VybeTheme.oliveAccent,
  },
  occasionText: {
    fontSize: 12,
    color: VybeTheme.muted,
    marginTop: 2,
    marginBottom: 10,
  },
  thumbsRow: {
    gap: 10,
  },
  thumbItem: {
    width: 78,
  },
  thumbImage: {
    width: 78,
    height: 78,
    borderRadius: 10,
    backgroundColor: VybeTheme.surfaceMuted,
  },
  thumbName: {
    fontSize: 11,
    color: VybeTheme.inkSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
});

