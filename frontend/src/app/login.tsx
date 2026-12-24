import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import { VybeBrandMark } from '@/components/vybe/VybeBrandMark';
import { VybeButton } from '@/components/vybe/VybeButton';
import { VybeTextInput } from '@/components/vybe/VybeTextInput';
import {
  VybeColors,
  VybeFonts,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { useAuth } from '@/context/AuthContext';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleLogin = async () => {
    setErrorMessage(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Enter both your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(trimmedEmail, password);
      router.replace('/(tabs)');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Check your email and password.';
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']} contentContainerStyle={styles.scrollContent}>
      <View style={styles.brandBlock}>
        <VybeBrandMark size="hero" showWordmark showTagline />
        <Text style={styles.title}>Sign in to your archive</Text>
      </View>

      {errorMessage ? (
        <ToastBanner
          variant="error"
          title="Sign-In Failed"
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
          accessibilityLabel="Email address"
        />

        <VybeTextInput
          label="PASSWORD"
          value={password}
          onChangeText={(text) => {
            setErrorMessage(null);
            setPassword(text);
          }}
          placeholder="Enter your password"
          secureTextEntry
          autoCapitalize="none"
          accessibilityLabel="Password"
          containerStyle={styles.fieldGap}
        />

        <Pressable
          onPress={() => router.push('/forgot-password' as never)}
          hitSlop={8}
          style={styles.forgotLink}
          accessibilityRole="button"
          accessibilityLabel="Forgot password"
        >
          <Text style={styles.forgotText}>Forgot Password?</Text>
        </Pressable>

        <VybeButton
          label={submitting ? 'Signing In…' : 'Sign In'}
          variant="primary"
          loading={submitting}
          disabled={submitting}
          onPress={() => void handleLogin()}
          style={styles.submitBtn}
          accessibilityLabel="Sign in to VYBE"
        />

        <Pressable
          onPress={() => router.replace('/register' as never)}
          style={styles.switchLink}
          accessibilityRole="button"
          accessibilityLabel="Create a new VYBE account"
        >
          <Text style={styles.switchText}>
            New to VYBE? <Text style={styles.switchAccent}>Create account</Text>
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
  brandBlock: {
    alignItems: 'center',
    gap: VybeSpacing.md,
  },
  title: {
    ...VybeTypeScale.screenTitle,
    color: VybeColors.ink,
    textAlign: 'center',
  },
  card: {
    gap: VybeSpacing.sm,
  },
  fieldGap: {
    marginTop: VybeSpacing.sm,
  },
  forgotLink: {
    alignSelf: 'flex-end',
    paddingVertical: VybeSpacing.xxs,
  },
  forgotText: {
    ...VybeTypeScale.bodySmall,
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.ink,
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
