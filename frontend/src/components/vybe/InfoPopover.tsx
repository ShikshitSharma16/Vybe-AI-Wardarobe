import { ReactNode, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  VybeAlpha,
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
} from '@/constants/vybe';
import { AppIcon } from './AppIcon';

type InfoPopoverProps = {
  title: string;
  badge?: string;
  body?: string | null;
  action?: ReactNode;
  iconSize?: number;
  iconColor?: string;
  accessibilityLabel?: string;
};

/**
 * Compact ⓘ trigger that hides verbose reasoning, pairing details, and secondary
 * context behind a clean dismissible popover (tap on mobile, hover/click on web).
 */
export function InfoPopover({
  title,
  badge,
  body,
  action,
  iconSize = 15,
  iconColor = VybeColors.mutedStone,
  accessibilityLabel,
}: InfoPopoverProps) {
  const [open, setOpen] = useState(false);

  const webHoverProps =
    Platform.OS === 'web'
      ? {
          onHoverIn: () => setOpen(true),
        }
      : {};

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={10}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || `More info about ${title}`}
        {...webHoverProps}
      >
        <AppIcon name="info" size={iconSize} color={iconColor} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpen(false)}
          accessibilityLabel="Dismiss info popover"
        >
          <Pressable
            style={styles.card}
            onPress={(e) => e.stopPropagation()}
            accessibilityRole="alert"
          >
            <View style={styles.headerRow}>
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
              <Pressable
                onPress={() => setOpen(false)}
                hitSlop={10}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close info"
              >
                <AppIcon name="close" size={16} color={VybeColors.mutedStone} />
              </Pressable>
            </View>

            {badge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText} numberOfLines={1}>
                  {badge}
                </Text>
              </View>
            ) : null}

            {body ? <Text style={styles.body}>{body}</Text> : null}

            {action ? <View style={styles.actionWrap}>{action}</View> : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  pressed: {
    opacity: 0.65,
  },
  backdrop: {
    flex: 1,
    backgroundColor: VybeAlpha.obsidianOverlay48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: VybeSpacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    padding: VybeSpacing.md,
    gap: VybeSpacing.xs,
    ...VybeElevation.elevatedHero,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
  },
  title: {
    flex: 1,
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: VybeColors.inkStrong,
  },
  closeBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: VybeColors.accentTint,
    paddingHorizontal: VybeSpacing.xs,
    paddingVertical: 3,
    borderRadius: VybeRadii.xs,
  },
  badgeText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.accent,
  },
  body: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 13.5,
    lineHeight: 20,
    color: VybeColors.slateInk,
  },
  actionWrap: {
    marginTop: VybeSpacing.xs,
  },
});
