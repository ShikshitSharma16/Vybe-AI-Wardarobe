import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ChipSelector } from '@/components/vybe/ChipSelector';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import {
  COMMON_COLORS,
  SEASONS,
  STYLES,
  VybeTheme,
  WARDROBE_CATEGORIES,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import { Garment } from '@/types/vybe';

export default function GarmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [garment, setGarment] = useState<Garment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  // Edit form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [brand, setBrand] = useState('');
  const [style, setStyle] = useState('Casual');
  const [season, setSeason] = useState('All-Season');
  const [notes, setNotes] = useState('');

  const populateForm = (item: Garment) => {
    setName(item.name);
    setCategory(item.category);
    setColor(item.color);
    setBrand(item.brand || '');
    setStyle(item.style || 'Casual');
    setSeason(item.season || 'All-Season');
    setNotes(item.notes || '');
  };

  const loadGarment = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.getGarmentById(id);
      setGarment(res.garment);
      populateForm(res.garment);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load garment details.'
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;

    const fetchInitial = async () => {
      try {
        const res = await vybeApi.getGarmentById(id);
        if (!active) return;
        setGarment(res.garment);
        populateForm(res.garment);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Unable to load garment details.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchInitial();
    return () => {
      active = false;
    };
  }, [id]);

  const handleSaveEdit = async () => {
    if (!garment) return;
    if (!name.trim() || !category.trim() || !color.trim()) {
      Alert.alert(
        'Missing details',
        'Name, category, and color are required.'
      );
      return;
    }

    try {
      setBusy(true);
      const res = await vybeApi.updateGarment(garment._id, {
        name: name.trim(),
        category: category.trim(),
        color: color.trim(),
        brand: brand.trim(),
        style,
        season,
        notes: notes.trim(),
      });
      setGarment(res.garment);
      populateForm(res.garment);
      setEditing(false);
      Alert.alert('Updated', 'Clothing details updated.');
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not update garment.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleMarkWorn = async () => {
    if (!garment) return;
    try {
      setBusy(true);
      const res = await vybeApi.markGarmentWorn(garment._id);
      setGarment(res.garment);
      Alert.alert('Logged', 'Garment marked as worn!');
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not mark garment as worn.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = () => {
    if (!garment) return;
    Alert.alert(
      'Delete clothing item?',
      'This item will be permanently removed from your wardrobe.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              setBusy(true);
              await vybeApi.deleteGarment(garment._id);
              router.back();
            } catch (err) {
              Alert.alert(
                'Error',
                err instanceof Error ? err.message : 'Could not delete garment.'
              );
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <StatusBanner
        loading={loading}
        loadingText="Loading garment..."
        error={error}
        onRetry={loadGarment}
      />

      {garment ? (
        <>
          <Image
            source={{ uri: garment.imageUrl }}
            style={styles.heroImage}
            contentFit="cover"
          />

          {!editing ? (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={styles.pill}>
                  <Text style={styles.pillText}>{garment.category}</Text>
                </View>
                <Pressable onPress={() => setEditing(true)}>
                  <Text style={styles.editLink}>Edit Details</Text>
                </Pressable>
              </View>

              <Text style={styles.title}>{garment.name}</Text>

              <View style={styles.metaGrid}>
                <View style={styles.metaItem}>
                  <Text style={styles.metaLabel}>COLOR</Text>
                  <Text style={styles.metaValue}>{garment.color}</Text>
                </View>
                <View style={styles.metaItem}>
                  <Text style={styles.metaLabel}>STYLE</Text>
                  <Text style={styles.metaValue}>
                    {garment.style || 'Casual'}
                  </Text>
                </View>
                <View style={styles.metaItem}>
                  <Text style={styles.metaLabel}>SEASON</Text>
                  <Text style={styles.metaValue}>
                    {garment.season || 'All-Season'}
                  </Text>
                </View>
                <View style={styles.metaItem}>
                  <Text style={styles.metaLabel}>BRAND</Text>
                  <Text style={styles.metaValue}>
                    {garment.brand || 'Not specified'}
                  </Text>
                </View>
                <View style={styles.metaItem}>
                  <Text style={styles.metaLabel}>WEAR COUNT</Text>
                  <Text style={styles.metaValue}>{garment.wearCount} times</Text>
                </View>
                <View style={styles.metaItem}>
                  <Text style={styles.metaLabel}>LAST WORN</Text>
                  <Text style={styles.metaValue}>
                    {garment.lastWornAt
                      ? new Date(garment.lastWornAt).toLocaleDateString()
                      : 'Never worn'}
                  </Text>
                </View>
              </View>

              {garment.notes ? (
                <View style={styles.notesBox}>
                  <Text style={styles.metaLabel}>NOTES</Text>
                  <Text style={styles.notesText}>{garment.notes}</Text>
                </View>
              ) : null}

              <Pressable
                style={[styles.primaryBtn, busy && { opacity: 0.6 }]}
                onPress={handleMarkWorn}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Mark as Worn Today</Text>
                )}
              </Pressable>

              <Pressable
                style={styles.deleteBtn}
                onPress={handleDelete}
                disabled={busy}
              >
                <Text style={styles.deleteBtnText}>Delete Item</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.editHeading}>Edit Garment</Text>

              <Text style={styles.fieldLabel}>Name *</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
              />

              <Text style={styles.fieldLabel}>Category *</Text>
              <ChipSelector
                options={WARDROBE_CATEGORIES}
                selected={category}
                onSelect={setCategory}
              />

              <Text style={styles.fieldLabel}>Color *</Text>
              <ChipSelector
                options={COMMON_COLORS}
                selected={color}
                onSelect={setColor}
              />
              <TextInput
                style={[styles.input, { marginTop: 8 }]}
                value={color}
                onChangeText={setColor}
              />

              <Text style={styles.fieldLabel}>Style</Text>
              <ChipSelector
                options={STYLES}
                selected={style}
                onSelect={setStyle}
              />

              <Text style={styles.fieldLabel}>Season</Text>
              <ChipSelector
                options={SEASONS}
                selected={season}
                onSelect={setSeason}
              />

              <Text style={styles.fieldLabel}>Brand</Text>
              <TextInput
                style={styles.input}
                value={brand}
                onChangeText={setBrand}
              />

              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput
                style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]}
                value={notes}
                onChangeText={setNotes}
                multiline
              />

              <View style={styles.editActions}>
                <Pressable
                  style={styles.cancelBtn}
                  onPress={() => {
                    populateForm(garment);
                    setEditing(false);
                  }}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={styles.saveEditBtn}
                  onPress={handleSaveEdit}
                  disabled={busy}
                >
                  <Text style={styles.primaryBtnText}>
                    {busy ? 'Saving...' : 'Save Changes'}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: VybeTheme.background,
  },
  content: {
    padding: 20,
    paddingBottom: 36,
  },
  heroImage: {
    width: '100%',
    height: 320,
    borderRadius: 18,
    backgroundColor: VybeTheme.surfaceMuted,
    marginBottom: 16,
  },
  card: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  pill: {
    backgroundColor: VybeTheme.sageTint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    color: VybeTheme.olivePrimary,
    textTransform: 'capitalize',
  },
  editLink: {
    fontSize: 13,
    fontWeight: '700',
    color: VybeTheme.oliveAccent,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: VybeTheme.ink,
    marginBottom: 16,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  metaItem: {
    width: '47%',
    backgroundColor: VybeTheme.background,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: VybeTheme.muted,
    marginBottom: 3,
  },
  metaValue: {
    fontSize: 14,
    fontWeight: '600',
    color: VybeTheme.ink,
    textTransform: 'capitalize',
  },
  notesBox: {
    marginTop: 12,
    backgroundColor: VybeTheme.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  notesText: {
    fontSize: 13,
    lineHeight: 19,
    color: VybeTheme.inkSecondary,
  },
  primaryBtn: {
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 18,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  deleteBtn: {
    backgroundColor: VybeTheme.dangerBg,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 10,
  },
  deleteBtnText: {
    color: VybeTheme.dangerText,
    fontSize: 14,
    fontWeight: '700',
  },
  editHeading: {
    fontSize: 18,
    fontWeight: '800',
    color: VybeTheme.ink,
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: VybeTheme.ink,
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: VybeTheme.inputBorder,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: VybeTheme.ink,
    backgroundColor: VybeTheme.background,
  },
  editActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: VybeTheme.surfaceMuted,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: VybeTheme.inkSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  saveEditBtn: {
    flex: 1,
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
});

