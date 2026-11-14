import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import { OutfitRecommendationCard } from '@/components/vybe/OutfitRecommendationCard';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { OCCASIONS, VybeTheme } from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import {
  AssistantResponse,
  OutfitRecommendation,
  SavedOutfit,
  StyleCheckEvaluation,
} from '@/types/vybe';

type StudioMode = 'generate' | 'assistant' | 'saved';

const ASSISTANT_PRESETS = [
  'I have a formal event tomorrow. Choose an outfit for me.',
  'I have a wedding this weekend.',
  'Suggest a smart office outfit in dark colors.',
  'Casual college outfit for today.',
];

export default function OutfitsScreen() {
  const [mode, setMode] = useState<StudioMode>('generate');
  const [selectedOccasion, setSelectedOccasion] = useState<string>('Casual');
  const [engineMode, setEngineMode] = useState<string>('rule-based');
  const [recommendations, setRecommendations] = useState<OutfitRecommendation[]>(
    []
  );
  const [readinessMessage, setReadinessMessage] = useState<string | null>(null);

  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Assistant state
  const [assistantPrompt, setAssistantPrompt] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantResult, setAssistantResult] =
    useState<AssistantResponse | null>(null);

  // Style Check modal state
  const [styleCheckOutfit, setStyleCheckOutfit] =
    useState<OutfitRecommendation | null>(null);
  const [styleCheckPhoto, setStyleCheckPhoto] = useState<string | null>(null);
  const [styleCheckNotes, setStyleCheckNotes] = useState('');
  const [styleCheckLoading, setStyleCheckLoading] = useState(false);
  const [styleEvaluation, setStyleEvaluation] =
    useState<StyleCheckEvaluation | null>(null);

  const loadRecommendations = useCallback(async (occasion: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.recommendOutfits(occasion, 6);
      setRecommendations(res.outfits);
      setEngineMode(res.engineMode);
      setReadinessMessage(res.message || null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate outfits.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSaved = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.getSavedOutfits();
      setSavedOutfits(res.outfits);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load saved outfits.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (mode === 'generate') {
        void loadRecommendations(selectedOccasion);
      } else if (mode === 'saved') {
        void loadSaved();
      }
    }, [mode, selectedOccasion, loadRecommendations, loadSaved])
  );

  const handleOccasionChange = (occasion: string) => {
    setSelectedOccasion(occasion);
    if (mode === 'generate') {
      void loadRecommendations(occasion);
    }
  };

  const handleSaveOutfit = async (
    outfit: OutfitRecommendation,
    key: string
  ) => {
    try {
      setBusyKey(`${key}-save`);
      await vybeApi.saveOutfit(outfit);
      Alert.alert('Saved', 'Look saved to your collection!');
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not save outfit.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleMarkWorn = async (
    outfit: OutfitRecommendation,
    key: string,
    savedId?: string
  ) => {
    try {
      setBusyKey(`${key}-wear`);
      await vybeApi.markOutfitWorn({
        outfitId: savedId || null,
        outfitTitle: outfit.title,
        occasion: outfit.occasion,
        garmentIds: outfit.items.map((i) => i.garment._id),
      });
      Alert.alert('Logged!', 'Outfit marked as worn and wear history updated.');
      if (mode === 'generate') {
        void loadRecommendations(selectedOccasion);
      } else if (mode === 'saved') {
        void loadSaved();
      }
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not log worn outfit.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleFeedback = async (
    outfit: OutfitRecommendation,
    action: 'accepted' | 'rejected',
    key: string
  ) => {
    try {
      setBusyKey(`${key}-feedback`);
      const res = await vybeApi.submitOutfitFeedback({
        garmentIds: outfit.items.map((i) => i.garment._id),
        occasion: outfit.occasion,
        action,
        rating: action === 'accepted' ? 5 : 2,
      });
      Alert.alert('Preference Saved', res.message);
      if (action === 'rejected' && mode === 'generate') {
        void loadRecommendations(selectedOccasion);
      }
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not record feedback.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleAskAssistant = async (customPrompt?: string) => {
    const query = (customPrompt ?? assistantPrompt).trim();
    if (!query) {
      Alert.alert(
        'Describe your event',
        'Tell VYBE what event or style you are dressing for.'
      );
      return;
    }

    try {
      setAssistantLoading(true);
      const res = await vybeApi.askAssistant({ prompt: query });
      setAssistantResult(res);
    } catch (err) {
      Alert.alert(
        'Assistant unavailable',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setAssistantLoading(false);
    }
  };

  const openStyleCheck = (outfit: OutfitRecommendation) => {
    setStyleCheckOutfit(outfit);
    setStyleCheckPhoto(null);
    setStyleCheckNotes('');
    setStyleEvaluation(null);
  };

  const pickStyleCheckPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.7,
    });
    if (!result.canceled && result.assets.length > 0) {
      setStyleCheckPhoto(result.assets[0].uri);
    }
  };

  const runStyleCheck = async () => {
    if (!styleCheckOutfit) return;
    try {
      setStyleCheckLoading(true);
      const res = await vybeApi.checkOutfitStyling({
        occasion: styleCheckOutfit.occasion,
        garmentIds: styleCheckOutfit.items.map((i) => i.garment._id),
        notes: styleCheckNotes,
        imageUri: styleCheckPhoto,
      });
      setStyleEvaluation(res.evaluation);
    } catch (err) {
      Alert.alert(
        'Style Check Error',
        err instanceof Error ? err.message : 'Unable to evaluate outfit.'
      );
    } finally {
      setStyleCheckLoading(false);
    }
  };

  const deleteSaved = (id: string) => {
    Alert.alert('Remove saved look?', 'This removes the look from Saved Looks.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await vybeApi.deleteSavedOutfit(id);
            void loadSaved();
          } catch {
            Alert.alert('Error', 'Could not delete saved look.');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.eyebrow}>STYLING STUDIO</Text>
        <Text style={styles.title}>Outfit Intelligence</Text>

        {/* Sub-navigation pills */}
        <View style={styles.modeTabs}>
          {(
            [
              { key: 'generate', label: 'Generate' },
              { key: 'assistant', label: 'Event Assistant' },
              { key: 'saved', label: 'Saved Looks' },
            ] as const
          ).map((tab) => (
            <Pressable
              key={tab.key}
              style={[
                styles.modeTab,
                mode === tab.key && styles.modeTabActive,
              ]}
              onPress={() => setMode(tab.key)}
            >
              <Text
                style={[
                  styles.modeTabText,
                  mode === tab.key && styles.modeTabTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {mode === 'generate' ? (
          <>
            <View style={styles.sectionBlock}>
              <View style={styles.rowBetween}>
                <Text style={styles.blockLabel}>Select Occasion</Text>
                <Text style={styles.engineBadge}>
                  {engineMode === 'rule-based + personalized'
                    ? 'Personalized + Rules'
                    : 'Rule Engine'}
                </Text>
              </View>
              <ChipSelector
                options={OCCASIONS}
                selected={selectedOccasion}
                onSelect={handleOccasionChange}
                scrollable
              />
            </View>

            <StatusBanner
              loading={loading}
              loadingText={`Styling ${selectedOccasion.toLowerCase()} looks...`}
              error={error}
              onRetry={() => loadRecommendations(selectedOccasion)}
            />

            {!loading && !error && recommendations.length === 0 ? (
              <EmptyStateCard
                title="Not enough items yet"
                description={
                  readinessMessage ||
                  'Add at least one top and one bottom before generating an outfit.'
                }
                actionLabel="Add Clothing"
                onAction={() => router.push('/(tabs)/add')}
              />
            ) : (
              recommendations.map((outfit, index) => {
                const key = outfit.combinationKey || `rec-${index}`;
                const actionPrefix = busyKey?.startsWith(key)
                  ? busyKey.split('-').pop()
                  : null;
                return (
                  <OutfitRecommendationCard
                    key={key}
                    outfit={outfit}
                    index={index}
                    busyAction={actionPrefix}
                    onSave={() => handleSaveOutfit(outfit, key)}
                    onWear={() => handleMarkWorn(outfit, key)}
                    onFeedback={(action) => handleFeedback(outfit, action, key)}
                    onStyleCheck={() => openStyleCheck(outfit)}
                  />
                );
              })
            )}
          </>
        ) : null}

        {mode === 'assistant' ? (
          <>
            <View style={styles.assistantCard}>
              <Text style={styles.assistantLabel}>
                EVENT &amp; STYLING ASSISTANT (STRUCTURED PROTOTYPE)
              </Text>
              <Text style={styles.assistantHint}>
                Describe an upcoming event, dress code, or preferred color and
                VYBE will assemble a complete look from your closet.
              </Text>

              <TextInput
                style={styles.promptInput}
                placeholder='e.g. "I have a formal event tomorrow"'
                placeholderTextColor={VybeTheme.mutedLight}
                value={assistantPrompt}
                onChangeText={setAssistantPrompt}
                multiline
              />

              <Pressable
                style={[styles.askBtn, assistantLoading && { opacity: 0.6 }]}
                onPress={() => handleAskAssistant()}
                disabled={assistantLoading}
              >
                {assistantLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.askBtnText}>Get Styling Advice</Text>
                )}
              </Pressable>

              <Text style={styles.presetHeader}>Try an example:</Text>
              <View style={styles.presetList}>
                {ASSISTANT_PRESETS.map((preset) => (
                  <Pressable
                    key={preset}
                    style={styles.presetPill}
                    onPress={() => {
                      setAssistantPrompt(preset);
                      void handleAskAssistant(preset);
                    }}
                  >
                    <Text style={styles.presetText}>{preset}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {assistantResult ? (
              <View style={{ marginTop: 12 }}>
                <View style={styles.replyBubble}>
                  <Text style={styles.replyTag}>
                    DETECTED OCCASION: {assistantResult.intent.occasion.toUpperCase()}
                  </Text>
                  <Text style={styles.replyText}>{assistantResult.reply}</Text>
                </View>

                {assistantResult.recommendedOutfit ? (
                  <OutfitRecommendationCard
                    outfit={assistantResult.recommendedOutfit}
                    busyAction={
                      busyKey?.startsWith('assistant')
                        ? busyKey.split('-').pop()
                        : null
                    }
                    onSave={() =>
                      handleSaveOutfit(
                        assistantResult.recommendedOutfit!,
                        'assistant'
                      )
                    }
                    onWear={() =>
                      handleMarkWorn(
                        assistantResult.recommendedOutfit!,
                        'assistant'
                      )
                    }
                    onFeedback={(action) =>
                      handleFeedback(
                        assistantResult.recommendedOutfit!,
                        action,
                        'assistant'
                      )
                    }
                    onStyleCheck={() =>
                      openStyleCheck(assistantResult.recommendedOutfit!)
                    }
                  />
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}

        {mode === 'saved' ? (
          <>
            <StatusBanner
              loading={loading}
              loadingText="Loading saved outfits..."
              error={error}
              onRetry={loadSaved}
            />

            {!loading && !error && savedOutfits.length === 0 ? (
              <EmptyStateCard
                title="No saved outfits yet"
                description="Generate an outfit and tap Save Look to keep your favorite combinations handy."
                actionLabel="Generate Outfits"
                onAction={() => setMode('generate')}
              />
            ) : (
              savedOutfits.map((saved) => {
                const asRec: OutfitRecommendation = {
                  title: saved.title,
                  occasion: saved.occasion,
                  items:
                    saved.items?.length > 0
                      ? saved.items.filter((i) => i.garment)
                      : (saved.garmentIds || []).map((g) => ({
                          slot: g.category,
                          garment: g,
                        })),
                  missingItems: saved.missingItems || [],
                  explanation: saved.explanation,
                  score: saved.score || 80,
                  source: saved.source || 'rule-engine',
                };
                const key = `saved-${saved._id}`;
                return (
                  <View key={saved._id}>
                    <OutfitRecommendationCard
                      outfit={asRec}
                      busyAction={
                        busyKey?.startsWith(key)
                          ? busyKey.split('-').pop()
                          : null
                      }
                      onWear={() => handleMarkWorn(asRec, key, saved._id)}
                      onStyleCheck={() => openStyleCheck(asRec)}
                    />
                    <Pressable
                      style={styles.removeSavedBtn}
                      onPress={() => deleteSaved(saved._id)}
                    >
                      <Text style={styles.removeSavedText}>
                        Remove from Saved Looks
                      </Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </>
        ) : null}
      </ScrollView>

      {/* Constructive Outfit Style Check Modal */}
      <Modal
        visible={Boolean(styleCheckOutfit)}
        animationType="slide"
        transparent
        onRequestClose={() => setStyleCheckOutfit(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.rowBetween}>
                <Text style={styles.modalTitle}>Outfit Style Check</Text>
                <Pressable onPress={() => setStyleCheckOutfit(null)}>
                  <Text style={styles.closeText}>Close</Text>
                </Pressable>
              </View>

              <Text style={styles.modalSub}>
                Get constructive feedback on color harmony, occasion fit, and
                overall outfit balance. You can optionally attach a photo of the
                worn outfit.
              </Text>

              <Pressable
                style={styles.photoAttachBtn}
                onPress={pickStyleCheckPhoto}
              >
                <Text style={styles.photoAttachText}>
                  {styleCheckPhoto
                    ? 'Change Outfit Photo'
                    : '+ Attach Outfit Photo (Optional)'}
                </Text>
              </Pressable>

              {styleCheckPhoto ? (
                <Image
                  source={{ uri: styleCheckPhoto }}
                  style={styles.checkPhotoPreview}
                  contentFit="cover"
                />
              ) : null}

              <TextInput
                style={styles.notesField}
                placeholder="Any context? (e.g. evening outdoor reception)"
                placeholderTextColor={VybeTheme.mutedLight}
                value={styleCheckNotes}
                onChangeText={setStyleCheckNotes}
              />

              <Pressable
                style={styles.askBtn}
                onPress={runStyleCheck}
                disabled={styleCheckLoading}
              >
                {styleCheckLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.askBtnText}>Analyze Outfit Styling</Text>
                )}
              </Pressable>

              {styleEvaluation ? (
                <View style={styles.evalBox}>
                  <Text style={styles.evalScore}>
                    Styling Balance Score: {styleEvaluation.stylingScore}/100
                  </Text>
                  <Text style={styles.evalNotice}>
                    {styleEvaluation.responsibleEvaluationNotice}
                  </Text>
                  {styleEvaluation.feedbackAreas.map((area) => (
                    <View key={area.area} style={styles.evalArea}>
                      <Text style={styles.evalAreaTitle}>{area.area}</Text>
                      <Text style={styles.evalAreaText}>{area.observation}</Text>
                      <Text style={styles.evalSuggestion}>
                        Suggestion: {area.suggestion}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: VybeTheme.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 36,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: VybeTheme.oliveAccent,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: VybeTheme.ink,
    marginTop: 2,
    marginBottom: 14,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: VybeTheme.surfaceMuted,
    borderRadius: 14,
    padding: 4,
    marginBottom: 18,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: VybeTheme.surface,
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: VybeTheme.muted,
  },
  modeTabTextActive: {
    color: VybeTheme.ink,
    fontWeight: '700',
  },
  sectionBlock: {
    marginBottom: 16,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  blockLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: VybeTheme.ink,
  },
  engineBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: VybeTheme.oliveAccent,
    backgroundColor: VybeTheme.sageTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  assistantCard: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  assistantLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: VybeTheme.oliveAccent,
    marginBottom: 6,
  },
  assistantHint: {
    fontSize: 13,
    lineHeight: 19,
    color: VybeTheme.muted,
    marginBottom: 12,
  },
  promptInput: {
    borderWidth: 1,
    borderColor: VybeTheme.inputBorder,
    borderRadius: 12,
    padding: 12,
    minHeight: 74,
    fontSize: 14,
    color: VybeTheme.ink,
    backgroundColor: VybeTheme.background,
    textAlignVertical: 'top',
  },
  askBtn: {
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  askBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  presetHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: VybeTheme.inkSecondary,
    marginTop: 16,
    marginBottom: 8,
  },
  presetList: {
    gap: 8,
  },
  presetPill: {
    backgroundColor: VybeTheme.background,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    borderRadius: 10,
    padding: 10,
  },
  presetText: {
    fontSize: 12,
    color: VybeTheme.inkSecondary,
  },
  replyBubble: {
    backgroundColor: VybeTheme.sageTint,
    borderRadius: 16,
    padding: 15,
    marginBottom: 14,
  },
  replyTag: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: VybeTheme.olivePrimary,
    marginBottom: 5,
  },
  replyText: {
    fontSize: 14,
    lineHeight: 20,
    color: VybeTheme.ink,
  },
  removeSavedBtn: {
    alignSelf: 'center',
    marginTop: -6,
    marginBottom: 18,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  removeSavedText: {
    fontSize: 12,
    fontWeight: '600',
    color: VybeTheme.dangerText,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: VybeTheme.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '85%',
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: VybeTheme.ink,
  },
  closeText: {
    fontSize: 14,
    fontWeight: '700',
    color: VybeTheme.oliveAccent,
  },
  modalSub: {
    fontSize: 13,
    lineHeight: 19,
    color: VybeTheme.muted,
    marginBottom: 14,
  },
  photoAttachBtn: {
    backgroundColor: VybeTheme.sageTint,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  photoAttachText: {
    fontSize: 13,
    fontWeight: '700',
    color: VybeTheme.olivePrimary,
  },
  checkPhotoPreview: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    marginBottom: 12,
  },
  notesField: {
    borderWidth: 1,
    borderColor: VybeTheme.inputBorder,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: VybeTheme.ink,
    backgroundColor: VybeTheme.background,
  },
  evalBox: {
    marginTop: 16,
    backgroundColor: VybeTheme.background,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  evalScore: {
    fontSize: 16,
    fontWeight: '800',
    color: VybeTheme.olivePrimary,
  },
  evalNotice: {
    fontSize: 11,
    color: VybeTheme.muted,
    marginTop: 4,
    marginBottom: 12,
  },
  evalArea: {
    marginBottom: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: VybeTheme.border,
  },
  evalAreaTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: VybeTheme.ink,
  },
  evalAreaText: {
    fontSize: 13,
    color: VybeTheme.inkSecondary,
    marginTop: 2,
  },
  evalSuggestion: {
    fontSize: 12,
    color: VybeTheme.oliveAccent,
    marginTop: 3,
  },
});

