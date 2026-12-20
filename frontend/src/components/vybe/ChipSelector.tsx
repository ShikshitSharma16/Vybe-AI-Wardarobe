import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
} from '@/constants/vybe';

type ChipSelectorProps = {
  options: readonly string[];
  selected: string | string[];
  onSelect: (value: string) => void;
  scrollable?: boolean;
  variant?: 'pill' | 'underline';
};

export function ChipSelector({
  options,
  selected,
  onSelect,
  scrollable = false,
  variant = 'pill',
}: ChipSelectorProps) {
  const isSelected = (option: string) =>
    Array.isArray(selected)
      ? selected.some((s) => s.toLowerCase() === option.toLowerCase())
      : selected.toLowerCase() === option.toLowerCase();

  const chips = options.map((option) => {
    const active = isSelected(option);

    if (variant === 'underline') {
      return (
        <Pressable
          key={option}
          onPress={() => onSelect(option)}
          style={({ pressed }) => [
            styles.tabItem,
            active && styles.tabItemActive,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
        >
          <Text style={[styles.tabText, active && styles.tabTextActive]}>
            {option}
          </Text>
          {active ? <View style={styles.tabIndicator} /> : null}
        </Pressable>
      );
    }

    return (
      <Pressable
        key={option}
        onPress={() => onSelect(option)}
        hitSlop={2}
        style={({ pressed }) => [
          styles.chip,
          active && styles.chipActive,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
      >
        <Text style={[styles.chipText, active && styles.chipTextActive]}>
          {option}
        </Text>
      </Pressable>
    );
  });

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={
          variant === 'underline' ? styles.underlineRow : styles.scrollRow
        }
      >
        {chips}
      </ScrollView>
    );
  }

  return <View style={styles.wrapRow}>{chips}</View>;
}

const styles = StyleSheet.create({
  scrollRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    paddingVertical: 2,
    paddingRight: VybeSpacing.lg,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
  },
  underlineRow: {
    flexDirection: 'row',
    gap: VybeSpacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
    paddingRight: VybeSpacing.lg,
  },
  chip: {
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  chipActive: {
    backgroundColor: VybeColors.obsidian,
    borderColor: VybeColors.obsidian,
  },
  pressed: {
    opacity: 0.84,
    transform: [{ scale: 0.97 }],
  },
  chipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12.5,
    color: VybeColors.slateInk,
  },
  chipTextActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.canvas,
  },
  tabItem: {
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    paddingVertical: VybeSpacing.xs,
    position: 'relative',
  },
  tabItemActive: {},
  tabText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 13,
    color: VybeColors.mutedStone,
  },
  tabTextActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.ink,
  },
  tabIndicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
  },
});
