import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  VybeAlpha,
  VybeColors,
  VybeElevation,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { AppIcon } from './AppIcon';
import { VybeButton } from './VybeButton';

type ConfirmationDialogProps = {
  visible: boolean;
  eyebrow?: string;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Editorial Atelier confirmation modal providing accessible, consistent UX
 * across Android, iOS, and Web (avoiding raw unstyled platform Alert boxes).
 */
export function ConfirmationDialog({
  visible,
  eyebrow = 'CONFIRM ACTION',
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmationDialogProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={busy ? undefined : onCancel}
          accessibilityLabel="Dismiss confirmation dialog"
        />
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.headerRow}>
            <View
              style={[
                styles.iconRing,
                destructive ? styles.iconRingDanger : styles.iconRingNeutral,
              ]}
            >
              <AppIcon
                name={destructive ? 'warning' : 'info'}
                size={20}
                color={destructive ? VybeColors.error : VybeColors.champagneBronze}
                active
              />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.eyebrow}>{eyebrow}</Text>
              <Text style={styles.title}>{title}</Text>
            </View>
          </View>

          <Text style={styles.message}>{message}</Text>

          <View style={styles.actionsRow}>
            <VybeButton
              label={cancelLabel}
              variant="secondary"
              size="compact"
              onPress={onCancel}
              disabled={busy}
              style={styles.actionFlex}
            />
            <VybeButton
              label={confirmLabel}
              variant={destructive ? 'destructive' : 'primary'}
              size="compact"
              loading={busy}
              onPress={onConfirm}
              style={styles.actionFlex}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: VybeAlpha.obsidianOverlay48,
    alignItems: 'center',
    justifyContent: 'center',
    padding: VybeSpacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.xl,
    padding: VybeSpacing.lg,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    ...VybeElevation.sheet,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.sm,
  },
  iconRing: {
    width: 42,
    height: 42,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconRingDanger: {
    backgroundColor: VybeColors.errorBg,
  },
  iconRingNeutral: {
    backgroundColor: VybeColors.champagneSoft,
  },
  headerText: {
    flex: 1,
  },
  eyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
    marginBottom: 2,
  },
  title: {
    ...VybeTypeScale.lookTitle,
    fontSize: 20,
    color: VybeColors.ink,
  },
  message: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 20,
    color: VybeColors.charcoal,
    marginBottom: VybeSpacing.lg,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
  },
  actionFlex: {
    flex: 1,
  },
});
