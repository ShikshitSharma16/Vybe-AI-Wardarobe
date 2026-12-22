import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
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

const getInitials = (displayName: string) => {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

export default function EditProfileScreen() {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<{
    variant: 'success' | 'error';
    title: string;
    message: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.getProfile();
      setName(res.profile?.name || user?.name || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setStatus({
        variant: 'error',
        title: 'Name required',
        message: 'Please enter a display name before saving.',
      });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      await vybeApi.updateProfile({ name: trimmed });
      setStatus({
        variant: 'success',
        title: 'Profile updated',
        message: 'Your display name has been saved.',
      });
    } catch (err) {
      setStatus({
        variant: 'error',
        title: 'Update failed',
        message:
          err instanceof Error ? err.message : 'Unable to update profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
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
            <Text style={styles.eyebrow}>ACCOUNT</Text>
            <Text style={styles.title}>Edit Profile</Text>
          </View>
        </View>

        <StatusBanner
          loading={loading}
          loadingText="Loading profile..."
          error={error}
          onRetry={() => void load()}
        />

        {status ? (
          <ToastBanner
            variant={status.variant}
            title={status.title}
            message={status.message}
            onDismiss={() => setStatus(null)}
            style={styles.bannerGap}
          />
        ) : null}

        <View style={styles.avatarRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {getInitials(name || user?.name || 'VY')}
            </Text>
          </View>
          <View style={styles.flexOne}>
            <Text style={styles.emailLabel}>REGISTERED EMAIL</Text>
            <Text style={styles.emailValue}>
              {user?.email || 'Authenticated VYBE account'}
            </Text>
          </View>
        </View>

        <SectionCard variant="elevated" padding={VybeSpacing.lg}>
          <VybeTextInput
            label="DISPLAY NAME"
            value={name}
            onChangeText={(text) => {
              setStatus(null);
              setName(text);
            }}
            onClear={() => setName('')}
            placeholder="Your name"
            accessibilityLabel="Display name"
          />

          <VybeButton
            label="Save Changes"
            loadingLabel="Saving..."
            variant="primary"
            loading={saving}
            disabled={saving || loading}
            onPress={() => void handleSave()}
            style={styles.saveBtn}
            accessibilityLabel="Save profile changes"
          />
        </SectionCard>
      </ScreenContainer>
    </KeyboardAvoidingView>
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
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeColors.mutedStone,
  },
  title: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 22,
    color: VybeColors.ink,
  },
  bannerGap: { marginBottom: VybeSpacing.md },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.md,
    marginBottom: VybeSpacing.lg,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.charcoal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 20,
    color: VybeColors.white,
  },
  emailLabel: {
    ...VybeTypeScale.telemetry,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  emailValue: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 14,
    color: VybeColors.ink,
    marginTop: 2,
  },
  saveBtn: {
    marginTop: VybeSpacing.md,
  },
});
