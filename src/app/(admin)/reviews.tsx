import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import AdminSubscreenHeader from '@/components/admin-subscreen-header';
import {
  AdminIconButton,
  AdminSearchBar,
  FilterChipRow,
  HorizontalBarRow,
} from '@/components/admin-ui';
import { Avatar } from '@/components/avatar';
import { customAlert } from '@/components/custom-alert';
import { Card, EmptyState, ErrorText, LoadingState, Screen } from '@/components/ui';
import {
  deleteAdminRating,
  formatRelativeTime,
  listAdminRatings,
  recordAdminActivity,
  type AdminRating,
} from '@/lib/admin';
import { useAuth } from '@/providers/auth-provider';
import { useAppTheme } from '@/providers/theme-provider';

type StarFilter = 'all' | 'low' | 'mid' | 'high';

function StarRating({ stars }: { stars: number }) {
  const { theme } = useAppTheme();
  return (
    <View style={styles.starRow}>
      {[1, 2, 3, 4, 5].map((index) => (
        <Ionicons
          key={index}
          name={index <= stars ? 'star' : 'star-outline'}
          size={15}
          color={index <= stars ? '#F59E0B' : theme.colors.muted}
        />
      ))}
      <Text style={styles.starText}>{stars}.0</Text>
    </View>
  );
}

