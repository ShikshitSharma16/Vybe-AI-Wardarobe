import { router } from 'expo-router';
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

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async () => {
    setErrorMessage(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !EMAIL_PATTERN.test(trimmed)) {
      setErrorMessage('Enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      await vybeApi.auth.forgotPassword(trimmed);
      router.replace({
        pathname: '/check-email' as never,
        params: { email: trimmed },
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to send reset instructions right now.';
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
        accessibilityLabel="Back to sign in"
      >
        <AppIcon name="chevron.left" size={18} color={VybeColors.ink} />
      </Pressable>

      <View style={styles.brandBlock}>
        <VybeBrandMark size="hero" showWordmark />
        <Text style={styles.title}>Forgot your password?</Text>
        <Text style={styles.subtitle}>
          Enter your registered email and we will send reset instructions.
        </Text>
      </View>

      {errorMessage ? (
        <ToastBanner
          variant="error"
          title="Could Not Send Reset Email"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      ) : null}

      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.card}>
        <VybeTextInput
          label="EMAIL"
          value={email}
          onChangeText={(text) => {
            setErrorMessage(null);
            setEmail(text);
          }}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          accessibilityLabel="Registered email address"
        />

        <VybeButton
          label={submitting ? 'Sending Link…' : 'Send Reset Link'}
          variant="primary"
          loading={submitting}
          disabled={submitting}
          onPress={() => void handleSubmit()}
          style={styles.submitBtn}
          accessibilityLabel="Send password reset link"
        />

        <Pressable
          onPress={() => router.push('/reset-password' as never)}
          style={styles.secondaryLink}
          accessibilityRole="button"
          accessibilityLabel="Enter a reset code"
        >
          <Text style={styles.secondaryText}>
            Already have a reset code?{' '}
            <Text style={styles.secondaryAccent}>Enter code</Text>
          </Text>
        </Pressable>

        <Pressable
          onPress={() => router.replace('/login' as never)}
          style={styles.secondaryLink}
          accessibilityRole="button"
          accessibilityLabel="Return to sign in"
        >
          <Text style={styles.secondaryAccent}>Back to Sign In</Text>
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
  submitBtn: {
    marginTop: VybeSpacing.md,
  },
  secondaryLink: {
    alignItems: 'center',
    paddingVertical: VybeSpacing.xs,
  },
  secondaryText: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
  },
  secondaryAccent: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.ink,
    fontSize: 13,
  },
});
