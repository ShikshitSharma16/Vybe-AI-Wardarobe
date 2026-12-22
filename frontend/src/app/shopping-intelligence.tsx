import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { BottomSheetModal } from '@/components/vybe/BottomSheetModal';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import { VybeBrandMark } from '@/components/vybe/VybeBrandMark';
import { VybeButton } from '@/components/vybe/VybeButton';
import { VybeTextInput } from '@/components/vybe/VybeTextInput';
import {
  VybeAlpha,
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import {
  BudgetAwareSalesResponse,
  ShoppingIntelligenceOverview,
} from '@/types/vybe';

const HERO_EDITORIAL_IMAGE = require('../../assets/tryon-models/model-woman-studio.jpg');
const BANNER_EDITORIAL_IMAGE = require('../../assets/tryon-models/model-man-studio.jpg');

const CATEGORY_OPTIONS = [
  'Topwear',
  'Bottomwear',
  'Outerwear',
  'Footwear',
  'Accessories',
  'Fragrance',
] as const;

const RETAILER_SHORTCUTS = [
  {
    key: 'amazon',
    name: 'Amazon',
    badge: 'AZ',
    buildUrl: (q: string) =>
      `https://www.amazon.in/s?k=${encodeURIComponent(q)}`,
  },
  {
    key: 'flipkart',
    name: 'Flipkart',
    badge: 'FK',
    buildUrl: (q: string) =>
      `https://www.flipkart.com/search?q=${encodeURIComponent(q)}`,
  },
  {
    key: 'myntra',
    name: 'Myntra',
    badge: 'MY',
    buildUrl: (q: string) => {
      const slug =
        q
          .toLowerCase()
          .replace(/['’]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'clothing';
      return `https://www.myntra.com/${encodeURIComponent(slug)}?rawQuery=${encodeURIComponent(q)}`;
    },
  },
  {
    key: 'ajio',
    name: 'AJIO',
    badge: 'AJ',
    buildUrl: (q: string) =>
      `https://www.ajio.com/search/?text=${encodeURIComponent(q)}`,
  },
] as const;

const formatInr = (amount?: number | null) => {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
};

export default function ShoppingIntelligenceScreen() {
  const [overview, setOverview] = useState<ShoppingIntelligenceOverview | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    variant: 'success' | 'error' | 'info';
    title: string;
    message: string;
  } | null>(null);

  // Search & Filter state
  const [dealQuery, setDealQuery] = useState('');
  const [dealCategory, setDealCategory] = useState('Topwear');
  const [onlyVerifiedDiscounts, setOnlyVerifiedDiscounts] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [salesResponse, setSalesResponse] =
    useState<BudgetAwareSalesResponse | null>(null);

  // Budget & Manual Purchase editors
  const [budgetEditorOpen, setBudgetEditorOpen] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');
  const [ledgerSheetOpen, setLedgerSheetOpen] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualRetailer, setManualRetailer] = useState('');
  const [manualItemName, setManualItemName] = useState('');
  const [manualCategory, setManualCategory] = useState('Topwear');
  const [manualAmount, setManualAmount] = useState('');

  const loadOverview = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const data = await vybeApi.getShoppingIntelligenceOverview();
      setOverview(data);
      if (data.budget.userMonthlyBudgetInr) {
        setBudgetDraft(String(data.budget.userMonthlyBudgetInr));
      } else if (data.budget.suggestedMonthlyBudgetInr) {
        setBudgetDraft(String(data.budget.suggestedMonthlyBudgetInr));
      }
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Unable to load shopping intelligence',
        message:
          err instanceof Error
            ? err.message
            : 'Please check your connection and try again.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    vybeApi
      .getShoppingIntelligenceOverview()
      .then((data) => {
        if (!active) return;
        setOverview(data);
        if (data.budget.userMonthlyBudgetInr) {
          setBudgetDraft(String(data.budget.userMonthlyBudgetInr));
        } else if (data.budget.suggestedMonthlyBudgetInr) {
          setBudgetDraft(String(data.budget.suggestedMonthlyBudgetInr));
        }
      })
      .catch((err) => {
        if (!active) return;
        setBanner({
          variant: 'error',
          title: 'Unable to load shopping intelligence',
          message:
            err instanceof Error
              ? err.message
              : 'Please check your connection and try again.',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openExternalUrl = useCallback(
    async (url?: string | null, label = 'link') => {
      if (!url || !/^https?:\/\//i.test(url)) {
        setBanner({
          variant: 'error',
          title: 'Link unavailable',
          message: `No valid web URL is available for ${label}.`,
        });
        return;
      }
      try {
        const supported = await Linking.canOpenURL(url);
        if (!supported) {
          setBanner({
            variant: 'error',
            title: 'Cannot open link',
            message: `Your device could not open the ${label} URL.`,
          });
          return;
        }
        await Linking.openURL(url);
      } catch (err) {
        setBanner({
          variant: 'error',
          title: 'Unable to open link',
          message:
            err instanceof Error
              ? err.message
              : `Could not open ${label} in your browser.`,
        });
      }
    },
    []
  );

  const handleSearchDeals = async (
    overrideQuery?: string,
    overrideCategory?: string
  ) => {
    const q = (overrideQuery ?? dealQuery).trim();
    const cat = overrideCategory ?? dealCategory;
    if (overrideCategory) setDealCategory(overrideCategory);
    if (overrideQuery !== undefined) setDealQuery(overrideQuery);
    setBusyAction('search-deals');
    try {
      const res = await vybeApi.searchBudgetAwareSales({
        query: q,
        category: cat,
        onlyVerifiedDiscounts,
      });
      setSalesResponse(res);
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Product search failed',
        message:
          err instanceof Error ? err.message : 'Unable to fetch live products.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveBudget = async () => {
    const trimmed = budgetDraft.trim();
    const numeric = trimmed ? Number(trimmed) : null;
    if (trimmed && (!Number.isFinite(numeric) || (numeric as number) < 0)) {
      setBanner({
        variant: 'error',
        title: 'Invalid budget',
        message: 'Enter a valid monthly budget in INR.',
      });
      return;
    }
    setBusyAction('save-budget');
    try {
      const res = await vybeApi.saveMonthlyShoppingBudget({
        monthlyBudgetInr: numeric,
      });
      setOverview((prev) =>
        prev ? { ...prev, spending: res.spending, budget: res.budget } : prev
      );
      setBudgetEditorOpen(false);
      setBanner({
        variant: 'success',
        title: 'Monthly budget saved',
        message: numeric
          ? `Monthly shopping budget set to ${formatInr(numeric)}.`
          : 'Custom monthly budget cleared.',
      });
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Budget update failed',
        message: err instanceof Error ? err.message : 'Could not save budget.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectGmail = async () => {
    if (overview && !overview.gmailConfigured) {
      const missing =
        overview.gmailConfigStatus?.missingVars?.join(', ') ||
        'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI';
      setBanner({
        variant: 'info',
        title: 'Backend Gmail OAuth setup required',
        message: `Administrator setup needed: configure ${missing} in backend/.env. Use Manual Purchase Entry meanwhile.`,
      });
      return;
    }
    setBusyAction('gmail-connect');
    try {
      const res = await vybeApi.startGmailPurchaseConnect();
      if (res.authUrl) {
        await openExternalUrl(res.authUrl, 'Gmail OAuth');
        setBanner({
          variant: 'info',
          title: 'Complete Gmail consent in browser',
          message:
            'After granting read-only access, tap Sync Now to refresh your purchases.',
        });
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const isMissingConfig = /not configured|503|GMAIL_NOT_CONFIGURED/i.test(
        rawMsg
      );
      setBanner({
        variant: 'error',
        title: isMissingConfig
          ? 'Backend Gmail OAuth not configured'
          : 'Gmail OAuth unavailable',
        message: isMissingConfig
          ? 'Google OAuth credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI) are not configured on the backend server yet.'
          : rawMsg || 'Unable to start Gmail connection.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncGmail = async () => {
    setBusyAction('gmail-sync');
    try {
      const res = await vybeApi.syncGmailPurchases();
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              sources: res.sources,
              spending: res.spending,
              budget: res.budget,
              purchases: res.purchases,
            }
          : prev
      );
      setBanner({
        variant: 'success',
        title: 'Gmail sync complete',
        message: `Imported ${res.syncResult.importedCount} new, updated ${res.syncResult.updatedCount}.`,
      });
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Gmail sync failed',
        message: err instanceof Error ? err.message : 'Unable to sync Gmail.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnectGmail = async (deleteRecords: boolean) => {
    setBusyAction('gmail-disconnect');
    try {
      const res = await vybeApi.disconnectGmailPurchases(deleteRecords);
      await loadOverview(false);
      setBanner({
        variant: 'info',
        title: 'Gmail disconnected',
        message: deleteRecords
          ? `Disconnected Gmail and removed ${res.deletedRecordsCount} imported records.`
          : 'Disconnected Gmail. Existing records kept.',
      });
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Disconnect failed',
        message:
          err instanceof Error ? err.message : 'Could not disconnect Gmail.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddManualPurchase = async () => {
    const amount = Number(manualAmount);
    if (
      !manualRetailer.trim() ||
      !manualItemName.trim() ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      setBanner({
        variant: 'error',
        title: 'Incomplete manual entry',
        message: 'Provide retailer, item name, and a valid positive INR amount.',
      });
      return;
    }
    setBusyAction('manual-add');
    try {
      await vybeApi.addManualPurchase({
        retailer: manualRetailer.trim(),
        itemName: manualItemName.trim(),
        category: manualCategory,
        totalAmount: amount,
      });
      setManualRetailer('');
      setManualItemName('');
      setManualAmount('');
      setShowManualForm(false);
      await loadOverview(false);
      setBanner({
        variant: 'success',
        title: 'Manual purchase added',
        message: 'Included in your monthly spend and budget tracking.',
      });
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Failed to save purchase',
        message: err instanceof Error ? err.message : 'Could not add purchase.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeletePurchase = async (recordId: string) => {
    setBusyAction(`del-${recordId}`);
    try {
      await vybeApi.deletePurchaseRecord(recordId);
      await loadOverview(false);
    } catch (err) {
      setBanner({
        variant: 'error',
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Could not delete record.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const spending = overview?.spending;
  const budget = overview?.budget;
  const gmailSource = overview?.sources.find((s) => s.sourceType === 'gmail');

  const utilizationPct = Math.min(
    100,
    Math.max(0, budget?.budgetUtilizationPct ?? 0)
  );

  // Month-over-month comparison ONLY when actual historical data has >= 2 months
  const momDeltaText = useMemo(() => {
    const series = (spending as unknown as {
      monthlySeries?: { month: string; totalInr: number }[];
    })?.monthlySeries;
    if (!Array.isArray(series) || series.length < 2) return null;
    const prev = series[series.length - 2]?.totalInr || 0;
    const curr = series[series.length - 1]?.totalInr || 0;
    if (prev <= 0) return null;
    const pct = Math.round(((curr - prev) / prev) * 100);
    return pct >= 0 ? `+${pct}% vs last mo` : `${pct}% vs last mo`;
  }, [spending]);

  // Verified discount stats for Sale Banner (never fabricated)
  const verifiedDeals = useMemo(
    () => (salesResponse?.deals || []).filter((d) => d.isVerifiedDiscount),
    [salesResponse]
  );
  const maxVerifiedDiscountPct = useMemo(
    () =>
      verifiedDeals.reduce((max, d) => Math.max(max, d.discountPercent || 0), 0),
    [verifiedDeals]
  );

  const activeQueryForRetailers = dealQuery.trim() || dealCategory || 'clothing';

  return (
    <ScreenContainer scrollable={false} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Navigation Bar */}
        <View style={styles.topNav}>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <AppIcon name="chevron.left" size={18} color={VybeColors.ink} />
          </Pressable>
          <VybeBrandMark tone="light" size="compact" showTagline={false} />
          <Pressable
            onPress={() => setLedgerSheetOpen(true)}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Open sources and purchase history"
          >
            <AppIcon name="history" size={17} color={VybeColors.ink} />
          </Pressable>
        </View>

        {banner ? (
          <ToastBanner
            variant={banner.variant}
            title={banner.title}
            message={banner.message}
            onDismiss={() => setBanner(null)}
          />
        ) : null}

        {/* A. SHOPPING HERO */}
        <View style={styles.heroCard}>
          <View style={styles.heroCopy}>
            <Text style={styles.heroEyebrow}>CURATED SHOPPING</Text>
            <Text style={styles.heroTitle}>Smart Shopping, Smarter Style.</Text>
            <Text style={styles.heroSubtitle}>Discover. Compare. Save.</Text>
          </View>
          <Image
            source={HERO_EDITORIAL_IMAGE}
            style={styles.heroImage}
            contentFit="cover"
            contentPosition="top"
          />
        </View>

        {/* B. PRODUCT SEARCH */}
        <View style={styles.searchRow}>
          <VybeTextInput
            leftIcon="search"
            value={dealQuery}
            onChangeText={setDealQuery}
            placeholder="Search white shirt, sneakers, jackets..."
            onClear={() => setDealQuery('')}
            returnKeyType="search"
            onSubmitEditing={() => void handleSearchDeals()}
            accessibilityLabel="Search shopping products"
            containerStyle={styles.flexOne}
            inputWrapperStyle={styles.searchInputWrap}
          />
          <Pressable
            onPress={() => setFilterSheetOpen(true)}
            style={({ pressed }) => [
              styles.filterBtn,
              onlyVerifiedDiscounts && styles.filterBtnActive,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Open shopping filters"
          >
            <AppIcon
              name="layers"
              size={16}
              color={
                onlyVerifiedDiscounts ? VybeColors.white : VybeColors.charcoal
              }
            />
          </Pressable>
        </View>

        {/* C. SHOPPING BUDGET CARD */}
        <SectionCard variant="elevated" padding={VybeSpacing.md}>
          <View style={styles.budgetHeaderRow}>
            <View>
              <Text style={styles.sectionEyebrow}>MONTHLY BUDGET</Text>
              <Text style={styles.budgetMainValue}>
                {loading && !overview
                  ? '...'
                  : formatInr(budget?.activeMonthlyBudgetInr)}
              </Text>
            </View>
            <View style={styles.budgetHeaderActions}>
              {momDeltaText ? (
                <View style={styles.momBadge}>
                  <Text style={styles.momBadgeText}>{momDeltaText}</Text>
                </View>
              ) : null}
              <Pressable
                onPress={() => setBudgetEditorOpen((prev) => !prev)}
                style={styles.textActionBtn}
                accessibilityRole="button"
                accessibilityLabel="Edit monthly shopping budget"
              >
                <Text style={styles.textActionLabel}>
                  {budgetEditorOpen ? 'Close' : 'Edit'}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Progress Bar */}
          <View style={styles.progressTrack}>
            <View
              style={[styles.progressFill, { width: `${utilizationPct}%` }]}
            />
          </View>

          <View style={styles.budgetSplitRow}>
            <View>
              <Text style={styles.budgetStatLabel}>Spent</Text>
              <Text style={styles.budgetStatValue}>
                {formatInr(budget?.currentMonthSpentInr)}
              </Text>
            </View>
            <View style={styles.alignEnd}>
              <Text style={styles.budgetStatLabel}>Remaining</Text>
              <Text style={styles.budgetStatValueOlive}>
                {formatInr(budget?.remainingMonthlyBudgetInr)}
              </Text>
            </View>
          </View>

          {budget?.insufficientHistoryPrompt && !budget.userMonthlyBudgetInr ? (
            <Text style={styles.budgetHint}>
              {budget.insufficientHistoryPrompt}
            </Text>
          ) : null}

          {budgetEditorOpen ? (
            <View style={styles.budgetEditBox}>
              <View style={styles.flexOne}>
                <VybeTextInput
                  value={budgetDraft}
                  onChangeText={setBudgetDraft}
                  placeholder="Monthly budget (INR)"
                  keyboardType="numeric"
                  onClear={() => setBudgetDraft('')}
                  accessibilityLabel="Monthly shopping budget in INR"
                />
              </View>
              <VybeButton
                label="Save"
                variant="primary"
                size="compact"
                loading={busyAction === 'save-budget'}
                onPress={() => void handleSaveBudget()}
                accessibilityLabel="Save monthly budget"
              />
            </View>
          ) : null}

          <View style={styles.budgetFooterRow}>
            <Pressable
              onPress={() => {
                setShowManualForm(true);
                setLedgerSheetOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Add manual purchase"
            >
              <Text style={styles.inlineLink}>+ Manual Purchase</Text>
            </Pressable>
            <Pressable
              onPress={() => setLedgerSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="View purchase history and sources"
            >
              <Text style={styles.inlineLink}>
                Sources &amp; History ({overview?.purchases.length ?? 0})
              </Text>
            </Pressable>
          </View>
        </SectionCard>

        {/* D. RETAILER SHORTCUTS */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionEyebrow}>RETAILER SEARCH SHORTCUTS</Text>
          <View style={styles.retailerRow}>
            {RETAILER_SHORTCUTS.map((ret) => (
              <Pressable
                key={ret.key}
                style={({ pressed }) => [
                  styles.retailerTile,
                  pressed && styles.pressed,
                ]}
                onPress={() =>
                  void openExternalUrl(
                    ret.buildUrl(activeQueryForRetailers),
                    ret.name
                  )
                }
                accessibilityRole="button"
                accessibilityLabel={`Search ${activeQueryForRetailers} on ${ret.name}`}
              >
                <View style={styles.retailerBadgeCircle}>
                  <Text style={styles.retailerBadgeText}>{ret.badge}</Text>
                </View>
                <Text style={styles.retailerName} numberOfLines={1}>
                  {ret.name}
                </Text>
              </Pressable>
            ))}
            <Pressable
              style={({ pressed }) => [
                styles.retailerTile,
                pressed && styles.pressed,
              ]}
              onPress={() => setLedgerSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="More shopping sources"
            >
              <View style={styles.retailerBadgeCircleMuted}>
                <AppIcon name="grid" size={14} color={VybeColors.charcoal} />
              </View>
              <Text style={styles.retailerName} numberOfLines={1}>
                More
              </Text>
            </Pressable>
          </View>
        </View>

        {/* E. SALE & DEAL BANNER */}
        {overview?.roiSummary ? (
          <SectionCard
            variant="linen"
            padding={VybeSpacing.sm + 2}
            style={styles.roiCard}
          >
            <View style={styles.roiHeaderRow}>
              <Text style={styles.roiEyebrow}>WARDROBE VALUE (ROI)</Text>
              <Text style={styles.roiStatBadge}>
                {overview.roiSummary.utilizationRatePct !== null
                  ? `${overview.roiSummary.utilizationRatePct}% USED`
                  : 'NO ITEMS'}
              </Text>
            </View>
            <Text style={styles.roiMetaText}>
              {overview.roiSummary.wornItems}/{overview.roiSummary.totalItems}{' '}
              pieces worn ·{' '}
              {overview.roiSummary.averageCostPerWearInr !== null
                ? `Avg ₹${Math.round(overview.roiSummary.averageCostPerWearInr)}/wear`
                : 'Add prices to unlock avg cost/wear'}
            </Text>
          </SectionCard>
        ) : null}

        {overview?.pendingImports && overview.pendingImports.length > 0 ? (
          <SectionCard
            variant="elevated"
            padding={VybeSpacing.sm + 2}
            style={styles.roiCard}
          >
            <Text style={styles.roiEyebrow}>
              PENDING IMPORTS ({overview.pendingImports.length})
            </Text>
            {overview.pendingImports.slice(0, 3).map((pending) => (
              <View
                key={`${pending.purchaseId}-${pending.itemIndex}`}
                style={styles.pendingImportRow}
              >
                <View style={styles.pendingImportInfo}>
                  <Text style={styles.pendingImportTitle} numberOfLines={1}>
                    {pending.item.name}
                  </Text>
                  <Text style={styles.roiMetaText} numberOfLines={1}>
                    {pending.retailer} · Needs:{' '}
                    {pending.missingFields.join(', ')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    void vybeApi
                      .resolvePendingWardrobeImport(
                        pending.purchaseId,
                        pending.itemIndex,
                        { action: 'reject' }
                      )
                      .then(() => loadOverview())
                      .catch(() => {});
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Reject ${pending.item.name}`}
                >
                  <Text style={styles.deleteLink}>Dismiss</Text>
                </Pressable>
              </View>
            ))}
          </SectionCard>
        ) : null}

        <View style={styles.saleBanner}>
          <View style={styles.saleCopyCol}>
            <Text style={styles.saleEyebrow}>
              {maxVerifiedDiscountPct > 0
                ? 'VERIFIED DEALS'
                : 'WARDROBE-MATCHED DISCOVERY'}
            </Text>
            <Text style={styles.saleHeadline}>
              {maxVerifiedDiscountPct > 0
                ? `Verified Savings up to ${maxVerifiedDiscountPct}% Off`
                : 'Curated Pieces Within Your Budget'}
            </Text>
            <VybeButton
              label="Shop Deals"
              variant="secondary"
              size="compact"
              loading={busyAction === 'search-deals'}
              onPress={() => void handleSearchDeals()}
              style={styles.saleBtn}
              accessibilityLabel="Search verified deals"
            />
          </View>
          <Image
            source={BANNER_EDITORIAL_IMAGE}
            style={styles.saleImage}
            contentFit="cover"
            contentPosition="top"
          />
        </View>

        {/* F. RECOMMENDED FOR YOU */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Recommended for You</Text>
            <Pressable
              onPress={() => void handleSearchDeals()}
              accessibilityRole="button"
              accessibilityLabel="Refresh recommended products"
            >
              <Text style={styles.inlineLink}>See All</Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickCatsRow}
          >
            {CATEGORY_OPTIONS.map((cat) => {
              const active = dealCategory === cat;
              return (
                <Pressable
                  key={cat}
                  onPress={() => void handleSearchDeals(dealQuery, cat)}
                  style={[styles.catChip, active && styles.catChipActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.catChipText,
                      active && styles.catChipTextActive,
                    ]}
                  >
                    {cat}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {salesResponse?.providerMessage ? (
            <Text style={styles.providerNote}>{salesResponse.providerMessage}</Text>
          ) : null}

          {!salesResponse ? (
            <SectionCard variant="elevated" padding={VybeSpacing.md}>
              <Text style={styles.helperText}>
                Search above or tap Shop Deals to discover live wardrobe-matched products within your remaining budget.
              </Text>
            </SectionCard>
          ) : salesResponse.deals.length === 0 ? (
            <SectionCard variant="elevated" padding={VybeSpacing.md}>
              <Text style={styles.helperText}>
                No live products matched your current filter. Tap a retailer shortcut above to search directly.
              </Text>
            </SectionCard>
          ) : (
            <View style={styles.productsGrid}>
              {salesResponse.deals.map((deal, idx) => {
                const isBestVerified = deal.isVerifiedDiscount && idx === 0;
                return (
                  <Pressable
                    key={deal.id}
                    style={({ pressed }) => [
                      styles.productCard,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => void openExternalUrl(deal.url, deal.retailer)}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${deal.title}`}
                  >
                    <View style={styles.productImgBox}>
                      {deal.imageUrl ? (
                        <Image
                          source={{ uri: deal.imageUrl }}
                          style={styles.fillImage}
                          contentFit="cover"
                        />
                      ) : (
                        <View style={styles.imgFallback}>
                          <AppIcon
                            name="bag"
                            size={22}
                            color={VybeColors.mutedStone}
                          />
                        </View>
                      )}
                      {isBestVerified ? (
                        <View style={styles.bestDealTag}>
                          <Text style={styles.bestDealText}>BEST DEAL</Text>
                        </View>
                      ) : null}
                      {deal.isVerifiedDiscount && deal.discountPercent > 0 ? (
                        <View style={styles.discountTag}>
                          <Text style={styles.discountTagText}>
                            {deal.discountPercent}% OFF
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.productBody}>
                      <Text style={styles.productRetailer} numberOfLines={1}>
                        {deal.retailer}
                      </Text>
                      <Text style={styles.productTitle} numberOfLines={2}>
                        {deal.title}
                      </Text>
                      <View style={styles.priceRow}>
                        <Text style={styles.productPrice}>
                          {formatInr(deal.priceInr)}
                        </Text>
                        {deal.originalPriceInr ? (
                          <Text style={styles.productOldPrice}>
                            {formatInr(deal.originalPriceInr)}
                          </Text>
                        ) : null}
                      </View>
                      {deal.pairsWithSummary ? (
                        <Text style={styles.pairHint} numberOfLines={1}>
                          {deal.pairsWithSummary}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          {salesResponse && salesResponse.retailerSearchLinks.length > 0 ? (
            <View style={styles.fallbackLinksBox}>
              <Text style={styles.sectionEyebrow}>
                RETAILER SEARCH LINKS (NOT INDIVIDUAL PRODUCTS)
              </Text>
              <View style={styles.fallbackLinksRow}>
                {salesResponse.retailerSearchLinks.map((lnk) => (
                  <VybeButton
                    key={lnk.retailer}
                    label={lnk.label || lnk.retailer}
                    variant="secondary"
                    size="compact"
                    onPress={() => void openExternalUrl(lnk.url, lnk.retailer)}
                    accessibilityLabel={`Search ${salesResponse.query} on ${lnk.retailer}`}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Filter Bottom Sheet */}
      <BottomSheetModal
        visible={filterSheetOpen}
        eyebrow="SHOPPING FILTERS"
        title="Refine Product Discovery"
        onClose={() => setFilterSheetOpen(false)}
        footer={
          <VybeButton
            label="Apply & Search"
            variant="primary"
            onPress={() => {
              setFilterSheetOpen(false);
              void handleSearchDeals();
            }}
          />
        }
      >
        <Text style={styles.sheetLabel}>CATEGORY</Text>
        <ChipSelector
          options={CATEGORY_OPTIONS}
          selected={dealCategory}
          onSelect={setDealCategory}
        />
        <Text style={styles.sheetLabel}>DISCOUNT VERIFICATION</Text>
        <VybeButton
          label={
            onlyVerifiedDiscounts
              ? 'Verified Discounts Only: ON'
              : 'Verified Discounts Only: OFF'
          }
          variant={onlyVerifiedDiscounts ? 'olive' : 'secondary'}
          size="compact"
          onPress={() => setOnlyVerifiedDiscounts((prev) => !prev)}
        />
      </BottomSheetModal>

      {/* Sources, Manual Entry & Purchase History Sheet */}
      <BottomSheetModal
        visible={ledgerSheetOpen}
        eyebrow="SHOPPING"
        title="Sources & Purchase History"
        onClose={() => setLedgerSheetOpen(false)}
      >
        <Text style={styles.sheetLabel}>CONNECTED SOURCES</Text>
        {overview?.sources.map((src) => (
          <View key={src.sourceType} style={styles.sourceRow}>
            <View style={styles.flexOne}>
              <Text style={styles.sourceTitle}>{src.label}</Text>
              <Text style={styles.sourceSub}>
                {src.status.toUpperCase()} · {src.recordCount} records
              </Text>
            </View>
            {src.sourceType === 'gmail' ? (
              gmailSource?.status === 'connected' ? (
                <View style={styles.rowGapSm}>
                  <VybeButton
                    label="Sync"
                    variant="primary"
                    size="compact"
                    loading={busyAction === 'gmail-sync'}
                    onPress={() => void handleSyncGmail()}
                  />
                  <VybeButton
                    label="Disconnect"
                    variant="destructive"
                    size="compact"
                    onPress={() => void handleDisconnectGmail(false)}
                  />
                </View>
              ) : (
                <VybeButton
                  label={overview.gmailConfigured ? 'Connect' : 'Setup Info'}
                  variant="secondary"
                  size="compact"
                  loading={busyAction === 'gmail-connect'}
                  onPress={() => void handleConnectGmail()}
                />
              )
            ) : null}
          </View>
        ))}

        <View style={styles.manualHeaderRow}>
          <Text style={styles.sheetLabel}>MANUAL PURCHASE ENTRY</Text>
          <Pressable onPress={() => setShowManualForm((p) => !p)}>
            <Text style={styles.inlineLink}>
              {showManualForm ? 'Hide' : '+ Add Entry'}
            </Text>
          </Pressable>
        </View>

        {showManualForm ? (
          <View style={styles.manualFormStack}>
            <VybeTextInput
              value={manualRetailer}
              onChangeText={setManualRetailer}
              placeholder="Retailer (e.g. Zara, Myntra)"
              onClear={() => setManualRetailer('')}
              accessibilityLabel="Manual purchase retailer"
            />
            <VybeTextInput
              value={manualItemName}
              onChangeText={setManualItemName}
              placeholder="Item name (e.g. Navy Linen Shirt)"
              onClear={() => setManualItemName('')}
              accessibilityLabel="Manual purchase item name"
            />
            <VybeTextInput
              value={manualAmount}
              onChangeText={setManualAmount}
              placeholder="Total paid (INR)"
              keyboardType="numeric"
              onClear={() => setManualAmount('')}
              accessibilityLabel="Manual purchase amount in INR"
            />
            <ChipSelector
              options={CATEGORY_OPTIONS}
              selected={manualCategory}
              onSelect={setManualCategory}
            />
            <VybeButton
              label="Save Manual Purchase"
              variant="primary"
              loading={busyAction === 'manual-add'}
              onPress={() => void handleAddManualPurchase()}
            />
          </View>
        ) : null}

        <Text style={styles.sheetLabel}>
          PURCHASE HISTORY ({overview?.purchases.length ?? 0})
        </Text>
        {(overview?.purchases || []).slice(0, 10).map((rec) => (
          <View key={rec._id} style={styles.historyItemRow}>
            <View style={styles.flexOne}>
              <Text style={styles.sourceTitle}>{rec.retailer}</Text>
              <Text style={styles.sourceSub}>
                {rec.items?.[0]?.name || 'Order'} · {rec.status}
              </Text>
            </View>
            <View style={styles.alignEnd}>
              <Text style={styles.productPrice}>
                {rec.currency === 'INR'
                  ? formatInr(rec.netAmount)
                  : `${rec.currency} ${rec.netAmount}`}
              </Text>
              <Pressable onPress={() => void handleDeletePurchase(rec._id)}>
                <Text style={styles.deleteLink}>Delete</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </BottomSheetModal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  alignEnd: { alignItems: 'flex-end' },
  pressed: { opacity: 0.86 },
  scrollContent: {
    paddingBottom: VybeSpacing.xxl,
    gap: VybeSpacing.md,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: VybeSpacing.xs,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    flexDirection: 'row',
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    overflow: 'hidden',
    minHeight: 132,
  },
  heroCopy: {
    flex: 1.35,
    padding: VybeSpacing.md,
    justifyContent: 'center',
    gap: 4,
  },
  heroEyebrow: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    letterSpacing: 1.4,
    color: VybeColors.atelierOlive,
  },
  heroTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 22,
    lineHeight: 26,
    color: VybeColors.ink,
  },
  heroSubtitle: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12.5,
    color: VybeColors.mutedStone,
  },
  heroImage: {
    flex: 0.9,
    minHeight: 132,
    backgroundColor: VybeColors.canvas,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  searchInputWrap: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    minHeight: 46,
    borderColor: VybeColors.hairline,
  },
  filterBtn: {
    width: 46,
    height: 46,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtnActive: {
    backgroundColor: VybeColors.atelierOlive,
    borderColor: VybeColors.atelierOlive,
  },
  sectionEyebrow: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    letterSpacing: 1.3,
    color: VybeColors.mutedStone,
  },
  budgetHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  budgetMainValue: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 26,
    color: VybeColors.ink,
    marginTop: 2,
  },
  budgetHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  momBadge: {
    backgroundColor: VybeColors.sageMist,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: VybeRadii.xs,
  },
  momBadgeText: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    color: VybeColors.atelierOlive,
  },
  textActionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  textActionLabel: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  progressTrack: {
    height: 6,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.linen,
    overflow: 'hidden',
    marginVertical: VybeSpacing.sm,
  },
  progressFill: {
    height: '100%',
    backgroundColor: VybeColors.atelierOlive,
    borderRadius: VybeRadii.pill,
  },
  budgetSplitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  budgetStatLabel: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 11,
    color: VybeColors.mutedStone,
  },
  budgetStatValue: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    color: VybeColors.ink,
  },
  budgetStatValueOlive: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    color: VybeColors.atelierOlive,
  },
  budgetHint: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 11.5,
    color: VybeColors.mutedStone,
    marginTop: VybeSpacing.xs,
  },
  budgetEditBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.sm,
  },
  budgetFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: VybeSpacing.sm,
    paddingTop: VybeSpacing.xs + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  inlineLink: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  sectionBlock: {
    gap: VybeSpacing.xs + 2,
  },
  retailerRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
  },
  retailerTile: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    paddingVertical: VybeSpacing.sm,
    gap: 5,
  },
  retailerBadgeCircle: {
    width: 34,
    height: 34,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.charcoal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retailerBadgeCircleMuted: {
    width: 34,
    height: 34,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvasWarm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retailerBadgeText: {
    ...VybeTypeScale.telemetry,
    fontSize: 10.5,
    color: VybeColors.white,
  },
  retailerName: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.ink,
  },
  saleBanner: {
    flexDirection: 'row',
    backgroundColor: VybeColors.atelierOlive,
    borderRadius: VybeRadii.md,
    overflow: 'hidden',
    minHeight: 124,
  },
  saleCopyCol: {
    flex: 1.4,
    padding: VybeSpacing.md,
    justifyContent: 'center',
    gap: 6,
  },
  saleEyebrow: {
    ...VybeTypeScale.telemetry,
    fontSize: 9,
    letterSpacing: 1.3,
    color: VybeColors.champagne,
  },
  saleHeadline: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 19,
    lineHeight: 23,
    color: VybeColors.white,
  },
  saleBtn: {
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  saleImage: {
    flex: 0.85,
    minHeight: 124,
    backgroundColor: VybeColors.charcoal,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 20,
    color: VybeColors.ink,
  },
  quickCatsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 2,
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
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
    color: VybeColors.white,
  },
  providerNote: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  helperText: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 13,
    lineHeight: 18,
    color: VybeColors.charcoal,
  },
  productsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: VybeSpacing.sm + 2,
  },
  productCard: {
    width: '48.6%',
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    overflow: 'hidden',
  },
  productImgBox: {
    width: '100%',
    aspectRatio: 3 / 4,
    backgroundColor: VybeColors.canvas,
    position: 'relative',
  },
  fillImage: {
    width: '100%',
    height: '100%',
  },
  imgFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bestDealTag: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: VybeColors.atelierOlive,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: VybeRadii.xs,
  },
  bestDealText: {
    ...VybeTypeScale.telemetry,
    fontSize: 8.5,
    color: VybeColors.white,
  },
  discountTag: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: VybeAlpha.obsidianOverlay82,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: VybeRadii.xs,
  },
  discountTagText: {
    ...VybeTypeScale.telemetry,
    fontSize: 8.5,
    color: VybeColors.white,
  },
  productBody: {
    padding: 8,
    gap: 2,
  },
  productRetailer: {
    ...VybeTypeScale.telemetry,
    fontSize: 9,
    color: VybeColors.mutedStone,
  },
  productTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    lineHeight: 16,
    color: VybeColors.ink,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  productPrice: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    color: VybeColors.ink,
  },
  productOldPrice: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 11,
    color: VybeColors.mutedStone,
    textDecorationLine: 'line-through',
  },
  pairHint: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 10.5,
    color: VybeColors.atelierOlive,
  },
  fallbackLinksBox: {
    marginTop: VybeSpacing.xs,
    gap: VybeSpacing.xs,
  },
  fallbackLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
  },
  sheetLabel: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    letterSpacing: 1.2,
    color: VybeColors.mutedStone,
    marginTop: VybeSpacing.sm,
    marginBottom: VybeSpacing.xs,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  sourceTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13.5,
    color: VybeColors.ink,
  },
  sourceSub: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 11.5,
    color: VybeColors.mutedStone,
  },
  rowGapSm: {
    flexDirection: 'row',
    gap: 6,
  },
  manualHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: VybeSpacing.sm,
  },
  manualFormStack: {
    gap: VybeSpacing.xs + 2,
    paddingVertical: VybeSpacing.xs,
  },
  historyItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  deleteLink: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11.5,
    color: VybeColors.error,
  },
  roiCard: {
    marginHorizontal: VybeSpacing.md,
    marginBottom: VybeSpacing.sm + 2,
    gap: 4,
  },
  roiHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  roiEyebrow: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.1,
    color: VybeColors.slateInk,
  },
  roiStatBadge: {
    fontFamily: VybeFonts.monoSemiBold,
    fontSize: 11,
    color: VybeColors.atelierOlive,
  },
  roiMetaText: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.slateInk,
  },
  pendingImportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  pendingImportInfo: {
    flex: 1,
    gap: 2,
  },
  pendingImportTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.ink,
  },
});
