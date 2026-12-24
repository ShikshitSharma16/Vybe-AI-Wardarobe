import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { VybeButton } from '@/components/vybe/VybeButton';
import {
  VybeColors,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';

export default function PasswordResetSuccessScreen() {
  return (
    <ScreenContainer edges={['top', 'bottom']} contentContainerStyle={styles.scrollContent}>
      <SectionCard variant="elevated" padding={VybeSpacing.xl} style={styles.card}>
        <View style={styles.iconCircle}>
          <AppIcon name="checkmark.circle" size={32} color={VybeColors.success} />
        </View>

        <Text style={styles.title}>Password reset successful</Text>
        <Text style={styles.body}>
          Your password has been updated. Your wardrobe, outfits, and history are safe and ready.
        </Text>

        <VybeButton
          label="Back to Sign In"
          variant="primary"
          onPress={() => router.replace('/login' as never)}
          style={styles.primaryBtn}
          accessibilityLabel="Go back to sign in"
        />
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
    backgroundColor: VybeColors.successBg,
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
    color: VybeColors.slateInk,
    textAlign: 'center',
    marginBottom: VybeSpacing.xs,
  },
  primaryBtn: {
    alignSelf: 'stretch',
    marginTop: VybeSpacing.sm,
  },
});
