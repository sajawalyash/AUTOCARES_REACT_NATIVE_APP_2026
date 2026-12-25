import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import AdminSubscreenHeader from '@/components/admin-subscreen-header';
import {
  AdminIconButton,
  AdminSearchBar,
  FilterChipRow,
  KpiCard,
  StatusPill,
  type PillTone,
} from '@/components/admin-ui';
import { Avatar } from '@/components/avatar';
import { customAlert } from '@/components/custom-alert';
import { Card, EmptyState, ErrorText, LoadingState, Screen } from '@/components/ui';
import {
  formatRelativeTime,
  listAdminSupportTickets,
  recordAdminActivity,
  updateSupportTicketStatus,
} from '@/lib/admin';
import type { SupportTicket } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';
import { useAppTheme } from '@/providers/theme-provider';

type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
type FilterId = 'all' | TicketStatus;

function ticketTone(status: string): PillTone {
  if (status === 'open') return 'yellow';
  if (status === 'in_progress') return 'warning';
  if (status === 'resolved') return 'success';
  return 'muted';
}

export default function AdminSupport() {
  const { user } = useAuth();
  const { theme } = useAppTheme();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<FilterId>('all');
  const [query, setQuery] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await listAdminSupportTickets();
    setTickets(result.tickets);
    setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function handleSetStatus(ticket: SupportTicket, newStatus: TicketStatus) {
    setUpdatingId(ticket.id);
    const result = await updateSupportTicketStatus(ticket.id, newStatus);
    setUpdatingId(null);

    if (result.error) {
      customAlert.error('Could not update ticket', result.error);
      return;
    }

    setTickets((prev) =>
      prev.map((t) => (t.id === ticket.id ? { ...t, status: newStatus } : t))
    );

    if (user) {
      recordAdminActivity({
        actor_id: user.id,
        action: `set ticket status to ${newStatus}`,
        entity_type: 'support_ticket',
        entity_id: ticket.id,
        details: { previous_status: ticket.status, new_status: newStatus },
      }).catch(() => {});
    }
  }

  function contactPhone(phone?: string | null, whatsapp = false) {
    if (!phone) return;
    const digits = phone.replace(/\D/g, '');
    const url = whatsapp ? `https://wa.me/${digits}` : `tel:${phone.replace(/[^\d+]/g, '')}`;
    Linking.openURL(url).catch(() => {
      customAlert.error('Action Failed', `Could not open ${whatsapp ? 'WhatsApp' : 'dialer'}.`);
    });
  }

  const counts = useMemo(() => {
    const res = { all: tickets.length, open: 0, in_progress: 0, resolved: 0, closed: 0 };
    for (const t of tickets) {
      if (t.status === 'open') res.open++;
      else if (t.status === 'in_progress') res.in_progress++;
      else if (t.status === 'resolved') res.resolved++;
      else if (t.status === 'closed') res.closed++;
    }
    return res;
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      if (selectedFilter !== 'all' && t.status !== selectedFilter) return false;
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        t.message.toLowerCase().includes(q) ||
        (t.profiles?.full_name ?? '').toLowerCase().includes(q) ||
        (t.profiles?.phone ?? '').toLowerCase().includes(q)
      );
    });
  }, [tickets, selectedFilter, query]);

  if (loading) {
    return (
      <Screen>
        <LoadingState label="Loading support tickets…" />
      </Screen>
    );
  }

  return (
    <Screen>
      <FlatList
        data={filteredTickets}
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
              title="Complaints & Support"
              subtitle="Triage user issues, reach out directly, and track resolutions."
            />

            <View style={styles.kpiRow}>
              <KpiCard
                label="Open"
                value={counts.open}
                icon="alert-circle"
                tone="yellow"
                active={selectedFilter === 'open'}
                onPress={() => setSelectedFilter('open')}
              />
              <KpiCard
                label="In Progress"
                value={counts.in_progress}
                icon="hourglass"
                tone="warning"
                active={selectedFilter === 'in_progress'}
                onPress={() => setSelectedFilter('in_progress')}
              />
              <KpiCard
                label="Resolved"
                value={counts.resolved}
                icon="checkmark-done"
                tone="success"
                active={selectedFilter === 'resolved'}
                onPress={() => setSelectedFilter('resolved')}
              />
            </View>

            <AdminSearchBar
              value={query}
              onChangeText={setQuery}
              placeholder="Search subject, message, or sender…"
            />

            <FilterChipRow<FilterId>
              selected={selectedFilter}
              onSelect={setSelectedFilter}
              items={[
                { id: 'all', label: 'All', count: counts.all },
                { id: 'open', label: 'Open', count: counts.open },
                { id: 'in_progress', label: 'In Progress', count: counts.in_progress },
                { id: 'resolved', label: 'Resolved', count: counts.resolved },
                { id: 'closed', label: 'Closed', count: counts.closed },
              ]}
            />

            <ErrorText message={error} />
          </View>
        }
        ListEmptyComponent={
          <Card>
            <EmptyState
              message={
                selectedFilter === 'all' && !query.trim()
                  ? 'No support tickets found.'
                  : 'No tickets match your current filter.'
              }
            />
          </Card>
        }
        renderItem={({ item }) => {
          const isBusy = updatingId === item.id;
          return (
            <Card style={styles.card}>
              <View style={styles.cardHeader}>
                <Avatar
                  url={item.profiles?.avatar_url}
                  name={item.profiles?.full_name || 'User'}
                  size={38}
                />
                <View style={{ flex: 1, marginRight: 6 }}>
                  <Text style={[styles.subjectText, { color: theme.colors.text }]} numberOfLines={2}>
                    {item.subject}
                  </Text>
                  <Text style={[styles.authorText, { color: theme.colors.muted }]}>
                    {item.profiles?.full_name || 'Customer'} · {formatRelativeTime(item.created_at)}
                  </Text>
                </View>
                <StatusPill
                  label={item.status.replace('_', ' ')}
                  tone={ticketTone(item.status)}
                  dot
                />
              </View>

              <View
                style={[
                  styles.messageBox,
                  {
                    backgroundColor: theme.colors.surfaceSubtle,
                    borderLeftColor: theme.colors.primary,
                  },
                ]}>
                <Text style={[styles.messageText, { color: theme.colors.text }]}>{item.message}</Text>
              </View>

              <View style={[styles.actionsBar, { borderTopColor: theme.colors.divider }]}>
                <View style={styles.contactBtns}>
                  {item.profiles?.phone ? (
                    <>
                      <AdminIconButton
                        icon="call-outline"
                        tone="primary"
                        onPress={() => contactPhone(item.profiles?.phone, false)}
                      />
                      <AdminIconButton
                        icon="logo-whatsapp"
                        tone="success"
                        onPress={() => contactPhone(item.profiles?.phone, true)}
                      />
                    </>
                  ) : null}
                </View>

                {isBusy ? (
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                ) : (
                  <View style={styles.statusBtns}>
                    {item.status !== 'in_progress' && item.status !== 'resolved' ? (
                      <AdminIconButton
                        icon="play-outline"
                        label="Progress"
                        tone="warning"
                        onPress={() => handleSetStatus(item, 'in_progress')}
                      />
                    ) : null}
                    {item.status !== 'resolved' ? (
                      <AdminIconButton
                        icon="checkmark-outline"
                        label="Resolve"
                        tone="success"
                        onPress={() => handleSetStatus(item, 'resolved')}
                      />
                    ) : null}
                    {item.status !== 'closed' ? (
                      <AdminIconButton
                        icon="lock-closed-outline"
                        label="Close"
                        onPress={() => handleSetStatus(item, 'closed')}
                      />
                    ) : null}
                    {item.status === 'resolved' || item.status === 'closed' ? (
                      <AdminIconButton
                        icon="reload-outline"
                        label="Reopen"
                        tone="primary"
                        onPress={() => handleSetStatus(item, 'open')}
                      />
                    ) : null}
                  </View>
                )}
              </View>
            </Card>
          );
        }}
      />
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
    marginBottom: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  subjectText: {
    fontSize: 15,
    fontWeight: '800',
  },
  authorText: {
    fontSize: 12,
    marginTop: 2,
  },
  messageBox: {
    borderRadius: 10,
    padding: 11,
    marginBottom: 11,
    borderLeftWidth: 3,
  },
  messageText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  actionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
    flexWrap: 'wrap',
  },
  contactBtns: {
    flexDirection: 'row',
    gap: 6,
  },
  statusBtns: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
});
