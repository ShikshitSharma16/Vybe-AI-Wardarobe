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
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { WeatherContextSummary } from '@/types/vybe';
import { formatWeatherBannerSummary } from '@/utils/weatherLocation';
import { AppIcon } from './AppIcon';
import { SectionCard } from './SectionCard';
import { VybeButton } from './VybeButton';
import { VybeTextInput } from './VybeTextInput';

type WeatherContextStripProps = {
  weatherContext: WeatherContextSummary | null;
  weatherLoading: boolean;
  weatherStatusNote: string | null;
  weatherLocationInput: string;
  attributionText: string;
  onLocationInputChange: (value: string) => void;
  onDetectGps: () => void;
  onRefreshWeather: () => void;
  onApplyManualCity: () => void;
};

/**
 * Refined climate context card displaying active city, hourly thermal pills,
 * GPS/refresh actions, and progressive manual city fallback.
 */
export function WeatherContextStrip({
  weatherContext,
  weatherLoading,
  weatherStatusNote,
  weatherLocationInput,
  attributionText,
  onLocationInputChange,
  onDetectGps,
  onRefreshWeather,
  onApplyManualCity,
}: WeatherContextStripProps) {
  const [cityEditorOpen, setCityEditorOpen] = useState(false);

  return (
    <SectionCard variant="elevated" padding={VybeSpacing.md} style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.iconCircle}>
          <AppIcon
            name="cloud"
            size={18}
            color={VybeColors.champagneBronze}
            active
          />
        </View>
        <View style={styles.summaryBlock}>
          <Text style={styles.eyebrow}>LIVE WEATHER CONTEXT</Text>
          <Text style={styles.title} numberOfLines={2}>
            {weatherContext
              ? `${weatherContext.location.label} · ${formatWeatherBannerSummary(
                  weatherContext
                )}`
              : 'Location needed for live forecast'}
          </Text>
        </View>

        <View style={styles.actionsRow}>
          <Pressable
            style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
            onPress={onDetectGps}
            accessibilityRole="button"
            accessibilityLabel="Detect current GPS city"
          >
            <AppIcon name="location" size={13} color={VybeColors.atelierOlive} />
            <Text style={styles.actionText}>
              {weatherLoading ? '...' : 'GPS'}
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            onPress={onRefreshWeather}
            accessibilityRole="button"
            accessibilityLabel="Refresh live weather"
          >
            {weatherLoading ? (
              <ActivityIndicator size="small" color={VybeColors.atelierOlive} />
            ) : (
              <AppIcon
                name="refresh"
                size={15}
                color={VybeColors.atelierOlive}
              />
            )}
          </Pressable>
        </View>
      </View>

      {weatherContext?.hourlySummary && weatherContext.hourlySummary.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.hourlyRow}
        >
          {weatherContext.hourlySummary.map((p) => {
            const labelLower = (p.conditionLabel || p.period || '').toLowerCase();
            const periodIcon =
              (p.precipProbPct ?? 0) >= 40 || labelLower.includes('rain')
                ? 'rainy'
                : labelLower.includes('clear') || labelLower.includes('sun')
                  ? 'sunny'
                  : 'cloud';
            return (
              <View key={p.period} style={styles.hourlyPill}>
                <AppIcon
                  name={periodIcon}
                  size={12}
                  color={VybeColors.champagneBronze}
                />
                <Text style={styles.hourlyPeriod}>{p.period}</Text>
                <Text style={styles.hourlyTemp}>
                  {Math.round(p.feelsLikeC ?? p.temperatureC ?? 0)}°C
                </Text>
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      {weatherStatusNote ? (
        <Text style={styles.statusNote}>{weatherStatusNote}</Text>
      ) : null}

      <View style={styles.footerRow}>
        <Text style={styles.attributionText} numberOfLines={1}>
          {attributionText}
        </Text>
        <Pressable
          onPress={() => setCityEditorOpen((prev) => !prev)}
          style={styles.editCityBtn}
          accessibilityRole="button"
          accessibilityLabel={
            cityEditorOpen ? 'Hide city selector' : 'Change weather city'
          }
        >
          <Text style={styles.editCityLink}>
            {cityEditorOpen ? 'Done' : 'Change City'}
          </Text>
        </Pressable>
      </View>

      {cityEditorOpen || !weatherContext ? (
        <View style={styles.cityRow}>
          <VybeTextInput
            containerStyle={styles.cityInputContainer}
            value={weatherLocationInput}
            onChangeText={onLocationInputChange}
            onClear={
              weatherLocationInput ? () => onLocationInputChange('') : undefined
            }
            placeholder="City fallback (e.g. Bengaluru, London)"
            accessibilityLabel="Weather city fallback"
          />
          <VybeButton
            label="Apply"
            variant="primary"
            size="compact"
            onPress={() => {
              onApplyManualCity();
              setCityEditorOpen(false);
            }}
            accessibilityLabel="Check city weather"
          />
        </View>
      ) : null}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: VybeSpacing.md,
  },
  pressed: {
    opacity: 0.85,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.champagneSoft,
    borderWidth: 1,
    borderColor: VybeColors.champagne,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryBlock: {
    flex: 1,
  },
  eyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
    letterSpacing: 1.1,
  },
  title: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: VybeColors.ink,
    marginTop: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionPill: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.sageMist,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
  },
  actionText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  iconBtn: {
    width: VybeLayout.touchTargetMin,
    height: VybeLayout.touchTargetMin,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourlyRow: {
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.sm,
  },
  hourlyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 5,
  },
  hourlyPeriod: {
    ...VybeTypeScale.caption,
    fontSize: 11,
    color: VybeColors.slateInk,
  },
  hourlyTemp: {
    ...VybeTypeScale.telemetry,
    fontSize: 11,
    color: VybeColors.ink,
  },
  statusNote: {
    ...VybeTypeScale.caption,
    color: VybeColors.warning,
    marginTop: VybeSpacing.xs,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
    marginTop: VybeSpacing.sm,
  },
  attributionText: {
    flex: 1,
    fontFamily: VybeFonts.monoRegular,
    fontSize: 9.5,
    color: VybeColors.mutedStone,
  },
  editCityBtn: {
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    paddingLeft: VybeSpacing.xs,
  },
  editCityLink: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.champagneBronze,
  },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.xs,
  },
  cityInputContainer: {
    flex: 1,
  },
});