export default function AdminReviews() {
  const { user } = useAuth();
  const { theme } = useAppTheme();
  const [ratings, setRatings] = useState<AdminRating[]>([]);
  const [filter, setFilter] = useState<StarFilter>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await listAdminRatings();
    setRatings(result.ratings);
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
    const total = ratings.length;
    const avg =
      total > 0 ? ratings.reduce((sum, r) => sum + Number(r.stars || 0), 0) / total : 0;
    const dist = [5, 4, 3, 2, 1].map((s) => ({
      stars: s,
      count: ratings.filter((r) => Math.round(r.stars) === s).length,
    }));
    const low = ratings.filter((r) => r.stars <= 2).length;
    const mid = ratings.filter((r) => r.stars === 3).length;
    const high = ratings.filter((r) => r.stars >= 4).length;
    return { total, avg, dist, low, mid, high };
  }, [ratings]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ratings.filter((r) => {
      if (filter === 'low' && r.stars > 2) return false;
      if (filter === 'mid' && r.stars !== 3) return false;
      if (filter === 'high' && r.stars < 4) return false;
      if (!q) return true;
      return (
        (r.comment ?? '').toLowerCase().includes(q) ||
        (r.customer?.full_name ?? '').toLowerCase().includes(q) ||
        (r.mechanic?.full_name ?? '').toLowerCase().includes(q) ||
        r.request_id.toLowerCase().includes(q)
      );
    });
  }, [ratings, filter, query]);

  function moderate(rating: AdminRating) {
    customAlert.confirm(
      'Remove Review?',
      "This will permanently delete the review and recalculate the mechanic's rating average.",
      async () => {
        setDeletingId(rating.id);
        const result = await deleteAdminRating(rating.id);
        setDeletingId(null);

        if (result.error) {
          customAlert.error('Could not remove review', result.error);
          return;
        }

        setRatings((prev) => prev.filter((r) => r.id !== rating.id));

        if (user) {
          recordAdminActivity({
            actor_id: user.id,
            action: 'deleted rating',
            entity_type: 'rating',
            entity_id: rating.id,
            details: {
              stars: rating.stars,
              customer: rating.customer?.full_name || rating.customer_id,
              mechanic: rating.mechanic?.full_name || rating.mechanic_id,
            },
          }).catch(() => {});
        }

        customAlert.success('Review Deleted', 'The review has been removed.');
      },
      undefined,
      'Delete Review',
      'Keep Review',
      true
    );
  }

  if (loading) {
    return (
      <Screen>
        <LoadingState label="Loading user reviews…" />
      </Screen>
    );
  }

  return (
    <Screen>
      <FlatList
        data={filtered}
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
              title="Review Moderation"
              subtitle="Inspect rating trends and remove abusive or fraudulent feedback."
            />

            {/* Rating Distribution Overview */}
            <Card style={styles.summaryCard}>
              <View style={styles.summaryLeft}>
                <Text style={[styles.avgNum, { color: theme.colors.text }]}>
                  {stats.avg.toFixed(1)}
                </Text>
                <StarRating stars={Math.round(stats.avg)} />
                <Text style={[styles.totalTxt, { color: theme.colors.muted }]}>
                  {stats.total} {stats.total === 1 ? 'review' : 'reviews'}
                </Text>
              </View>
              <View style={[styles.summaryDivider, { backgroundColor: theme.colors.border }]} />
              <View style={styles.summaryRight}>
                {stats.dist.map((row) => (
                  <HorizontalBarRow
                    key={row.stars}
                    label={`${row.stars} ★`}
                    value={row.count}
                    maxValue={Math.max(1, stats.total)}
                    displayRight={String(row.count)}
                    color={row.stars >= 4 ? '#16A34A' : row.stars === 3 ? '#F59E0B' : '#EF4444'}
                  />
                ))}
              </View>
            </Card>

            <AdminSearchBar
              value={query}
              onChangeText={setQuery}
              placeholder="Search comment, customer, or mechanic…"
            />

            <FilterChipRow<StarFilter>
              selected={filter}
              onSelect={setFilter}
              items={[
                { id: 'all', label: 'All', count: stats.total },
                { id: 'low', label: '1–2★ Low', count: stats.low },
                { id: 'mid', label: '3★ Mid', count: stats.mid },
                { id: 'high', label: '4–5★ High', count: stats.high },
              ]}
            />

            <ErrorText message={error} />
          </View>
        }
        ListEmptyComponent={
          <Card>
            <EmptyState message="No reviews match your filter." />
          </Card>
        }
        renderItem={({ item }) => {
          const isDeleting = deletingId === item.id;
          const customerName = item.customer?.full_name || item.profiles?.full_name || 'Customer';
          const mechanicName = item.mechanic?.full_name || 'Assigned Mechanic';

          return (
            <Card style={styles.card}>
              <View style={styles.cardHeader}>
                <StarRating stars={item.stars} />
                <Text style={[styles.dateText, { color: theme.colors.muted }]}>
                  {formatRelativeTime(item.created_at)}
                </Text>
              </View>

              <View
                style={[
                  styles.partiesRow,
                  { backgroundColor: theme.colors.surfaceSubtle },
                ]}>
                <View style={styles.partyItem}>
                  <Avatar name={customerName} size={30} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.partyLabel, { color: theme.colors.muted }]}>Customer</Text>
                    <Text style={[styles.partyName, { color: theme.colors.text }]} numberOfLines={1}>
                      {customerName}
                    </Text>
                  </View>
                </View>

                <Ionicons name="arrow-forward" size={14} color={theme.colors.muted} />

                <View style={styles.partyItem}>
                  <Avatar name={mechanicName} size={30} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.partyLabel, { color: theme.colors.muted }]}>Mechanic</Text>
                    <Text style={[styles.partyName, { color: theme.colors.text }]} numberOfLines={1}>
                      {mechanicName}
                    </Text>
                  </View>
                </View>
              </View>

              <Text
                style={[
                  styles.commentText,
                  { color: item.comment ? theme.colors.text : theme.colors.muted },
                  !item.comment && { fontStyle: 'normal', fontSize: 12.5 },
                ]}>
                {item.comment ? `"${item.comment}"` : 'No written comment provided.'}
              </Text>

              <View style={[styles.cardFooter, { borderTopColor: theme.colors.divider }]}>
                <Text style={[styles.requestIdText, { color: theme.colors.muted }]}>
                  #{item.request_id.slice(0, 8)}
                </Text>
                <AdminIconButton
                  icon="trash-outline"
                  label={isDeleting ? 'Removing…' : 'Remove'}
                  tone="danger"
                  disabled={isDeleting}
                  onPress={() => moderate(item)}
                />
              </View>
            </Card>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    marginBottom: 12,
    gap: 14,
  },
  summaryLeft: {
    alignItems: 'center',
    minWidth: 92,
  },
  avgNum: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -1,
  },
  totalTxt: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 4,
  },
  summaryDivider: {
    width: 1,
    alignSelf: 'stretch',
  },
  summaryRight: {
    flex: 1,
  },
  card: {
    padding: 14,
    marginBottom: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  starRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  starText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D97706',
    marginLeft: 5,
  },
  dateText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  partiesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 9,
    borderRadius: 12,
    marginBottom: 10,
    gap: 8,
  },
  partyItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  partyLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  partyName: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  commentText: {
    fontSize: 13.5,
    lineHeight: 19,
    fontStyle: 'italic',
    marginBottom: 10,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  requestIdText: {
    fontSize: 11.5,
    fontFamily: 'monospace',
  },
});
