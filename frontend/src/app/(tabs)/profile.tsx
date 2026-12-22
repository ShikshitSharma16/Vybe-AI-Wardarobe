import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ConfirmationDialog } from '@/components/vybe/ConfirmationDialog';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { VybeButton } from '@/components/vybe/VybeButton';
import {
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { useAuth } from '@/context/AuthContext';
import { getMaterialRipple } from '@/utils/androidMaterial';
import { vybeApi } from '@/services/vybeApi';
import { UserProfile } from '@/types/vybe';

const getInitials = (displayName: string) => {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

export default function ProfileScreen() {
  const { user, signOut } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.getProfile();
      setProfile(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile])
  );

  const displayName = profile?.name?.trim() || user?.name || 'VYBE Member';
  const email = user?.email || 'VYBE account';

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.headerRow}>
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace('/(tabs)')
          }
          hitSlop={8}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <AppIcon name="chevron.left" size={18} color={VybeColors.ink} />
        </Pressable>
        <Text style={styles.pageTitle}>Profile</Text>
      </View>

      <StatusBanner
        loading={loading && !profile}
        loadingText="Loading account..."
        error={error}
        onRetry={() => void loadProfile()}
      />

      {/* A. Personal Identity */}
      <View style={styles.identityCard}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>{getInitials(displayName)}</Text>
        </View>
        <View style={styles.identityCopy}>
          <Text style={styles.identityName} numberOfLines={1}>
            {displayName}
          </Text>
          <Text style={styles.identityEmail} numberOfLines={1}>
            {email}
          </Text>
          {profile?.defaultLocation ? (
            <Text style={styles.identityCity} numberOfLines={1}>
              {profile.defaultLocation}
            </Text>
          ) : null}
        </View>
        <Pressable
          onPress={() => router.push('/edit-profile' as never)}
          android_ripple={getMaterialRipple('light')}
          style={({ pressed }) => [styles.editBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Edit profile"
        >
          <Text style={styles.editBtnText}>Edit</Text>
        </Pressable>
      </View>

      {/* B, C, D. Hub Navigation Tiles */}
      <View style={styles.hubList}>
        <Pressable
          style={({ pressed }) => [styles.hubTile, pressed && styles.pressed]}
          android_ripple={getMaterialRipple('light')}
          onPress={() => router.push('/my-style' as never)}
          accessibilityRole="button"
          accessibilityLabel="Open My Style"
        >
          <View style={styles.hubIconBox}>
            <AppIcon name="layers" size={19} color={VybeColors.atelierOlive} />
          </View>
          <View style={styles.hubCopy}>
            <Text style={styles.hubTitle}>My Style</Text>
            <Text style={styles.hubSub}>
              Style, colours &amp; fit
            </Text>
          </View>
          <AppIcon name="chevron_right" size={16} color={VybeColors.mutedStone} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.hubTile, pressed && styles.pressed]}
          android_ripple={getMaterialRipple('light')}
          onPress={() => router.push('/my-activity' as never)}
          accessibilityRole="button"
          accessibilityLabel="Open My Activity"
        >
          <View style={styles.hubIconBox}>
            <AppIcon name="bag" size={19} color={VybeColors.atelierOlive} />
          </View>
          <View style={styles.hubCopy}>
            <Text style={styles.hubTitle}>My Activity</Text>
            <Text style={styles.hubSub}>
              Stats, outfits &amp; shopping
            </Text>
          </View>
          <AppIcon name="chevron_right" size={16} color={VybeColors.mutedStone} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.hubTile, pressed && styles.pressed]}
          android_ripple={getMaterialRipple('light')}
          onPress={() => router.push('/account-settings' as never)}
          accessibilityRole="button"
          accessibilityLabel="Open Account and Settings"
        >
          <View style={styles.hubIconBox}>
            <AppIcon name="settings" size={19} color={VybeColors.atelierOlive} />
          </View>
          <View style={styles.hubCopy}>
            <Text style={styles.hubTitle}>Account &amp; Settings</Text>
            <Text style={styles.hubSub}>
              Account &amp; preferences
            </Text>
          </View>
          <AppIcon name="chevron_right" size={16} color={VybeColors.mutedStone} />
        </Pressable>
      </View>

      {/* E. Sign Out */}
      <View style={styles.signOutWrap}>
        <VybeButton
          label="Sign Out"
          icon="logout"
          variant="destructive"
          onPress={() => setSignOutConfirmOpen(true)}
          accessibilityLabel="Sign out of VYBE account"
        />
      </View>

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
  pressed: { opacity: 0.86 },
  headerRow: {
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
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    ...VybeTypeScale.telemetry,
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeColors.mutedStone,
  },
  pageTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 26,
    lineHeight: 30,
    color: VybeColors.ink,
  },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.md,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: VybeSpacing.md,
    marginBottom: VybeSpacing.lg,
  },
  avatarCircle: {
    width: 54,
    height: 54,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.charcoal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 19,
    color: VybeColors.white,
  },
  identityCopy: {
    flex: 1,
    gap: 2,
  },
  identityName: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 19,
    color: VybeColors.ink,
  },
  identityEmail: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  identityCity: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  editBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.canvasWarm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  editBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.ink,
  },
  hubList: {
    gap: VybeSpacing.sm,
  },
  hubTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.md,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: VybeSpacing.md,
  },
  hubIconBox: {
    width: 40,
    height: 40,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubCopy: {
    flex: 1,
    gap: 2,
  },
  hubTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 15,
    color: VybeColors.ink,
  },
  hubSub: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.mutedStone,
  },
  signOutWrap: {
    marginTop: VybeSpacing.xl,
  },
});
