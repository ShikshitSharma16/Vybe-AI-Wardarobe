import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { VybeTheme } from '@/constants/vybe';

type ChipSelectorProps = {
  options: readonly string[];
  selected: string | string[];
  onSelect: (value: string) => void;
  scrollable?: boolean;
};

export function ChipSelector({
  options,
  selected,
  onSelect,
  scrollable = false,
}: ChipSelectorProps) {
  const isSelected = (option: string) =>
    Array.isArray(selected)
      ? selected.some((s) => s.toLowerCase() === option.toLowerCase())
      : selected.toLowerCase() === option.toLowerCase();

  const chips = options.map((option) => {
    const active = isSelected(option);
    return (
      <Pressable
        key={option}
        onPress={() => onSelect(option)}
        style={({ pressed }) => [
          styles.chip,
          active && styles.chipActive,
          pressed && styles.chipPressed,
        ]}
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
        contentContainerStyle={styles.scrollRow}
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
    gap: 8,
    paddingVertical: 2,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: VybeTheme.surface,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  chipActive: {
    backgroundColor: VybeTheme.olivePrimary,
    borderColor: VybeTheme.olivePrimary,
  },
  chipPressed: {
    opacity: 0.8,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: VybeTheme.inkSecondary,
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
});

