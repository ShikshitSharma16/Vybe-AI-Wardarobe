import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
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
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { VybeTheme } from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import {
  OutfitRecommendation,
  UserProfile,
  WardrobeStats,
  WearHistoryEntry,
} from '@/types/vybe';

export default function HomeScreen() {
  const [stats, setStats] = useState<WardrobeStats | null>(null);
  const [recentHistory, setRecentHistory] = useState<WearHistoryEntry[]>([]);
  const [featuredOutfit, setFeaturedOutfit] =
    useState<OutfitRecommendation | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [statsRes, historyRes, recRes, profileRes] = await Promise.all([
        vybeApi.getWardrobeStats(),
        vybeApi.getWearHistory(),
        vybeApi.recommendOutfits('Casual', 1),
        vybeApi.getProfile(),
      ]);

      setStats(statsRes.stats);
      setRecentHistory(historyRes.history.slice(0, 3));
      setFeaturedOutfit(recRes.outfits[0] ?? null);
      setProfile(profileRes.profile);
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

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard])
  );

  const initials = (profile?.name || 'V').trim().charAt(0).toUpperCase();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadDashboard(true)}
          tintColor={VybeTheme.olivePrimary}
        />
      }
    >
      {/* Header Branding */}
      <View style={styles.header}>
        <View>
          <Text style={styles.logo}>VYBE</Text>
          <Text style={styles.tagline}>AI WARDROBE INTELLIGENCE</Text>
        </View>

        <Pressable
          style={styles.profileCircle}
          onPress={() => router.push('/(tabs)/profile')}
        >
          <Text style={styles.profileText}>{initials}</Text>
        </Pressable>
      </View>

      {/* Welcome Hero */}
      <View style={styles.welcome}>
        <Text style={styles.eyebrow}>PERSONAL STYLING STUDIO</Text>
        <Text style={styles.heading}>Dress well.</Text>
        <Text style={styles.headingAccent}>Feel confident.</Text>
        <Text style={styles.description}>
          Organise your wardrobe, generate occasion-ready outfits, and build a
          wardrobe that learns your style.
        </Text>
      </View>

      <StatusBanner
        loading={loading && !stats}
        loadingText="Syncing your VYBE wardrobe..."
        error={error}
        onRetry={() => loadDashboard()}
      />

      {/* Quick Actions */}
      <View style={styles.quickActionsRow}>
        <Pressable
          style={styles.primaryAction}
          onPress={() => router.push('/(tabs)/add')}
        >
          <AppIcon
            name={{ ios: 'plus', android: 'add', web: 'add' }}
            size={18}
            color="#FFFFFF"
            fallback="+"
          />
          <Text style={styles.primaryActionText}>Add Clothing</Text>
        </Pressable>

        <Pressable
          style={styles.secondaryAction}
          onPress={() => router.push('/(tabs)/outfits')}
        >
          <AppIcon
            name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
            size={18}
            color={VybeTheme.olivePrimary}
            fallback="✦"
          />
          <Text style={styles.secondaryActionText}>Get Outfit</Text>
        </Pressable>
      </View>

      {/* Wardrobe Summary Metrics */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Wardrobe summary</Text>
        <Pressable onPress={() => router.push('/(tabs)/wardrobe')}>
          <Text style={styles.linkText}>VIEW ALL</Text>
        </Pressable>
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{stats?.totalItems ?? 0}</Text>
          <Text style={styles.statLabel}>Items Owned</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{stats?.totalWears ?? 0}</Text>
          <Text style={styles.statLabel}>Total Wears</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{stats?.neverWornCount ?? 0}</Text>
          <Text style={styles.statLabel}>Unworn Items</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{stats?.savedOutfitsCount ?? 0}</Text>
          <Text style={styles.statLabel}>Saved Looks</Text>
        </View>
      </View>

      {/* Today's Outfit Shortcut */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Today&apos;s pick</Text>
        <Pressable onPress={() => router.push('/(tabs)/outfits')}>
          <Text style={styles.linkText}>OPEN STUDIO</Text>
        </Pressable>
      </View>

      {featuredOutfit ? (
        <Pressable
          style={styles.featuredCard}
          onPress={() => router.push('/(tabs)/outfits')}
        >
          <View style={styles.featuredTop}>
            <Text style={styles.featuredEyebrow}>
              {featuredOutfit.occasion.toUpperCase()} RECOMMENDATION
            </Text>
            <Text style={styles.featuredTitle}>{featuredOutfit.title}</Text>
          </View>

          <View style={styles.featuredImages}>
            {featuredOutfit.items.slice(0, 4).map((slotItem) => (
              <View key={slotItem.garment._id} style={styles.featuredPiece}>
                <Image
                  source={{ uri: slotItem.garment.imageUrl }}
                  style={styles.featuredThumb}
                  contentFit="cover"
                />
                <Text style={styles.featuredName} numberOfLines={1}>
                  {slotItem.garment.name}
                </Text>
              </View>
            ))}
          </View>

          <Text style={styles.featuredReason} numberOfLines={2}>
            {featuredOutfit.explanation}
          </Text>
        </Pressable>
      ) : (
        <EmptyStateCard
          title="Ready for your first outfit"
          description="Add at least one top and one bottom so VYBE can style complete looks from your closet."
          actionLabel="Add Clothes Now"
          onAction={() => router.push('/(tabs)/add')}
        />
      )}

      {/* Wardrobe Insights */}
      {stats && stats.totalItems > 0 ? (
        <View style={styles.insightsCard}>
          <Text style={styles.insightsEyebrow}>WARDROBE INSIGHTS</Text>
          <Text style={styles.insightLine}>
            Most worn:{' '}
            <Text style={styles.insightBold}>
              {stats.mostWorn[0]
                ? `${stats.mostWorn[0].name} (${stats.mostWorn[0].wearCount}×)`
                : 'No wears logged yet'}
            </Text>
          </Text>
          <Text style={styles.insightLine}>
            Needs rotation:{' '}
            <Text style={styles.insightBold}>
              {stats.leastWorn[0]
                ? `${stats.leastWorn[0].name} (${stats.leastWorn[0].wearCount}×)`
                : 'All items worn evenly'}
            </Text>
          </Text>
        </View>
      ) : null}

      {/* Recent Activity */}
      <View style={[styles.sectionHeader, { marginTop: 10 }]}>
        <Text style={styles.sectionTitle}>Recent activity</Text>
        <Pressable onPress={() => router.push('/history')}>
          <Text style={styles.linkText}>FULL HISTORY</Text>
        </Pressable>
      </View>

      {recentHistory.length === 0 ? (
        <View style={styles.activityEmptyCard}>
          <Text style={styles.activityEmptyText}>
            No worn outfits logged yet. Mark a garment or look as worn to track
            your style history.
          </Text>
        </View>
      ) : (
        recentHistory.map((entry) => (
          <Pressable
            key={entry._id}
            style={styles.activityRow}
            onPress={() => router.push('/history')}
          >
            <View style={styles.activityIcon}>
              <AppIcon
                name={{ ios: 'clock.fill', android: 'history', web: 'history' }}
                size={18}
                color={VybeTheme.oliveAccent}
                fallback="◷"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.activityTitle}>{entry.outfitTitle}</Text>
              <Text style={styles.activityMeta}>
                {entry.occasion} · {new Date(entry.wornAt).toLocaleDateString()}
              </Text>
            </View>
            <Text style={styles.activityCount}>
              {entry.garments?.length || 0} pcs
            </Text>
          </Pressable>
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
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 28,
  },
  logo: {
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 4,
    color: VybeTheme.ink,
  },
  tagline: {
    fontSize: 9,
    letterSpacing: 2,
    color: VybeTheme.muted,
    marginTop: 4,
  },
  profileCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E4E7D9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileText: {
    color: '#38412D',
    fontSize: 18,
    fontWeight: '700',
  },
  welcome: {
    marginBottom: 22,
  },
  eyebrow: {
    color: VybeTheme.oliveAccent,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 10,
  },
  heading: {
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '700',
    color: VybeTheme.ink,
  },
  headingAccent: {
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '700',
    color: VybeTheme.oliveSoft,
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    color: VybeTheme.muted,
    marginTop: 10,
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 28,
  },
  primaryAction: {
    flex: 1,
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryAction: {
    flex: 1,
    backgroundColor: VybeTheme.sageTint,
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryActionText: {
    color: VybeTheme.olivePrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: VybeTheme.ink,
  },
  linkText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: VybeTheme.oliveAccent,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 26,
  },
  statCard: {
    width: '48%',
    backgroundColor: VybeTheme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '800',
    color: VybeTheme.ink,
  },
  statLabel: {
    fontSize: 12,
    color: VybeTheme.muted,
    marginTop: 4,
  },
  featuredCard: {
    backgroundColor: VybeTheme.sageTint,
    borderRadius: 18,
    padding: 16,
    marginBottom: 20,
  },
  featuredTop: {
    marginBottom: 12,
  },
  featuredEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: VybeTheme.oliveAccent,
    marginBottom: 3,
  },
  featuredTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: VybeTheme.ink,
  },
  featuredImages: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  featuredPiece: {
    flex: 1,
    alignItems: 'center',
  },
  featuredThumb: {
    width: '100%',
    height: 82,
    borderRadius: 10,
    backgroundColor: VybeTheme.surfaceMuted,
  },
  featuredName: {
    fontSize: 11,
    color: VybeTheme.inkSecondary,
    marginTop: 5,
    fontWeight: '600',
  },
  featuredReason: {
    fontSize: 12,
    lineHeight: 18,
    color: VybeTheme.inkSecondary,
  },
  insightsCard: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    marginBottom: 20,
  },
  insightsEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.3,
    color: VybeTheme.oliveAccent,
    marginBottom: 8,
  },
  insightLine: {
    fontSize: 13,
    color: VybeTheme.muted,
    marginBottom: 4,
  },
  insightBold: {
    color: VybeTheme.ink,
    fontWeight: '600',
  },
  activityEmptyCard: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  activityEmptyText: {
    fontSize: 13,
    lineHeight: 19,
    color: VybeTheme.muted,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: VybeTheme.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    marginBottom: 10,
  },
  activityIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: VybeTheme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: VybeTheme.ink,
  },
  activityMeta: {
    fontSize: 12,
    color: VybeTheme.muted,
    marginTop: 2,
  },
  activityCount: {
    fontSize: 12,
    fontWeight: '700',
    color: VybeTheme.olivePrimary,
  },
});

