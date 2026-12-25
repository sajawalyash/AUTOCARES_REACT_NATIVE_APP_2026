import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import AdminSubscreenHeader from '@/components/admin-subscreen-header';
import {
  AdminIconButton,
  AdminSearchBar,
  KpiCard,
  StatusPill,
} from '@/components/admin-ui';
import { customAlert } from '@/components/custom-alert';
import { Card, EmptyState, ErrorText, LoadingState, PrimaryButton, Screen } from '@/components/ui';
import {
  listServiceCategories,
  recordAdminActivity,
  updateServiceCategory,
  upsertServiceCategory,
} from '@/lib/admin';
import type { ProblemType, ServiceCategory } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';
import { useAppTheme } from '@/providers/theme-provider';

const CATEGORY_ICONS: Record<ProblemType, keyof typeof Ionicons.glyphMap> = {
  flat_tire: 'disc-outline',
  dead_battery: 'battery-charging-outline',
  engine_issue: 'cog-outline',
  overheating: 'thermometer-outline',
  towing: 'car-outline',
  sos: 'warning-outline',
  other: 'construct-outline',
};

const DEFAULT_CATEGORIES: { id: ProblemType; label: string; description: string }[] = [
  { id: 'flat_tire', label: 'Flat tire', description: 'Flat or damaged tire assistance and replacement' },
  { id: 'dead_battery', label: 'Dead battery', description: 'Jump-start and vehicle battery diagnostic services' },
  { id: 'engine_issue', label: 'Engine issue', description: 'Engine troubleshooting, diagnostics, and mechanical repair' },
  { id: 'overheating', label: 'Overheating', description: 'Radiator, coolant, and vehicle overheating assistance' },
  { id: 'towing', label: 'Towing service', description: 'Emergency roadside towing to nearest mechanic or destination' },
  { id: 'sos', label: 'Emergency SOS', description: 'Critical priority roadside emergency response' },
  { id: 'other', label: 'General assistance', description: 'Other non-standard mechanical inspection and roadside help' },
];

function CategoryItemCard({
  category,
  onSave,
}: {
  category: ServiceCategory;
  onSave: (
    id: ServiceCategory['id'],
    patch: { label: string; description: string; is_active: boolean }
  ) => Promise<boolean>;
}) {
  const { theme } = useAppTheme();
  const [label, setLabel] = useState(category.label);
  const [description, setDescription] = useState(category.description);
  const [isActive, setIsActive] = useState(category.is_active);
  const [saving, setSaving] = useState(false);

  const isDirty =
    label.trim() !== category.label ||
    description.trim() !== category.description ||
    isActive !== category.is_active;

  async function handleSave() {
    if (!label.trim()) {
      customAlert.warning('Category name required', 'Please enter a non-empty category name.');
      return;
    }
    setSaving(true);
    const success = await onSave(category.id, {
      label: label.trim(),
      description: description.trim(),
      is_active: isActive,
    });
    setSaving(false);
    if (!success) {
      setLabel(category.label);
      setDescription(category.description);
      setIsActive(category.is_active);
    }
  }

  function handleReset() {
    setLabel(category.label);
    setDescription(category.description);
    setIsActive(category.is_active);
  }

  const icon = CATEGORY_ICONS[category.id] ?? 'grid-outline';

  return (
    <Card
      style={[
        styles.card,
        isDirty && { borderColor: theme.colors.primary, borderWidth: 1.5 },
      ]}>
      <View style={styles.cardHeader}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: isActive ? theme.colors.primaryLight : theme.colors.surfaceSubtle,
              },
            ]}>
            <Ionicons
              name={icon}
              size={18}
              color={isActive ? theme.colors.primary : theme.colors.muted}
            />
          </View>
          <View>
            <Text style={[styles.keyText, { color: theme.colors.muted }]}>{category.id}</Text>
            {isDirty ? <StatusPill label="Unsaved" tone="warning" dot /> : null}
          </View>
        </View>

        <View style={styles.statusToggleRow}>
          <StatusPill
            label={isActive ? 'Active' : 'Disabled'}
            tone={isActive ? 'success' : 'muted'}
            dot
          />
          <Switch
            value={isActive}
            onValueChange={setIsActive}
            trackColor={{ false: theme.colors.border, true: theme.colors.primarySubtle }}
            thumbColor={isActive ? theme.colors.primary : theme.colors.muted}
          />
        </View>
      </View>

      <Text style={[styles.inputLabel, { color: theme.colors.muted }]}>Display Name</Text>
      <TextInput
        value={label}
        onChangeText={setLabel}
        placeholder="Category name"
        placeholderTextColor={theme.colors.muted}
        style={[
          styles.input,
          {
            backgroundColor: theme.colors.surfaceSubtle,
            borderColor: theme.colors.border,
            color: theme.colors.text,
          },
        ]}
      />

      <Text style={[styles.inputLabel, { color: theme.colors.muted }]}>Description</Text>
      <TextInput
        value={description}
        onChangeText={setDescription}
        placeholder="Brief description for customers"
        placeholderTextColor={theme.colors.muted}
        multiline
        numberOfLines={2}
        style={[
          styles.input,
          styles.multilineInput,
          {
            backgroundColor: theme.colors.surfaceSubtle,
            borderColor: theme.colors.border,
            color: theme.colors.text,
          },
        ]}
      />

      {isDirty ? (
        <View style={[styles.actionRow, { borderTopColor: theme.colors.divider }]}>
          <Pressable
            onPress={handleReset}
            disabled={saving}
            style={({ pressed }) => [styles.resetButton, pressed && { opacity: 0.7 }]}>
            <Text style={[styles.resetButtonText, { color: theme.colors.muted }]}>Discard</Text>
          </Pressable>

          <Pressable
            onPress={handleSave}
            disabled={saving}
            style={({ pressed }) => [
              styles.saveButton,
              { backgroundColor: theme.colors.primary },
              saving && { opacity: 0.6 },
              pressed && { opacity: 0.85 },
            ]}>
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                <Text style={styles.saveButtonText}>Save Changes</Text>
              </>
            )}
          </Pressable>
        </View>
      ) : null}
    </Card>
  );
}

