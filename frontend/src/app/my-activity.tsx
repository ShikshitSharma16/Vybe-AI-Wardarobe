import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import {
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import {
  ShoppingIntelligenceOverview,
  WardrobeStats,
  WearHistoryEntry,
} from '@/types/vybe';

const formatInr = (amount?: number | null) => {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'Not set';
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
};

export default function MyActivityScreen() {
  const [stats, setStats] = useState<WardrobeStats | null>(null);
  const [shopping, setShopping] =
    useState<ShoppingIntelligenceOverview | null>(null);
  const [recentHistory, setRecentHistory] = useState<WearHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, historyRes] = await Promise.all([
        vybeApi.getWardrobeStats(),
        vybeApi.getWearHistory(),
      ]);
      setStats(statsRes.stats);
      setRecentHistory(historyRes.history.slice(0, 3));

      vybeApi
        .getShoppingIntelligenceOverview()
        .then((s) => setShopping(s))
        .catch(() => setShopping(null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load activity.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <AppIcon name="chevron.left" size={18} color={VybeColors.ink} />
        </Pressable>
        <View style={styles.flexOne}>
          <Text style={styles.eyebrow}>SUMMARY</Text>
          <Text style={styles.title}>My Activity</Text>
        </View>
      </View>

      <StatusBanner
        loading={loading && !stats}
        loadingText="Loading activity..."
        error={error}
        onRetry={() => void load()}
      />

      <View style={styles.list}>
        <Pressable
          style={({ pressed }) => [styles.rowCard, pressed && styles.pressed]}
          onPress={() => router.push('/(tabs)/wardrobe')}
          accessibilityRole="button"
          accessibilityLabel="Open Wardrobe"
        >
          <AppIcon name="hanger" size={20} color={VybeColors.atelierOlive} />
          <View style={styles.flexOne}>
            <Text style={styles.rowTitle}>Wardrobe Overview</Text>
            <Text style={styles.rowSub}>
              {stats
                ? `${stats.totalItems} pieces · ${stats.neverWornCount} unworn`
                : 'View your clothing archive'}
            </Text>
          </View>
          <AppIcon name="chevron_right" size={16} color={VybeColors.mutedStone} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.rowCard, pressed && styles.pressed]}
          onPress={() => router.push('/(tabs)/outfits')}
          accessibilityRole="button"
          accessibilityLabel="Open Saved Outfits"
        >
          <AppIcon name="layers" size={20} color={VybeColors.atelierOlive} />
          <View style={styles.flexOne}>
            <Text style={styles.rowTitle}>Saved Outfits</Text>
            <Text style={styles.rowSub} numberOfLines={1}>
              {stats
                ? `${stats.savedOutfitsCount} saved ${stats.savedOutfitsCount === 1 ? 'look' : 'looks'} · ${stats.totalWears} ${stats.totalWears === 1 ? 'wear' : 'wears'}`
                : 'Browse saved looks'}
            </Text>
          </View>
          <AppIcon name="chevron_right" size={16} color={VybeColors.mutedStone} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.rowCard, pressed && styles.pressed]}
          onPress={() => router.push('/history')}
          accessibilityRole="button"
          accessibilityLabel="Open Wear History"
        >
          <AppIcon name="history" size={20} color={VybeColors.atelierOlive} />
          <View style={styles.flexOne}>
            <Text style={styles.rowTitle}>Wear History</Text>
            <Text style={styles.rowSub} numberOfLines={1}>
              {recentHistory.length > 0
                ? `${recentHistory.length} logged ${recentHistory.length === 1 ? 'look' : 'looks'}`
                : 'Review worn looks'}
            </Text>
          </View>
          <AppIcon name="chevron_right" size={16} color={VybeColors.mutedStone} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.rowCard, pressed && styles.pressed]}
          onPress={() => router.push('/shopping-intelligence' as never)}
          accessibilityRole="button"
          accessibilityLabel="Open Shopping Budget, Purchase History and Shopping Intelligence"
        >
          <AppIcon name="bag" size={20} color={VybeColors.atelierOlive} />
          <View style={styles.flexOne}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              Shopping &amp; Budget
            </Text>
            <Text style={styles.rowSub} numberOfLines={1}>
              {shopping
                ? `Budget: ${formatInr(shopping.budget.activeMonthlyBudgetInr)} · ${shopping.purchases.length} ${shopping.purchases.length === 1 ? 'order' : 'orders'}`
                : 'Open Shopping Intelligence'}
            </Text>
          </View>
          <AppIcon name="chevron_right" size={16} color={VybeColors.mutedStone} />
        </Pressable>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  pressed: { opacity: 0.86 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    paddingBottom: VybeSpacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
    marginBottom: VybeSpacing.md,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    ...VybeTypeScale.telemetry,
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeColors.mutedStone,
  },
  title: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 22,
    color: VybeColors.ink,
  },
  list: { gap: VybeSpacing.sm },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.md,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: VybeSpacing.md,
  },
  rowTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14.5,
    color: VybeColors.ink,
  },
  rowSub: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.mutedStone,
    marginTop: 2,
  },
});
