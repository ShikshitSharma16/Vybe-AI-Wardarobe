import { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  VybeColors,
  VybeElevation,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { AppIcon } from './AppIcon';

type BottomSheetModalProps = {
  visible: boolean;
  title: string;
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxHeightRatio?: number;
  contentStyle?: StyleProp<ViewStyle>;
};

/**
 * Accessible, keyboard-safe Atelier bottom sheet modal respecting system insets.
 */
export function BottomSheetModal({
  visible,
  title,
  eyebrow,
  onClose,
  children,
  footer,
  maxHeightRatio = 0.88,
  contentStyle,
}: BottomSheetModalProps) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close modal backdrop"
        />

        <View
          style={[
            styles.sheet,
            {
              maxHeight: `${Math.round(maxHeightRatio * 100)}%`,
              paddingBottom: Math.max(insets.bottom, VybeSpacing.md),
            },
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={styles.handle} />
          </View>

          <View style={styles.headerRow}>
            <View style={styles.headerTextWrap}>
              {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
              <Text style={styles.title}>{title}</Text>
            </View>
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Close ${title}`}
            >
              <AppIcon
                name="close"
                size={20}
                color={VybeColors.ink}
                accessibilityLabel="Close"
              />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.scrollBody, contentStyle]}
          >
            {children}
          </ScrollView>

          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 21, 19, 0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: VybeColors.white,
    borderTopLeftRadius: VybeRadii.xl,
    borderTopRightRadius: VybeRadii.xl,
    paddingHorizontal: VybeSpacing.screenGutter,
    ...VybeElevation.sheet,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: VybeSpacing.xs,
    paddingBottom: VybeSpacing.xs,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.inputBorder,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
    paddingBottom: VybeSpacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  headerTextWrap: {
    flex: 1,
  },
  eyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
    marginBottom: 2,
  },
  title: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
  },
  closeBtn: {
    width: VybeLayout.touchTargetMin,
    height: VybeLayout.touchTargetMin,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    paddingTop: VybeSpacing.md,
    paddingBottom: VybeSpacing.md,
  },
  footer: {
    paddingTop: VybeSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
});
