import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import AdminSubscreenHeader from '@/components/admin-subscreen-header';
import {
  AdminIconButton,
  AdminSearchBar,
  FilterChipRow,
  StatusPill,
  type PillTone,
} from '@/components/admin-ui';
import { customAlert } from '@/components/custom-alert';
import { Card, EmptyState, ErrorText, LoadingState, Screen } from '@/components/ui';
import { exportRowsToCsv, formatRelativeTime, listAdminActivity } from '@/lib/admin';
import type { AdminActivityLog } from '@/lib/types';
import { useAppTheme } from '@/providers/theme-provider';

const ENTITY_FILTERS = [
  'all',
  'profile',
  'mechanic_profile',
  'service_request',
  'service_category',
  'support_ticket',
  'rating',
  'announcement',
] as const;

type EntityFilter = (typeof ENTITY_FILTERS)[number];

function entityMeta(entity: string): {
  icon: keyof typeof Ionicons.glyphMap;
  tone: PillTone;
  label: string;
} {
  switch (entity) {
    case 'profile':
      return { icon: 'person-outline', tone: 'primary', label: 'User' };
    case 'mechanic_profile':
      return { icon: 'shield-checkmark-outline', tone: 'success', label: 'Mechanic' };
    case 'service_request':
      return { icon: 'car-outline', tone: 'warning', label: 'Request' };
    case 'service_category':
      return { icon: 'grid-outline', tone: 'primary', label: 'Category' };
    case 'support_ticket':
      return { icon: 'chatbubbles-outline', tone: 'yellow', label: 'Ticket' };
    case 'rating':
      return { icon: 'star-outline', tone: 'danger', label: 'Review' };
    case 'announcement':
      return { icon: 'megaphone-outline', tone: 'purple', label: 'Broadcast' };
    default:
      return { icon: 'time-outline', tone: 'muted', label: entity.replace(/_/g, ' ') };
  }
}

export default function AdminActivity() {
  const { theme } = useAppTheme();
  const [activities, setActivities] = useState<AdminActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<EntityFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const load = useCallback(async () => {
    const result = await listAdminActivity(250);
    setActivities(result.activities);
    setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const filteredActivities = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return activities.filter((item) => {
      if (selectedEntity !== 'all' && item.entity_type !== selectedEntity) return false;
      if (!query) return true;
      return (
        item.action.toLowerCase().includes(query) ||
        item.entity_type.toLowerCase().includes(query) ||
        (item.entity_id ?? '').toLowerCase().includes(query) ||
        JSON.stringify(item.details).toLowerCase().includes(query)
      );
    });
  }, [activities, selectedEntity, searchQuery]);

  async function handleExport() {
    if (filteredActivities.length === 0) {
      customAlert.info('Nothing to export', 'No audit records match your filters.');
      return;
    }
    const res = await exportRowsToCsv(
      `autocares-audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Timestamp', 'Entity Type', 'Action', 'Target ID', 'Details'],
      filteredActivities.map((a) => [
        a.created_at,
        a.entity_type,
        a.action,
        a.entity_id ?? '',
        JSON.stringify(a.details ?? {}),
      ])
    );
    if (res.ok) customAlert.success('Export Ready', res.message);
    else customAlert.error('Export Failed', res.message);
  }

  if (loading) {
    return (
      <Screen>
        <LoadingState label="Loading audit activity logs…" />
      </Screen>
    );
  }

  return (
    <Screen>
      <FlatList
        data={filteredActivities}
        keyExtractor={(item) => item.id}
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
        }
        ListHeaderComponent={
          <View>
            <AdminSubscreenHeader
              title="Activity Audit Logs"
              subtitle="Chronological trail of all administrator actions and changes."
              rightAction={
                <AdminIconButton icon="download-outline" label="CSV" onPress={handleExport} />
              }
            />

            <AdminSearchBar
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search action, target ID, or details…"
            />

            <FilterChipRow<EntityFilter>
              selected={selectedEntity}
              onSelect={setSelectedEntity}
              items={ENTITY_FILTERS.map((f) => ({
                id: f,
                label: f === 'all' ? 'All' : entityMeta(f).label,
                count:
                  f === 'all'
                    ? activities.length
                    : activities.filter((a) => a.entity_type === f).length,
              }))}
            />

            <ErrorText message={error} />
          </View>
        }
        ListEmptyComponent={
          <Card>
            <EmptyState
              message={
                searchQuery || selectedEntity !== 'all'
                  ? 'No activity matches your filters.'
                  : 'No administrator activity has been logged yet.'
              }
            />
          </Card>
        }
        renderItem={({ item }) => {
          const meta = entityMeta(item.entity_type);
          const entries = Object.entries(item.details ?? {}).filter(
            ([, v]) => v !== null && v !== undefined && v !== ''
          );
          return (
            <Card style={styles.card}>
              <View style={styles.topRow}>
                <View style={styles.leftCol}>
                  <StatusPill label={meta.label} tone={meta.tone} icon={meta.icon} />
                  <Text style={[styles.actionText, { color: theme.colors.text }]}>
                    {item.action}
                  </Text>
                </View>
                <Text style={[styles.timestamp, { color: theme.colors.muted }]}>
                  {formatRelativeTime(item.created_at)}
                </Text>
              </View>

              {item.entity_id ? (
                <Text style={[styles.entityIdText, { color: theme.colors.muted }]}>
                  Target: {item.entity_id.slice(0, 16)}
                  {item.entity_id.length > 16 ? '…' : ''}
                </Text>
              ) : null}

              {entries.length > 0 ? (
                <View
                  style={[
                    styles.detailsBox,
                    { backgroundColor: theme.colors.surfaceSubtle },
                  ]}>
                  {entries.map(([key, value]) => (
                    <View key={key} style={styles.detailRow}>
                      <Text style={[styles.detailKey, { color: theme.colors.muted }]}>
                        {key.replace(/_/g, ' ')}:
                      </Text>
                      <Text style={[styles.detailVal, { color: theme.colors.text }]}>
                        {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 13,
    marginBottom: 9,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 4,
  },
  leftCol: {
    flex: 1,
    gap: 5,
  },
  actionText: {
    fontSize: 14.5,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  timestamp: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  entityIdText: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginBottom: 6,
  },
  detailsBox: {
    borderRadius: 10,
    padding: 9,
    gap: 4,
    marginTop: 2,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  detailKey: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  detailVal: {
    fontSize: 11.5,
    flex: 1,
  },
});