export default function AdminCategories() {
  const { user } = useAuth();
  const { theme } = useAppTheme();
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await listServiceCategories(true);
    setCategories(result.categories);
    setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const stats = useMemo(() => {
    const active = categories.filter((c) => c.is_active).length;
    return { total: categories.length, active, inactive: categories.length - active };
  }, [categories]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
    );
  }, [categories, query]);

  async function handleSaveCategory(
    id: ServiceCategory['id'],
    patch: { label: string; description: string; is_active: boolean }
  ): Promise<boolean> {
    const { error: saveError } = await updateServiceCategory(id, patch);
    if (saveError) {
      customAlert.error('Could not save category', saveError);
      return false;
    }

    if (user) {
      recordAdminActivity({
        actor_id: user.id,
        action: 'updated category',
        entity_type: 'service_category',
        entity_id: id,
        details: { label: patch.label, is_active: patch.is_active },
      }).catch(() => {});
    }

    customAlert.success('Saved', `Category "${patch.label}" updated successfully.`);
    load();
    return true;
  }

  async function handleRestoreMissing() {
    const existingIds = new Set(categories.map((c) => c.id));
    const missing = DEFAULT_CATEGORIES.filter((c) => !existingIds.has(c.id));

    if (missing.length === 0) {
      customAlert.info(
        'All Standard Categories Present',
        'All 7 standard roadside service categories already exist.'
      );
      return;
    }

    setLoading(true);
    for (const item of missing) {
      await upsertServiceCategory({
        id: item.id,
        label: item.label,
        description: item.description,
        is_active: true,
      });
    }

    if (user) {
      recordAdminActivity({
        actor_id: user.id,
        action: 'restored default categories',
        entity_type: 'service_category',
        details: { restored_count: missing.length },
      }).catch(() => {});
    }

    customAlert.success('Restored', `Added ${missing.length} missing standard categories.`);
    load();
  }

  if (loading) {
    return (
      <Screen>
        <LoadingState label="Loading service categories…" />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={theme.colors.primary}
          />
        }>
        <AdminSubscreenHeader
          title="Service Categories"
          subtitle="Configure customer-facing labels, descriptions, and active status."
          rightAction={
            <AdminIconButton
              icon="refresh-outline"
              label="Restore"
              tone="primary"
              onPress={handleRestoreMissing}
            />
          }
        />

        <View style={styles.kpiRow}>
          <KpiCard label="Total" value={stats.total} icon="grid" tone="primary" />
          <KpiCard label="Active" value={stats.active} icon="checkmark-circle" tone="success" />
          <KpiCard label="Disabled" value={stats.inactive} icon="pause-circle" tone="muted" />
        </View>

        <AdminSearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Search category name, key, or description…"
        />

        <ErrorText message={error} />

        {categories.length === 0 ? (
          <Card>
            <EmptyState message="No service categories found in the database." />
            <PrimaryButton label="Restore 7 standard categories" onPress={handleRestoreMissing} />
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <EmptyState message="No categories match your search." />
          </Card>
        ) : (
          filtered.map((category) => (
            <CategoryItemCard
              key={`${category.id}-${category.updated_at}`}
              category={category}
              onSave={handleSaveCategory}
            />
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  card: {
    padding: 14,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    marginBottom: 2,
  },
  statusToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  input: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 58,
    textAlignVertical: 'top',
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  resetButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  resetButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
  },
  saveButtonText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '800',
  },
});
