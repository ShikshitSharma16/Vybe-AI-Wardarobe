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

export default function RegisterScreen() {
  const { signUp } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleRegister = async () => {
    setErrorMessage(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Email and password are required.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters with a letter and number.');
      return;
    }

    setSubmitting(true);
    try {
      await signUp(trimmedEmail, password, name.trim());
      router.replace('/(tabs)');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to create account right now.';
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']} contentContainerStyle={styles.scrollContent}>
      <View style={styles.brandBlock}>
        <VybeBrandMark size="hero" showWordmark showTagline />
        <Text style={styles.title}>Create your VYBE account</Text>
      </View>

      {errorMessage ? (
        <ToastBanner
          variant="error"
          title="Registration Failed"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      ) : null}

      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.card}>
        <VybeTextInput
          label="NAME (OPTIONAL)"
          value={name}
          onChangeText={(text) => {
            setErrorMessage(null);
            setName(text);
          }}
          placeholder="Your name"
          accessibilityLabel="Full name"
        />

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
          containerStyle={styles.fieldGap}
        />

        <VybeTextInput
          label="PASSWORD"
          value={password}
          onChangeText={(text) => {
            setErrorMessage(null);
            setPassword(text);
          }}
          placeholder="At least 8 characters (letters + numbers)"
          secureTextEntry
          autoCapitalize="none"
          accessibilityLabel="Password"
          containerStyle={styles.fieldGap}
        />

        <VybeButton
          label={submitting ? 'Creating Account…' : 'Create Account'}
          variant="primary"
          loading={submitting}
          disabled={submitting}
          onPress={() => void handleRegister()}
          style={styles.submitBtn}
          accessibilityLabel="Create VYBE account"
        />

        <Pressable
          onPress={() => router.replace('/login' as never)}
          style={styles.switchLink}
          accessibilityRole="button"
          accessibilityLabel="Sign in to an existing account"
        >
          <Text style={styles.switchText}>
            Already have an account? <Text style={styles.switchAccent}>Sign in</Text>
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
