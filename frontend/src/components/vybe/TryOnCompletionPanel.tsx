import { Image } from 'expo-image';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  GARMENT_COLOR_SWATCHES,
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import type {
  OutfitItemSlot,
  TryOnEvaluateResponse,
  TryOnEvaluatedItem,
} from '@/types/vybe';
import { normalizeDisplayTypos } from '@/utils/assistantPresentation';
import { getShoppingItemLookupKey } from '@/utils/shopping';
import { resolveGarmentCatalogueDisplay } from '@/utils/cataloguePresentation';
import { AppIcon } from './AppIcon';
import { ShoppingMissingItemRow } from './ShoppingMissingItemRow';

type TryOnCompletionPanelProps = {
  evaluation: TryOnEvaluateResponse | null;
  evaluating: boolean;
  outfitKey: string;
  occasion: string;
  onAddGarment: (garmentId: string) => void;
  onRemoveGarment: (garmentId: string) => void;
};

/**
 * Myntra-inspired Outfit Completion & Shopping Panel backed by VYBE's
 * authoritative Tasks 21E-21F completeness logic and SerpApi product search.
 */
export function TryOnCompletionPanel({
  evaluation,
  evaluating,
  outfitKey,
  occasion,
  onAddGarment,
  onRemoveGarment,
}: TryOnCompletionPanelProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  if (evaluating && !evaluation) {
    return (
      <View style={styles.loadingCard}>
        <ActivityIndicator size="small" color={VybeColors.atelierOlive} />
        <Text style={styles.loadingText}>Evaluating outfit completeness…</Text>
      </View>
    );
  }

  if (!evaluation) {
    return null;
  }

  const {
    selectedItems,
    availableAlternatives,
    missingEssentials,
    optionalAdditions,
    purchaseStatus,
    weather,
  } = evaluation;

  const pairedOutfitItems: OutfitItemSlot[] = selectedItems.map((item) => ({
    slot: item.slot,
    garment: item.garment,
  }));

  const renderWardrobeThumb = (
    item: TryOnEvaluatedItem,
    actionLabel: string,
    onAction: () => void,
    isDestructive = false,
    disabled = false
  ) => {
    const uri = resolveGarmentCatalogueDisplay(item.garment, false).displayUri;
    const key = `${item.garment._id}-${uri}`;
    const broken = !uri || Boolean(failedImages[key]);
    const swatch = GARMENT_COLOR_SWATCHES[item.garment.color] || null;

    return (
      <View key={item.garment._id} style={styles.itemRow}>
        <View style={styles.thumbFrame}>
          {broken ? (
            <View style={styles.thumbFallback}>
              <AppIcon
                name="hanger"
                size={18}
                color={VybeColors.champagneBronze}
              />
            </View>
          ) : (
            <Image
              source={{ uri }}
              style={styles.thumbImg}
              contentFit="contain"
              transition={150}
              cachePolicy="memory-disk"
              onError={() =>
                setFailedImages((prev) => ({ ...prev, [key]: true }))
              }
            />
          )}
        </View>

        <View style={styles.itemBody}>
          <View style={styles.itemHeaderLine}>
            <Text style={styles.itemCategory} numberOfLines={1}>
              {item.garment.category.toUpperCase()}
            </Text>
            <View style={styles.ownedTag}>
              <Text style={styles.ownedTagText}>OWNED</Text>
            </View>
            {!item.supportedForTryOn ? (
              <View style={styles.unsupportedTag}>
                <Text style={styles.unsupportedTagText}>DISPLAY ONLY</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.itemName} numberOfLines={1}>
            {normalizeDisplayTypos(item.garment.name)}
          </Text>

          <View style={styles.swatchRow}>
            {swatch ? (
              <View style={[styles.colorDot, { backgroundColor: swatch }]} />
            ) : null}
            <Text style={styles.itemColor} numberOfLines={1}>
              {item.garment.color}
            </Text>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [
            isDestructive ? styles.removeActionBtn : styles.addActionBtn,
            disabled && styles.disabledBtn,
            pressed && !disabled && styles.pressed,
          ]}
          disabled={disabled}
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={`${actionLabel} ${item.garment.name}`}
        >
          <Text
            style={
              isDestructive ? styles.removeActionText : styles.addActionText
            }
          >
            {actionLabel}
          </Text>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={styles.panelRoot}>
      {/* Compact Completeness & Weather Telemetry Bar */}
      <View style={styles.statusSummaryBar}>
        <View style={styles.statusLeft}>
          <AppIcon
            name={
              purchaseStatus.status === 'covered'
                ? 'checkmark.circle'
                : 'layers'
            }
            size={15}
            color={VybeColors.atelierOlive}
            active
          />
          <Text style={styles.statusHeadline} numberOfLines={1}>
            {purchaseStatus.status === 'covered'
              ? 'NO ADDITIONAL PURCHASE NEEDED'
              : purchaseStatus.status === 'required_missing'
                ? `${missingEssentials.length} MISSING ESSENTIAL${
                    missingEssentials.length === 1 ? '' : 'S'
                  }`
                : 'CORE OUTFIT COVERED'}
          </Text>
        </View>

        {weather?.ok && Number.isFinite(weather.temperatureC) ? (
          <View style={styles.weatherPill}>
            <AppIcon
              name="cloud"
              size={12}
              color={VybeColors.champagneBronze}
            />
            <Text style={styles.weatherPillText}>
              {Math.round(weather.temperatureC)}°C
            </Text>
          </View>
        ) : null}
      </View>

      {evaluating ? (
        <View style={styles.inlineSyncRow}>
          <ActivityIndicator size="small" color={VybeColors.champagneBronze} />
          <Text style={styles.inlineSyncText}>Updating completeness…</Text>
        </View>
      ) : null}

      {/* Section A — In This Look */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionEyebrow}>A · IN THIS LOOK</Text>
          <Text style={styles.sectionCount}>{selectedItems.length}</Text>
        </View>
        <View style={styles.itemsList}>
          {selectedItems.map((item) =>
            renderWardrobeThumb(
              item,
              'Remove',
              () => onRemoveGarment(item.garment._id),
              true,
              selectedItems.length <= 1 || evaluating
            )
          )}
        </View>
      </View>

      {/* Section B — Available in Your Wardrobe */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionEyebrow}>
            B · AVAILABLE IN YOUR WARDROBE
          </Text>
          <Text style={styles.sectionCount}>
            {availableAlternatives.length}
          </Text>
        </View>
        {availableAlternatives.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.altScrollRow}
          >
            {availableAlternatives.slice(0, 12).map((item) => {
              const uri = resolveGarmentCatalogueDisplay(item.garment, false).displayUri;
              const key = `avail-${item.garment._id}-${uri}`;
              const broken = !uri || Boolean(failedImages[key]);
              return (
                <Pressable
                  key={item.garment._id}
                  style={({ pressed }) => [
                    styles.availTile,
                    pressed && styles.pressed,
                  ]}
                  disabled={evaluating}
                  onPress={() => onAddGarment(item.garment._id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${item.garment.name} to look`}
                >
                  <View style={styles.availThumb}>
                    {broken ? (
                      <View style={styles.thumbFallback}>
                        <AppIcon
                          name="hanger"
                          size={18}
                          color={VybeColors.champagneBronze}
                        />
                      </View>
                    ) : (
                      <Image
                        source={{ uri }}
                        style={styles.thumbImg}
                        contentFit="contain"
                        transition={150}
                        cachePolicy="memory-disk"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [key]: true }))
                        }
                      />
                    )}
                    <View style={styles.plusBadge}>
                      <AppIcon name="add" size={12} color={VybeColors.white} />
                    </View>
                  </View>
                  <Text style={styles.availName} numberOfLines={1}>
                    {normalizeDisplayTypos(item.garment.name)}
                  </Text>
                  <Text style={styles.availCat} numberOfLines={1}>
                    {item.garment.category}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <Text style={styles.emptyLine}>
            All owned wardrobe items are already in this look.
          </Text>
        )}
      </View>

      {/* Section C — Missing Essentials (Authoritative SerpApi Shopping) */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionEyebrow}>C · MISSING ESSENTIALS</Text>
          <View
            style={[
              styles.countBadge,
              missingEssentials.length > 0 && styles.countBadgeWarn,
            ]}
          >
            <Text
              style={[
                styles.countBadgeText,
                missingEssentials.length > 0 && styles.countBadgeWarnText,
              ]}
            >
              {missingEssentials.length}
            </Text>
          </View>
        </View>
        {missingEssentials.length > 0 ? (
          <View style={styles.shoppingBox}>
            {missingEssentials.map((missing, idx) => (
              <ShoppingMissingItemRow
                key={getShoppingItemLookupKey({
                  outfitKey,
                  slot: missing.slot,
                  label: missing.label,
                  occasion,
                  index: idx,
                })}
                missing={missing}
                occasion={occasion}
                outfitKey={outfitKey}
                outfitItems={pairedOutfitItems}
                showDivider={idx > 0}
              />
            ))}
          </View>
        ) : (
          <View style={styles.coveredStrip}>
            <AppIcon
              name="checkmark.circle"
              size={14}
              color={VybeColors.success}
              active
            />
            <Text style={styles.coveredText}>
              Essential categories covered for this look.
            </Text>
          </View>
        )}
      </View>

      {/* Section D — Optional Additions (Strictly Separate from Essentials) */}
      <View style={styles.sectionBlockLast}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionEyebrow}>D · OPTIONAL ADDITIONS</Text>
          <Text style={styles.sectionCount}>{optionalAdditions.length}</Text>
        </View>
        {optionalAdditions.length > 0 ? (
          <View style={styles.shoppingBox}>
            {optionalAdditions.map((missing, idx) => (
              <ShoppingMissingItemRow
                key={getShoppingItemLookupKey({
                  outfitKey: `${outfitKey}::opt`,
                  slot: missing.slot,
                  label: missing.label,
                  occasion,
                  index: idx,
                })}
                missing={missing}
                occasion={occasion}
                outfitKey={`${outfitKey}::opt`}
                outfitItems={pairedOutfitItems}
                showDivider={idx > 0}
              />
            ))}
          </View>
        ) : (
          <Text style={styles.emptyLine}>
            No optional accessories flagged right now.
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panelRoot: {
    gap: VybeSpacing.md,
  },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.md,
  },
  loadingText: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
  },
  statusSummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.md,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.sm,
  },
  statusLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusHeadline: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    letterSpacing: 0.2,
    color: VybeColors.atelierOlive,
    flex: 1,
  },
  weatherPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.xs,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  weatherPillText: {
    ...VybeTypeScale.telemetry,
    fontSize: 12,
    color: VybeColors.ink,
  },
  inlineSyncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlineSyncText: {
    ...VybeTypeScale.caption,
    color: VybeColors.champagneBronze,
  },
  sectionBlock: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    padding: VybeSpacing.md,
    gap: VybeSpacing.sm,
  },
  sectionBlockLast: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    padding: VybeSpacing.md,
    gap: VybeSpacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionEyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.atelierOlive,
    letterSpacing: 0.3,
  },
  sectionCount: {
    ...VybeTypeScale.telemetry,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  countBadge: {
    minWidth: 22,
    height: 20,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.linen,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  countBadgeWarn: {
    backgroundColor: VybeColors.warningBg,
  },
  countBadgeText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.slateInk,
  },
  countBadgeWarnText: {
    color: VybeColors.warning,
  },
  itemsList: {
    gap: VybeSpacing.xs,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xxs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
    paddingTop: VybeSpacing.xs,
  },
  thumbFrame: {
    width: 54,
    height: 68,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.linen,
    padding: 3,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  thumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  itemBody: {
    flex: 1,
    gap: 2,
  },
  itemHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  itemCategory: {
    ...VybeTypeScale.eyebrow,
    fontSize: 12,
    color: VybeColors.champagneBronze,
  },
  ownedTag: {
    backgroundColor: VybeColors.successBg,
    borderRadius: VybeRadii.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  ownedTagText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    color: VybeColors.success,
  },
  unsupportedTag: {
    backgroundColor: VybeColors.warningBg,
    borderRadius: VybeRadii.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  unsupportedTagText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    color: VybeColors.warning,
  },
  itemName: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    color: VybeColors.ink,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  colorDot: {
    width: 7,
    height: 7,
    borderRadius: VybeRadii.pill,
  },
  itemColor: {
    ...VybeTypeScale.caption,
    fontSize: 12,
    color: VybeColors.mutedStone,
    textTransform: 'capitalize',
  },
  addActionBtn: {
    minHeight: VybeLayout.touchTargetMin,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.obsidian,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addActionText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.white,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  removeActionBtn: {
    minHeight: VybeLayout.touchTargetMin,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeActionText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.slateInk,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  altScrollRow: {
    gap: VybeSpacing.xs,
    paddingRight: VybeSpacing.md,
  },
  availTile: {
    width: 88,
  },
  availThumb: {
    width: 88,
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.md,
    backgroundColor: VybeColors.linen,
    padding: 4,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  plusBadge: {
    position: 'absolute',
    bottom: 5,
    right: 5,
    width: 22,
    height: 22,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
  },
  availName: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.ink,
    marginTop: 4,
  },
  availCat: {
    ...VybeTypeScale.eyebrow,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  shoppingBox: {
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.sm,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  coveredStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: VybeSpacing.xs,
  },
  coveredText: {
    ...VybeTypeScale.caption,
    color: VybeColors.success,
  },
  emptyLine: {
    ...VybeTypeScale.caption,
    color: VybeColors.mutedStone,
  },
  disabledBtn: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.84,
    transform: [{ scale: VybeMotion.pressScale }],
  },
});
