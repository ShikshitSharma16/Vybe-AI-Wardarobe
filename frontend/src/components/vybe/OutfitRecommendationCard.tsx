import { Image } from 'expo-image';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { VybeTheme } from '@/constants/vybe';
import { OutfitRecommendation } from '@/types/vybe';
import { AppIcon } from './AppIcon';

type OutfitRecommendationCardProps = {
  outfit: OutfitRecommendation;
  index?: number;
  busyAction?: string | null;
  onSave?: () => void;
  onWear?: () => void;
  onFeedback?: (action: 'accepted' | 'rejected') => void;
  onStyleCheck?: () => void;
};

const SLOT_LABELS: Record<string, string> = {
  top: 'Top',
  bottom: 'Bottom',
  outerwear: 'Layer',
  shoes: 'Shoes',
  traditional: 'Traditional',
  accessory: 'Accessory',
};

export function OutfitRecommendationCard({
  outfit,
  index,
  busyAction,
  onSave,
  onWear,
  onFeedback,
  onStyleCheck,
}: OutfitRecommendationCardProps) {
  const isPersonalized = outfit.source === 'personalized-engine';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>
            {outfit.occasion.toUpperCase()} ·{' '}
            {isPersonalized ? 'PERSONALIZED' : 'RULE-BASED'}
          </Text>
          <Text style={styles.title}>
            {index !== undefined ? `Look ${index + 1}: ` : ''}
            {outfit.title}
          </Text>
        </View>
        <View style={styles.scoreBadge}>
          <Text style={styles.scoreText}>Match {Math.round(outfit.score)}</Text>
        </View>
      </View>

      {/* Section 1: Available in Your Wardrobe */}
      <Text style={styles.subLabel}>AVAILABLE IN YOUR WARDROBE</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.itemsRow}
      >
        {outfit.items.map((item) => (
          <View key={`${item.slot}-${item.garment._id}`} style={styles.pieceCard}>
            <Image
              source={{ uri: item.garment.imageUrl }}
              style={styles.pieceImage}
              contentFit="cover"
            />
            <Text style={styles.slotLabel}>
              {SLOT_LABELS[item.slot] || item.slot}
            </Text>
            <Text style={styles.pieceName} numberOfLines={1}>
              {item.garment.name}
            </Text>
            <Text style={styles.pieceColor} numberOfLines={1}>
              {item.garment.color}
            </Text>
          </View>
        ))}
      </ScrollView>

      {/* Explanation */}
      {outfit.explanation ? (
        <View style={styles.explanationBox}>
          <Text style={styles.explanationTitle}>Why this works</Text>
          <Text style={styles.explanationText}>{outfit.explanation}</Text>
        </View>
      ) : null}

      {/* Section 2: Suggested Missing Items */}
      {outfit.missingItems && outfit.missingItems.length > 0 ? (
        <View style={styles.missingBox}>
          <Text style={styles.subLabel}>SUGGESTED MISSING ITEMS</Text>
          {outfit.missingItems.map((missing, idx) => (
            <View key={`${missing.slot}-${idx}`} style={styles.missingRow}>
              <View style={styles.missingHeader}>
                <Text style={styles.missingTitle}>{missing.label}</Text>
                {missing.budgetLabel ? (
                  <View style={styles.budgetBadge}>
                    <Text style={styles.budgetText}>{missing.budgetLabel}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.missingReason}>{missing.reason}</Text>
              {missing.buyingTip ? (
                <Text style={styles.buyingTip}>Tip: {missing.buyingTip}</Text>
              ) : null}
            </View>
          ))}
          <Text style={styles.catalogNote}>
            Budget guidance uses your profile tier. Live shopping links will appear once a catalog provider is connected.
          </Text>
        </View>
      ) : null}

      {/* Primary Actions */}
      <View style={styles.actionsRow}>
        {onWear ? (
          <Pressable
            style={[styles.primaryBtn, busyAction === 'wear' && styles.disabled]}
            onPress={onWear}
            disabled={Boolean(busyAction)}
          >
            {busyAction === 'wear' ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>Mark as Worn</Text>
            )}
          </Pressable>
        ) : null}

        {onSave ? (
          <Pressable
            style={[styles.secondaryBtn, busyAction === 'save' && styles.disabled]}
            onPress={onSave}
            disabled={Boolean(busyAction)}
          >
            {busyAction === 'save' ? (
              <ActivityIndicator color={VybeTheme.olivePrimary} size="small" />
            ) : (
              <Text style={styles.secondaryBtnText}>Save Look</Text>
            )}
          </Pressable>
        ) : null}
      </View>

      {/* Feedback & Styling Check Row */}
      <View style={styles.feedbackRow}>
        {onFeedback ? (
          <>
            <Pressable
              style={styles.feedbackPill}
              onPress={() => onFeedback('accepted')}
              disabled={Boolean(busyAction)}
            >
              <AppIcon
                name={{ ios: 'hand.thumbsup', android: 'thumb_up', web: 'thumb_up' }}
                size={14}
                color={VybeTheme.olivePrimary}
                fallback="👍"
              />
              <Text style={styles.feedbackText}>Like</Text>
            </Pressable>

            <Pressable
              style={styles.feedbackPill}
              onPress={() => onFeedback('rejected')}
              disabled={Boolean(busyAction)}
            >
              <AppIcon
                name={{ ios: 'hand.thumbsdown', android: 'thumb_down', web: 'thumb_down' }}
                size={14}
                color={VybeTheme.muted}
                fallback="👎"
              />
              <Text style={styles.feedbackText}>Not for me</Text>
            </Pressable>
          </>
        ) : null}

        {onStyleCheck ? (
          <Pressable
            style={[styles.feedbackPill, { marginLeft: 'auto' }]}
            onPress={onStyleCheck}
            disabled={Boolean(busyAction)}
          >
            <AppIcon
              name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
              size={14}
              color={VybeTheme.oliveAccent}
              fallback="✦"
            />
            <Text style={styles.feedbackText}>Style Check</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: VybeTheme.oliveAccent,
    marginBottom: 3,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: VybeTheme.ink,
  },
  scoreBadge: {
    backgroundColor: VybeTheme.sageTint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  scoreText: {
    fontSize: 11,
    fontWeight: '700',
    color: VybeTheme.olivePrimary,
  },
  subLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: VybeTheme.muted,
    marginBottom: 8,
  },
  itemsRow: {
    gap: 10,
    paddingBottom: 4,
  },
  pieceCard: {
    width: 112,
    backgroundColor: VybeTheme.background,
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  pieceImage: {
    width: '100%',
    height: 100,
    borderRadius: 8,
    backgroundColor: VybeTheme.surfaceMuted,
    marginBottom: 6,
  },
  slotLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: VybeTheme.oliveAccent,
    textTransform: 'uppercase',
  },
  pieceName: {
    fontSize: 13,
    fontWeight: '600',
    color: VybeTheme.ink,
    marginTop: 2,
  },
  pieceColor: {
    fontSize: 11,
    color: VybeTheme.muted,
    textTransform: 'capitalize',
  },
  explanationBox: {
    backgroundColor: VybeTheme.background,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  explanationTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: VybeTheme.ink,
    marginBottom: 4,
  },
  explanationText: {
    fontSize: 13,
    lineHeight: 19,
    color: VybeTheme.inkSecondary,
  },
  missingBox: {
    marginTop: 12,
    backgroundColor: '#FAF9F4',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: VybeTheme.sageStrong,
  },
  missingRow: {
    marginBottom: 8,
  },
  missingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  missingTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: VybeTheme.ink,
    flex: 1,
  },
  budgetBadge: {
    backgroundColor: VybeTheme.sageTint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  budgetText: {
    fontSize: 10,
    fontWeight: '700',
    color: VybeTheme.olivePrimary,
  },
  missingReason: {
    fontSize: 12,
    lineHeight: 17,
    color: VybeTheme.inkSecondary,
    marginTop: 3,
  },
  buyingTip: {
    fontSize: 12,
    lineHeight: 17,
    color: VybeTheme.oliveAccent,
    marginTop: 3,
  },
  catalogNote: {
    fontSize: 11,
    color: VybeTheme.muted,
    marginTop: 4,
    fontStyle: 'italic',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: VybeTheme.sageTint,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: VybeTheme.olivePrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: VybeTheme.border,
  },
  feedbackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: VybeTheme.background,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '600',
    color: VybeTheme.inkSecondary,
  },
});

