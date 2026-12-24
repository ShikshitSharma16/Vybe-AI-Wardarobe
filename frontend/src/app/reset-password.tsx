import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import { VybeBrandMark } from '@/components/vybe/VybeBrandMark';
import { VybeButton } from '@/components/vybe/VybeButton';
import { VybeTextInput } from '@/components/vybe/VybeTextInput';
import {
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ token?: string }>();
  const initialToken = typeof params.token === 'string' ? params.token.trim() : '';

  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const effectiveToken = (initialToken || token).trim();

  const handleReset = async () => {
    setErrorMessage(null);
    if (!effectiveToken || effectiveToken.length < 16) {
      setErrorMessage('Enter the valid reset code from your email.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setErrorMessage('Use 8+ chars with at least one letter and one number.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await vybeApi.auth.resetPassword({
        token: effectiveToken,
        password,
        confirmPassword,
      });
      router.replace('/password-reset-success' as never);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'This reset link is invalid or has expired.';
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']} contentContainerStyle={styles.scrollContent}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/login' as never))}
        hitSlop={8}
        style={styles.backBtn}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <AppIcon name="chevron.left" size={18} color={VybeColors.ink} />
      </Pressable>

      <View style={styles.brandBlock}>
        <VybeBrandMark size="hero" showWordmark />
        <Text style={styles.title}>Reset your password</Text>
        <Text style={styles.subtitle}>
          Choose a strong new password for your VYBE account.
        </Text>
      </View>

      {errorMessage ? (
        <ToastBanner
          variant="error"
          title="Reset Failed"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      ) : null}

      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.card}>
        {!initialToken ? (
          <VybeTextInput
            label="RESET CODE"
            value={token}
            onChangeText={(text) => {
              setErrorMessage(null);
              setToken(text);
            }}
            placeholder="Paste reset code from email"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Password reset code"
          />
        ) : null}

        <VybeTextInput
          label="NEW PASSWORD"
          value={password}
          onChangeText={(text) => {
            setErrorMessage(null);
            setPassword(text);
          }}
          placeholder="8+ chars (letters + numbers)"
          secureTextEntry
          autoCapitalize="none"
          accessibilityLabel="New password"
          containerStyle={!initialToken ? styles.fieldGap : undefined}
        />

        <VybeTextInput
          label="CONFIRM PASSWORD"
          value={confirmPassword}
          onChangeText={(text) => {
            setErrorMessage(null);
            setConfirmPassword(text);
          }}
          placeholder="Re-enter your new password"
          secureTextEntry
          autoCapitalize="none"
          accessibilityLabel="Confirm new password"
          containerStyle={styles.fieldGap}
        />

        <VybeButton
          label={submitting ? 'Updating Password…' : 'Reset Password'}
          variant="primary"
          loading={submitting}
          disabled={submitting}
          onPress={() => void handleReset()}
          style={styles.submitBtn}
          accessibilityLabel="Save new password"
        />

        <Pressable
          onPress={() => router.replace('/forgot-password' as never)}
          hitSlop={8}
          style={styles.switchLink}
          accessibilityRole="button"
          accessibilityLabel="Request a new reset link"
        >
          <Text style={styles.switchText}>
            Need a new link?{' '}
            <Text style={styles.switchAccent}>Request again</Text>
          </Text>
        </Pressable>
      </SectionCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingTop: VybeSpacing.lg,
    paddingBottom: VybeSpacing.lg,
    gap: VybeSpacing.lg,
  },
  backBtn: {
    position: 'absolute',
    top: VybeSpacing.md,
    left: 0,
    width: 36,
    height: 36,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  brandBlock: {
    alignItems: 'center',
    gap: VybeSpacing.sm,
  },
  title: {
    ...VybeTypeScale.screenTitle,
    color: VybeColors.ink,
    textAlign: 'center',
  },
  subtitle: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
    textAlign: 'center',
    maxWidth: 320,
  },
  card: {
    gap: VybeSpacing.sm,
  },
  fieldGap: {
    marginTop: VybeSpacing.sm,
  },
  submitBtn: {
    marginTop: VybeSpacing.md,
  },
  switchLink: {
    alignItems: 'center',
    paddingVertical: VybeSpacing.sm,
  },
  switchText: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
  },
  switchAccent: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.ink,
  },
});
