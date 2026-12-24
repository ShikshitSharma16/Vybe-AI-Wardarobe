import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import { VybeButton } from '@/components/vybe/VybeButton';
import {
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';

export default function CheckEmailScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const email = typeof params.email === 'string' ? params.email.trim() : '';
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'error';
    title: string;
    message: string;
  } | null>(null);

  const handleResend = async () => {
    if (!email) {
      router.replace('/forgot-password' as never);
      return;
    }
    setResending(true);
    setFeedback(null);
    try {
      const res = await vybeApi.auth.forgotPassword(email);
      setFeedback({
        variant: 'success',
        title: 'Request Sent',
        message: res.message,
      });
    } catch (err) {
      setFeedback({
        variant: 'error',
        title: 'Resend Failed',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Unable to resend instructions right now.',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']} contentContainerStyle={styles.scrollContent}>
      <SectionCard variant="elevated" padding={VybeSpacing.xl} style={styles.card}>
        <View style={styles.iconCircle}>
          <AppIcon name="mail" size={28} color={VybeColors.ink} />
        </View>

        <Text style={styles.title}>Check your email</Text>
        <Text style={styles.body}>
          {email
            ? `If an account exists for ${email}, we sent a password reset link and code.`
            : 'If an account exists for that email, we sent a password reset link and code.'}
        </Text>
        <Text style={styles.hint}>
          The link expires in 15 minutes and can only be used once. Check your spam folder if you do not see it.
        </Text>

        {feedback ? (
          <ToastBanner
            variant={feedback.variant}
            title={feedback.title}
            message={feedback.message}
            onDismiss={() => setFeedback(null)}
            style={styles.feedback}
          />
        ) : null}

        <VybeButton
          label="Enter Reset Code"
          variant="primary"
          onPress={() => router.push('/reset-password' as never)}
          style={styles.primaryBtn}
          accessibilityLabel="Enter password reset code"
        />

        <VybeButton
          label={resending ? 'Sending…' : 'Resend Email'}
          variant="secondary"
          loading={resending}
          disabled={resending}
          onPress={() => void handleResend()}
          accessibilityLabel="Resend password reset email"
        />

        <Pressable
          onPress={() => router.replace('/login' as never)}
          hitSlop={8}
          style={styles.backLink}
          accessibilityRole="button"
          accessibilityLabel="Back to sign in"
        >
          <Text style={styles.backText}>Back to Sign In</Text>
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
  },
  card: {
    alignItems: 'center',
    gap: VybeSpacing.sm,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.accentTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: VybeSpacing.xs,
  },
  title: {
    ...VybeTypeScale.screenTitle,
    color: VybeColors.ink,
    textAlign: 'center',
  },
  body: {
    ...VybeTypeScale.body,
    color: VybeColors.ink,
    textAlign: 'center',
  },
  hint: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
    textAlign: 'center',
    marginBottom: VybeSpacing.xs,
  },
  feedback: {
    alignSelf: 'stretch',
    marginVertical: VybeSpacing.xs,
  },
  primaryBtn: {
    alignSelf: 'stretch',
    marginTop: VybeSpacing.sm,
  },
  backLink: {
    paddingVertical: VybeSpacing.sm,
  },
  backText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    color: VybeColors.ink,
  },
});
