import { Image, StyleSheet, Text, View } from 'react-native';

import {
  VYBE_BRAND,
  VybeColors,
  VybeFontFallbacks,
  VybeFonts,
  VybeSpacing,
} from '@/constants/vybe';

const MARK_LIGHT = require('../../../assets/images/vybe-mark-light.png');
const MARK_DARK = require('../../../assets/images/vybe-mark-dark.png');

type VybeBrandMarkProps = {
  tone?: 'light' | 'dark';
  size?: 'compact' | 'masthead' | 'hero';
  showTagline?: boolean;
  showWordmark?: boolean;
  fontsReady?: boolean;
};

const SYMBOL_SIZES = {
  compact: 28,
  masthead: 36,
  hero: 76,
} as const;

/**
 * Isolated VYBE brand lockup component displaying the approved
 * Concept B3 Final Refined (Hanger Monogram) with light/dark variants,
 * serif VYBE wordmark, and "Simple. Stylish. Smart." tagline.
 */
export function VybeBrandMark({
  tone = 'light',
  size = 'masthead',
  showTagline = true,
  showWordmark = true,
  fontsReady = true,
}: VybeBrandMarkProps) {
  const isDarkSurface = tone === 'dark';
  const wordColor = isDarkSurface ? VybeColors.canvas : VybeColors.ink;
  const tagColor = isDarkSurface ? VybeColors.champagne : VybeColors.mutedSage;
  const markSource = isDarkSurface ? MARK_DARK : MARK_LIGHT;
  const symbolSize = SYMBOL_SIZES[size];

  const fontSize = size === 'hero' ? 40 : size === 'compact' ? 22 : 28;
  const letterSpacing = size === 'hero' ? 8 : size === 'compact' ? 3.5 : 5;
  const accessibleLabel = showTagline
    ? `${VYBE_BRAND.name}. ${VYBE_BRAND.tagline}`
    : VYBE_BRAND.name;

  if (size === 'hero') {
    return (
      <View
        accessible
        accessibilityRole={showWordmark ? 'header' : 'image'}
        accessibilityLabel={accessibleLabel}
        style={styles.heroWrap}
      >
        <Image
          source={markSource}
          style={{ width: symbolSize, height: symbolSize }}
          resizeMode="contain"
          fadeDuration={0}
          accessibilityIgnoresInvertColors
        />

        {showWordmark ? (
          <Text
            maxFontSizeMultiplier={1.2}
            style={[
              styles.wordmark,
              styles.heroWordmarkGap,
              {
                fontFamily: fontsReady
                  ? VybeFonts.serifBold
                  : VybeFontFallbacks.serif,
                fontSize,
                lineHeight: fontSize + 5,
                letterSpacing,
                color: wordColor,
              },
            ]}
          >
            {VYBE_BRAND.name}
          </Text>
        ) : null}

        {showWordmark && showTagline ? <View style={styles.heroRule} /> : null}

        {showTagline ? (
          <Text
            maxFontSizeMultiplier={1.25}
            style={[
              styles.tagline,
              styles.heroTagline,
              {
                fontFamily: fontsReady
                  ? VybeFonts.sansMedium
                  : VybeFontFallbacks.sans,
                color: tagColor,
              },
            ]}
          >
            {VYBE_BRAND.tagline}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View
      accessible
      accessibilityRole={showWordmark ? 'header' : 'image'}
      accessibilityLabel={accessibleLabel}
      style={styles.inlineRow}
    >
      <Image
        source={markSource}
        style={{ width: symbolSize, height: symbolSize }}
        resizeMode="contain"
        fadeDuration={0}
        accessibilityIgnoresInvertColors
      />

      {showWordmark || showTagline ? (
        <View style={styles.inlineTextCol}>
          {showWordmark ? (
            <Text
              maxFontSizeMultiplier={1.2}
              style={[
                styles.wordmark,
                {
                  fontFamily: fontsReady
                    ? VybeFonts.serifBold
                    : VybeFontFallbacks.serif,
                  fontSize,
                  lineHeight: fontSize + 4,
                  letterSpacing,
                  color: wordColor,
                },
              ]}
            >
              {VYBE_BRAND.name}
            </Text>
          ) : null}

          {showTagline ? (
            <Text
              maxFontSizeMultiplier={1.25}
              style={[
                styles.tagline,
                {
                  fontFamily: fontsReady
                    ? VybeFonts.sansMedium
                    : VybeFontFallbacks.sans,
                  color: tagColor,
                },
              ]}
            >
              {VYBE_BRAND.tagline}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs + 2,
    flexShrink: 1,
  },
  inlineTextCol: {
    alignItems: 'flex-start',
    flexShrink: 1,
  },
  heroWrap: {
    alignItems: 'center',
  },
  wordmark: {
    includeFontPadding: false,
  },
  heroWordmarkGap: {
    marginTop: VybeSpacing.sm,
  },
  heroRule: {
    width: 44,
    height: 1.5,
    backgroundColor: VybeColors.softGold,
    marginVertical: VybeSpacing.sm,
  },
  tagline: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.35,
    marginTop: 1,
  },
  heroTagline: {
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: 1.2,
    marginTop: 2,
  },
});
