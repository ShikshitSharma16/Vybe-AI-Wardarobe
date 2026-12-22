import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  VybeAlpha,
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
} from '@/constants/vybe';
import { StylingConversationState } from '@/types/vybe';
import { AppIcon } from './AppIcon';
import { VybeTextInput } from './VybeTextInput';

type ChatHistoryDrawerProps = {
  visible: boolean;
  conversations: StylingConversationState[];
  activeConversationId?: string | null;
  loading: boolean;
  onClose: () => void;
  onSelectConversation: (conversationId: string) => void;
  onDeleteConversation: (conversationId: string) => void;
  onNewChat: () => void;
};

type GroupedSection = {
  label: string;
  items: StylingConversationState[];
};

const groupConversationsByDate = (
  items: StylingConversationState[]
): GroupedSection[] => {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const today: StylingConversationState[] = [];
  const yesterday: StylingConversationState[] = [];
  const week: StylingConversationState[] = [];
  const older: StylingConversationState[] = [];

  for (const conv of items) {
    const raw = conv.updatedAt || conv.createdAt;
    const ts = raw ? new Date(raw).getTime() : 0;
    if (ts >= startOfToday) today.push(conv);
    else if (ts >= startOfYesterday) yesterday.push(conv);
    else if (ts >= startOfWeek) week.push(conv);
    else older.push(conv);
  }

  return [
    { label: 'Today', items: today },
    { label: 'Yesterday', items: yesterday },
    { label: 'Previous 7 Days', items: week },
    { label: 'Older', items: older },
  ].filter((section) => section.items.length > 0);
};

/**
 * ChatGPT-style slide-over drawer listing past AI Stylist conversations
 * grouped by date with live search, quick delete, and New Chat button.
 */
export function ChatHistoryDrawer({
  visible,
  conversations,
  activeConversationId,
  loading,
  onClose,
  onSelectConversation,
  onDeleteConversation,
  onNewChat,
}: ChatHistoryDrawerProps) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return conversations;
    return conversations.filter((conv) => {
      const titleMatch = (conv.title || '').toLowerCase().includes(needle);
      const msgMatch = (conv.messages || []).some((m) =>
        (m.text || '').toLowerCase().includes(needle)
      );
      return titleMatch || msgMatch;
    });
  }, [conversations, query]);

  const sections = useMemo(
    () => groupConversationsByDate(filtered),
    [filtered]
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.drawer,
            {
              paddingTop: Math.max(insets.top, VybeSpacing.md) + VybeSpacing.xs,
              paddingBottom: Math.max(insets.bottom, VybeSpacing.md),
            },
          ]}
        >
          {/* Drawer Header */}
          <View style={styles.headerRow}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Chats
            </Text>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => {
                  onNewChat();
                  onClose();
                }}
                hitSlop={8}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel="New chat"
              >
                <AppIcon name="plus" size={20} color={VybeColors.inkStrong} />
              </Pressable>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel="Close chat history"
              >
                <AppIcon name="close" size={19} color={VybeColors.mutedStone} />
              </Pressable>
            </View>
          </View>

          {/* Search Bar */}
          <VybeTextInput
            value={query}
            onChangeText={setQuery}
            onClear={() => setQuery('')}
            leftIcon="search"
            placeholder="Search chats..."
            accessibilityLabel="Search past chats"
            containerStyle={styles.searchWrap}
          />

          {/* Grouped History List */}
          {loading ? (
            <View style={styles.centeredState}>
              <ActivityIndicator size="small" color={VybeColors.accent} />
            </View>
          ) : sections.length === 0 ? (
            <View style={styles.centeredState}>
              <Text style={styles.emptyText} numberOfLines={1}>
                {query.trim() ? 'No matching chats' : 'No saved chats yet'}
              </Text>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.listContent}
            >
              {sections.map((section) => (
                <View key={section.label} style={styles.sectionBlock}>
                  <Text style={styles.sectionLabel} numberOfLines={1}>
                    {section.label}
                  </Text>
                  {section.items.map((conv) => {
                    const isActive = conv._id === activeConversationId;
                    const displayTitle =
                      conv.title?.trim() || conv.currentOccasion || 'Style chat';
                    return (
                      <View
                        key={conv._id}
                        style={[styles.chatRow, isActive && styles.chatRowActive]}
                      >
                        <Pressable
                          style={styles.chatRowMain}
                          onPress={() => {
                            onSelectConversation(conv._id);
                            onClose();
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Open chat ${displayTitle}`}
                        >
                          <Text
                            style={[
                              styles.chatTitle,
                              isActive && styles.chatTitleActive,
                            ]}
                            numberOfLines={1}
                          >
                            {displayTitle}
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => onDeleteConversation(conv._id)}
                          hitSlop={8}
                          style={styles.deleteBtn}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete chat ${displayTitle}`}
                        >
                          <AppIcon
                            name="trash"
                            size={15}
                            color={VybeColors.mutedStone}
                          />
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          )}
        </View>

        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Close history drawer"
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: VybeAlpha.obsidianOverlay48,
  },
  drawer: {
    width: '80%',
    maxWidth: 320,
    height: '100%',
    backgroundColor: VybeColors.white,
    paddingHorizontal: VybeSpacing.md,
    ...VybeElevation.sheet,
  },
  backdrop: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: VybeSpacing.sm,
  },
  headerTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 22,
    color: VybeColors.inkStrong,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    marginBottom: VybeSpacing.md,
  },
  centeredState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: VybeSpacing.xl,
  },
  emptyText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 13,
    color: VybeColors.mutedStone,
  },
  listContent: {
    paddingBottom: VybeSpacing.lg,
    gap: VybeSpacing.md,
  },
  sectionBlock: {
    gap: 4,
  },
  sectionLabel: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.mutedStone,
    paddingHorizontal: VybeSpacing.xs,
    marginBottom: 2,
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: VybeRadii.sm,
    paddingLeft: VybeSpacing.xs,
    paddingRight: 4,
    minHeight: 42,
  },
  chatRowActive: {
    backgroundColor: VybeColors.canvas,
  },
  chatRowMain: {
    flex: 1,
    paddingVertical: VybeSpacing.xs,
  },
  chatTitle: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 14,
    color: VybeColors.charcoal,
  },
  chatTitleActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.inkStrong,
  },
  deleteBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
