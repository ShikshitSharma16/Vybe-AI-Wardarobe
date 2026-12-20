import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ConfirmationDialog } from '@/components/vybe/ConfirmationDialog';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import { VybeButton } from '@/components/vybe/VybeButton';
import { VybeTextInput } from '@/components/vybe/VybeTextInput';
import {
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { useAuth } from '@/context/AuthContext';
import { vybeApi } from '@/services/vybeApi';
import { ShoppingIntelligenceOverview } from '@/types/vybe';
import {
  publishProfileDefaultLocation,
  requestBrowserOrRuntimeLocation,
  resolveCityFromWeatherResult,
} from '@/utils/weatherLocation';

export default function AccountSettingsScreen() {
  const { user, signOut } = useAuth();
  const [defaultLocation, setDefaultLocation] = useState('');
  const [shopping, setShopping] =
    useState<ShoppingIntelligenceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [pendingCityConfirm, setPendingCityConfirm] = useState<string | null>(
    null
  );
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<{
    variant: 'success' | 'error' | 'info';
    title: string;
    message: string;
  } | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.getProfile();
      setDefaultLocation(res.profile?.defaultLocation || '');
      vybeApi
        .getShoppingIntelligenceOverview()
        .then((s) => setShopping(s))
        .catch(() => setShopping(null));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load settings.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadSettings();
    }, [loadSettings])
  );

  const handleSaveLocation = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await vybeApi.updateProfile({
        defaultLocation: defaultLocation.trim(),
      });
      const saved = res.profile?.defaultLocation || '';
      setDefaultLocation(saved);
      publishProfileDefaultLocation(saved);
      setStatus({
        variant: 'success',
        title: 'Location saved',
        message: saved
          ? `Weather styling city set to ${saved}.`
          : 'Default weather city cleared.',
      });
    } catch (err) {
      setStatus({
        variant: 'error',
        title: 'Save failed',
        message:
          err instanceof Error ? err.message : 'Unable to save location.',
      });
    } finally {
      setSaving(false);
    }
  };

  const applyDetectedCity = async (detectedCity: string) => {
    setDefaultLocation(detectedCity);
    const updated = await vybeApi.updateProfile({ defaultLocation: detectedCity });
    const persisted = updated.profile?.defaultLocation || detectedCity;
    setDefaultLocation(persisted);
    publishProfileDefaultLocation(persisted);
    setStatus({
      variant: 'success',
      title: 'City detected',
      message: `Weather styling city updated to ${persisted}.`,
    });
  };

  const handleDetectCurrentCity = async () => {
    setDetectingLocation(true);
    setStatus(null);
    try {
      const runtimeLoc = await requestBrowserOrRuntimeLocation();
      if (!runtimeLoc.available || runtimeLoc.lat === null || runtimeLoc.lon === null) {
        setStatus({
          variant: 'info',
          title: 'Location unavailable',
          message: 'Location permission unavailable. Enter your city manually.',
        });
        return;
      }
      const weatherRes = await vybeApi.getCurrentWeather({
        lat: runtimeLoc.lat,
        lon: runtimeLoc.lon,
        targetDay: 'today',
      });
      const detectedCity = resolveCityFromWeatherResult(weatherRes.weather);
      if (!detectedCity) {
        setStatus({
          variant: 'error',
          title: 'City lookup failed',
          message: 'Could not resolve city name. Enter your city manually.',
        });
        return;
      }
      const currentSaved = defaultLocation.trim();
      if (
        currentSaved &&
        currentSaved.toLowerCase() !== detectedCity.toLowerCase()
      ) {
        setPendingCityConfirm(detectedCity);
        return;
      }
      await applyDetectedCity(detectedCity);
    } catch (err) {
      setStatus({
        variant: 'error',
        title: 'Detection failed',
        message:
          err instanceof Error ? err.message : 'Unable to detect current city.',
      });
    } finally {
      setDetectingLocation(false);
    }
  };

  const gmailConfigured = Boolean(shopping?.gmailConfigured);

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
          <Text style={styles.eyebrow}>PREFERENCES</Text>
          <Text style={styles.title}>Account &amp; Settings</Text>
        </View>
      </View>

      <StatusBanner
        loading={loading}
        loadingText="Loading settings..."
        error={error}
        onRetry={() => void loadSettings()}
      />

      {status ? (
        <ToastBanner
          variant={status.variant}
          title={status.title}
          message={status.message}
          onDismiss={() => setStatus(null)}
          style={styles.card}
        />
      ) : null}

      {/* 1. Weather & Location */}
      <SectionCard variant="elevated" padding={VybeSpacing.md} style={styles.card}>
        <Text style={styles.sectionLabel}>WEATHER &amp; LOCATION</Text>
        <VybeTextInput
          label="DEFAULT WEATHER CITY (FALLBACK)"
          value={defaultLocation}
          onChangeText={setDefaultLocation}
          onClear={() => setDefaultLocation('')}
          placeholder="e.g. Bengaluru, Mumbai, Jammu"
          accessibilityLabel="Default weather city"
        />
        <View style={styles.btnRow}>
          <VybeButton
            label="Detect Current City"
            loadingLabel="Detecting..."
            icon="location"
            variant="secondary"
            size="compact"
            loading={detectingLocation}
            disabled={detectingLocation}
            onPress={() => void handleDetectCurrentCity()}
            accessibilityLabel="Detect current city"
          />
          <VybeButton
            label="Save City"
            variant="primary"
            size="compact"
            loading={saving}
            disabled={saving}
            onPress={() => void handleSaveLocation()}
            accessibilityLabel="Save default weather city"
          />
        </View>
      </SectionCard>

      {/* 2. Connected Sources & Gmail Status */}
      <SectionCard variant="elevated" padding={VybeSpacing.md} style={styles.card}>
        <Text style={styles.sectionLabel}>CONNECTED SOURCES</Text>
        <Text style={styles.rowTitle}>Gmail Order Sync</Text>
        <Text style={styles.helper}>
          {gmailConfigured
            ? 'Gmail OAuth configured on backend. Manage sync in Shopping Intelligence.'
            : 'Administrator setup required: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured on backend. Manual entry remains available.'}
        </Text>
        <VybeButton
          label="Manage in Shopping"
          variant="secondary"
          size="compact"
          onPress={() => router.push('/shopping-intelligence' as never)}
          style={styles.topGap}
        />
      </SectionCard>

      {/* 3. Account, Privacy & Sign Out */}
      <SectionCard variant="elevated" padding={VybeSpacing.md} style={styles.card}>
        <Text style={styles.sectionLabel}>ACCOUNT &amp; SECURITY</Text>
        <Text style={styles.helper}>
          Signed in as {user?.email || 'Authenticated VYBE account'}
        </Text>
        <Text style={styles.helper}>
          Wardrobe, outfits, and shopping data are isolated to your authenticated session.
        </Text>
        <VybeButton
          label="Sign Out"
          variant="destructive"
          size="compact"
          onPress={() => setSignOutConfirmOpen(true)}
          style={styles.topGap}
          accessibilityLabel="Sign out of VYBE account"
        />
      </SectionCard>

      <ConfirmationDialog
        visible={Boolean(pendingCityConfirm)}
        eyebrow="LOCATION UPDATE"
        title="Replace saved city?"
        message={
          pendingCityConfirm
            ? `Update your weather city from "${defaultLocation.trim()}" to "${pendingCityConfirm}"?`
            : ''
        }
        confirmLabel="Use Detected City"
        cancelLabel="Keep Saved"
        onConfirm={() => {
          const next = pendingCityConfirm;
          setPendingCityConfirm(null);
          if (next) void applyDetectedCity(next);
        }}
        onCancel={() => setPendingCityConfirm(null)}
      />

      <ConfirmationDialog
        visible={signOutConfirmOpen}
        eyebrow="SESSION"
        title="Sign out of VYBE?"
        message="You will need to sign back in to access your wardrobe and saved looks."
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        destructive
        onConfirm={() => {
          setSignOutConfirmOpen(false);
          void signOut();
        }}
        onCancel={() => setSignOutConfirmOpen(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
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
    fontSize: 9.5,
    letterSpacing: 1.4,
    color: VybeColors.mutedStone,
  },
  title: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 22,
    color: VybeColors.ink,
  },
  card: { marginBottom: VybeSpacing.md },
  sectionLabel: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    letterSpacing: 1.3,
    color: VybeColors.atelierOlive,
    marginBottom: VybeSpacing.xs,
  },
  btnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.sm,
  },
  rowTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    color: VybeColors.ink,
    marginBottom: 2,
  },
  helper: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12.5,
    lineHeight: 17,
    color: VybeColors.mutedStone,
    marginBottom: 4,
  },
  topGap: { marginTop: VybeSpacing.xs, alignSelf: 'flex-start' },
});
