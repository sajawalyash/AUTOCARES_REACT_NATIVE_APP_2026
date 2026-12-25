import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  AdminDetailModal,
  AdminHeader,
  AdminIconButton,
  AdminSearchBar,
  DetailFieldRow,
  FilterChipRow,
  KpiCard,
  StatusPill,
  type PillTone,
} from '../../../components/admin-ui';
import { customAlert } from '../../../components/custom-alert';
import { Card, EmptyState, ErrorText, LoadingState, Screen } from '../../../components/ui';
import { useProblemLabels } from '../../../hooks/use-problem-labels';
import { exportRowsToCsv, formatRelativeTime, recordAdminActivity } from '../../../lib/admin';
import { formatPKR } from '../../../lib/payments';
import { cancelRequest, listAllRequests, setRequestDisputeFlag } from '../../../lib/requests';
import type { ServiceRequest } from '../../../lib/types';
import { FIXED_DIAGNOSIS_FEE, STATUS_LABELS } from '../../../lib/types';
import { useAuth } from '../../../providers/auth-provider';
import { useAppTheme } from '../../../providers/theme-provider';

type Filter = 'all' | 'active' | 'sos' | 'disputes' | 'completed' | 'cancelled';

const ACTIVE_STATUSES = ['pending', 'accepted', 'on_the_way', 'en_route', 'arrived', 'in_progress'];

function statusTone(status: ServiceRequest['status']): PillTone {
  switch (status) {
    case 'completed':
      return 'success';
    case 'cancelled':
    case 'rejected':
      return 'muted';
    case 'pending':
      return 'yellow';
    case 'on_the_way':
    case 'en_route':
    case 'in_progress':
      return 'warning';
    default:
      return 'primary';
  }
}

export default function AdminOversight() {
  const { user } = useAuth();
  const { theme } = useAppTheme();
  const { problemLabels, categoryError } = useProblemLabels();
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ServiceRequest | null>(null);

  const load = useCallback(async () => {
    const result = await listAllRequests();
    setRequests(result.requests);
    setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const counts = useMemo(() => {
    let active = 0;
    let sos = 0;
    let disputes = 0;
    let completed = 0;
    let cancelled = 0;
    for (const r of requests) {
      if (ACTIVE_STATUSES.includes(r.status)) active++;
      if (r.is_sos) sos++;
      if (r.dispute_flag) disputes++;
      if (r.status === 'completed') completed++;
      if (r.status === 'cancelled') cancelled++;
    }
    return { all: requests.length, active, sos, disputes, completed, cancelled };
  }, [requests]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return requests.filter((r) => {
      if (filter === 'cancelled' && r.status !== 'cancelled') return false;
      if (filter === 'completed' && r.status !== 'completed') return false;
      if (filter === 'disputes' && !r.dispute_flag) return false;
      if (filter === 'sos' && !r.is_sos) return false;
      if (filter === 'active' && !ACTIVE_STATUSES.includes(r.status)) return false;

      if (!q) return true;
      const label = (problemLabels[r.problem_type] ?? r.problem_type).toLowerCase();
      return (
        label.includes(q) ||
        (r.profiles?.full_name ?? '').toLowerCase().includes(q) ||
        (r.customer_phone ?? '').toLowerCase().includes(q) ||
        (r.customer_address ?? '').toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  }, [requests, filter, query, problemLabels]);

  function confirmToggleDispute(item: ServiceRequest) {
    const flag = !item.dispute_flag;
    customAlert.confirm(
      flag ? 'Flag Dispute?' : 'Clear Dispute Flag?',
      flag
        ? 'Mark this service request as disputed for investigation?'
        : 'Mark this dispute as resolved and clear the warning flag?',
      async () => {
        setBusyId(item.id);
        const result = await setRequestDisputeFlag(item.id, flag);
        setBusyId(null);
        if (result.error) {
          customAlert.error('Update Failed', result.error);
          return;
        }
        setRequests((prev) =>
          prev.map((r) => (r.id === item.id ? { ...r, dispute_flag: flag } : r))
        );
        setSelected((prev) => (prev?.id === item.id ? { ...prev, dispute_flag: flag } : prev));
        if (user) {
          recordAdminActivity({
            actor_id: user.id,
            action: flag ? 'flagged request dispute' : 'cleared request dispute',
            entity_type: 'service_request',
            entity_id: item.id,
          }).catch(() => {});
        }
        customAlert.success(
          flag ? 'Dispute Flagged' : 'Dispute Cleared',
          `Request #${item.id.slice(0, 8)} updated.`
        );
      },
      undefined,
      flag ? 'Flag Dispute' : 'Clear Flag',
      'Cancel',
      flag
    );
  }

  function confirmForceCancel(item: ServiceRequest) {
    customAlert.confirm(
      'Cancel Service Request?',
      `Force-cancel request #${item.id.slice(0, 8)}? Both customer and mechanic will be notified.`,
      async () => {
        setBusyId(item.id);
        const result = await cancelRequest(item.id);
        setBusyId(null);
        if (result.error) {
          customAlert.error('Cancel Failed', result.error);
          return;
        }
        setRequests((prev) =>
          prev.map((r) => (r.id === item.id ? { ...r, status: 'cancelled' } : r))
        );
        setSelected((prev) => (prev?.id === item.id ? { ...prev, status: 'cancelled' } : prev));
        if (user) {
          recordAdminActivity({
            actor_id: user.id,
            action: 'cancelled request',
            entity_type: 'service_request',
            entity_id: item.id,
            details: { previous_status: item.status },
          }).catch(() => {});
        }
        customAlert.success('Request Cancelled', 'The service request has been cancelled.');
      },
      undefined,
      'Force Cancel',
      'Keep Request',
      true
    );
  }

  async function handleExport() {
    if (filtered.length === 0) {
      customAlert.info('Nothing to export', 'No requests match your current filters.');
      return;
    }
    const res = await exportRowsToCsv(
      `autocares-requests-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ID', 'Problem', 'Status', 'SOS', 'Dispute', 'Customer', 'Phone', 'Address', 'Cost PKR', 'Created'],
      filtered.map((r) => [
        r.id,
        problemLabels[r.problem_type] ?? r.problem_type,
        r.status,
        r.is_sos ? 'Yes' : 'No',
        r.dispute_flag ? 'Yes' : 'No',
        r.profiles?.full_name ?? '',
        r.customer_phone ?? '',
        r.customer_address ?? '',
        r.final_cost ?? '',
        r.created_at,
      ])
    );
    if (res.ok) customAlert.success('Export Ready', res.message);
    else customAlert.error('Export Failed', res.message);
  }

  function callPhone(phone?: string | null) {
    if (!phone) return;
    Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => {
      customAlert.error('Call Unavailable', `Could not launch dialer for ${phone}.`);
    });
  }

  if (loading) {
    return (
      <Screen>
        <LoadingState label="Loading service requests…" />
      </Screen>
    );
  }

  return (
    <Screen safeBottom={false}>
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
            <AdminHeader
              title="Service Oversight"
              subtitle="Live dispatch monitor, SOS alerts, and dispute resolution."
              badge={
                counts.disputes > 0
                  ? `${counts.disputes} DISPUTES`
                  : counts.active > 0
                  ? `${counts.active} ACTIVE`
                  : 'LIVE'
              }
              rightAction={
                <AdminIconButton icon="download-outline" label="CSV" onPress={handleExport} />
              }
            />

            <View style={styles.kpiRow}>
              <KpiCard
                label="Active"
                value={counts.active}
                icon="pulse"
                tone="primary"
                active={filter === 'active'}
                onPress={() => setFilter('active')}
              />
              <KpiCard
                label="SOS"
                value={counts.sos}
                icon="warning"
                tone="warning"
                active={filter === 'sos'}
                onPress={() => setFilter('sos')}
              />
              <KpiCard
                label="Disputes"
                value={counts.disputes}
                icon="flag"
                tone="danger"
                active={filter === 'disputes'}
                onPress={() => setFilter('disputes')}
              />
              <KpiCard
                label="Completed"
                value={counts.completed}
                icon="checkmark-done"
                tone="success"
                active={filter === 'completed'}
                onPress={() => setFilter('completed')}
              />
            </View>

            <AdminSearchBar
              value={query}
              onChangeText={setQuery}
              placeholder="Search problem, customer, address, or ID…"
            />

            <FilterChipRow<Filter>
              selected={filter}
              onSelect={setFilter}
              items={[
                { id: 'all', label: 'All', count: counts.all },
                { id: 'active', label: 'Active', count: counts.active },
                { id: 'sos', label: 'SOS', count: counts.sos },
                { id: 'disputes', label: 'Disputes', count: counts.disputes },
                { id: 'completed', label: 'Completed', count: counts.completed },
                { id: 'cancelled', label: 'Cancelled', count: counts.cancelled },
              ]}
            />

            <ErrorText message={error} />
            <ErrorText message={categoryError} />
          </View>
        }
        ListEmptyComponent={
          <Card>
            <EmptyState message="No service requests match your current filter." />
          </Card>
        }
        renderItem={({ item }) => {
          const isBusy = busyId === item.id;
          const accentColor = item.dispute_flag
            ? '#DC2626'
            : item.is_sos
            ? '#FF9800'
            : item.status === 'completed'
            ? '#16A34A'
            : item.status === 'cancelled'
            ? theme.colors.muted
            : theme.colors.primary;

          const totalCost = (item.diagnosis_fee ?? FIXED_DIAGNOSIS_FEE) + (item.repair_charges ?? item.final_cost ?? 0);

          return (
            <Pressable
              onPress={() => setSelected(item)}
              style={({ pressed }) => [pressed && { opacity: 0.92 }]}>
              <Card style={[styles.card, { borderLeftWidth: 4, borderLeftColor: accentColor }]}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <View style={styles.titleRow}>
                      <Text
                        style={[styles.problemText, { color: theme.colors.text }]}
                        numberOfLines={1}>
                        {problemLabels[item.problem_type] ?? item.problem_type}
                      </Text>
                      {item.is_sos ? (
                        <StatusPill label="SOS" tone="danger" icon="warning-outline" />
                      ) : null}
                      {item.dispute_flag ? (
                        <StatusPill label="Dispute" tone="danger" icon="flag" />
                      ) : null}
                    </View>
                    <Text style={[styles.subText, { color: theme.colors.muted }]}>
                      #{item.id.slice(0, 8)} · {formatRelativeTime(item.created_at)}
                    </Text>
                  </View>
                  <StatusPill label={STATUS_LABELS[item.status]} tone={statusTone(item.status)} dot />
                </View>

                <View style={styles.metaGrid}>
                  <View style={styles.metaItem}>
                    <Ionicons name="person-outline" size={13} color={theme.colors.muted} />
                    <Text style={[styles.metaItemText, { color: theme.colors.text }]} numberOfLines={1}>
                      {item.profiles?.full_name || 'Customer'}
                    </Text>
                  </View>
                  {item.vehicles ? (
                    <View style={styles.metaItem}>
                      <Ionicons name="car-outline" size={13} color={theme.colors.muted} />
                      <Text style={[styles.metaItemText, { color: theme.colors.text }]} numberOfLines={1}>
                        {[item.vehicles.make, item.vehicles.model].filter(Boolean).join(' ') ||
                          item.vehicles.vehicle_type ||
                          'Vehicle'}
                      </Text>
                    </View>
                  ) : null}
                  {item.customer_address ? (
                    <View style={styles.metaItem}>
                      <Ionicons name="location-outline" size={13} color={theme.colors.muted} />
                      <Text
                        style={[styles.metaItemText, { color: theme.colors.textSecondary }]}
                        numberOfLines={1}>
                        {item.customer_address}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={[styles.cardFooter, { borderTopColor: theme.colors.divider }]}>
                  <View style={styles.costRow}>
                    <Text style={[styles.costText, { color: theme.colors.text }]}>
                      {item.final_cost != null || item.repair_charges != null
                        ? formatPKR(totalCost)
                        : `Diag ${formatPKR(item.diagnosis_fee ?? FIXED_DIAGNOSIS_FEE)}`}
                    </Text>
                    {item.diagnosis_payment_status === 'paid' ? (
                      <StatusPill label="Paid" tone="success" />
                    ) : null}
                  </View>

                  <View style={styles.footerBtns}>
                    {isBusy ? (
                      <ActivityIndicator size="small" color={theme.colors.primary} />
                    ) : (
                      <>
                        <AdminIconButton
                          icon="eye-outline"
                          onPress={() => setSelected(item)}
                        />
                        <AdminIconButton
                          icon={item.dispute_flag ? 'checkmark-done-outline' : 'flag-outline'}
                          label={item.dispute_flag ? 'Clear' : 'Dispute'}
                          tone={item.dispute_flag ? 'success' : 'warning'}
                          onPress={() => confirmToggleDispute(item)}
                        />
                      </>
                    )}
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        }}
      />

      <AdminDetailModal
        visible={Boolean(selected)}
        title={selected ? problemLabels[selected.problem_type] ?? selected.problem_type : 'Request'}
        subtitle={selected ? `Request #${selected.id.slice(0, 8)} · ${STATUS_LABELS[selected.status]}` : undefined}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={() => confirmToggleDispute(selected)}
                disabled={busyId === selected.id}
                style={[
                  styles.modalBtn,
                  { backgroundColor: selected.dispute_flag ? '#16A34A' : '#FF9800' },
                ]}>
                <Ionicons
                  name={selected.dispute_flag ? 'checkmark-circle-outline' : 'flag-outline'}
                  size={16}
                  color="#FFFFFF"
                />
                <Text style={styles.modalBtnText}>
                  {selected.dispute_flag ? 'Clear Dispute' : 'Flag Dispute'}
                </Text>
              </Pressable>

              {ACTIVE_STATUSES.includes(selected.status) ? (
                <Pressable
                  onPress={() => confirmForceCancel(selected)}
                  disabled={busyId === selected.id}
                  style={[styles.modalBtn, { backgroundColor: '#DC2626' }]}>
                  <Ionicons name="close-circle-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.modalBtnText}>Force Cancel</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null
        }>
        {selected ? (
          <View>
            <View style={styles.modalBadges}>
              <StatusPill label={STATUS_LABELS[selected.status]} tone={statusTone(selected.status)} dot />
              {selected.is_sos ? <StatusPill label="Emergency SOS" tone="danger" icon="warning" /> : null}
              {selected.dispute_flag ? <StatusPill label="Disputed" tone="danger" icon="flag" /> : null}
              {selected.customer_phone ? (
                <AdminIconButton
                  icon="call-outline"
                  label="Call Customer"
                  tone="primary"
                  onPress={() => callPhone(selected.customer_phone)}
                />
              ) : null}
            </View>

            <DetailFieldRow
              icon="person-outline"
              label="Customer"
              value={selected.profiles?.full_name || 'Unknown'}
            />
            <DetailFieldRow
              icon="call-outline"
              label="Phone"
              value={selected.customer_phone || 'Not provided'}
            />
            <DetailFieldRow
              icon="location-outline"
              label="Location"
              value={
                selected.customer_address ||
                (selected.customer_lat != null && selected.customer_lng != null
                  ? `${selected.customer_lat.toFixed(5)}, ${selected.customer_lng.toFixed(5)}`
                  : 'No location captured')
              }
            />
            <DetailFieldRow
              icon="cash-outline"
              label="Diagnosis Fee"
              value={`${formatPKR(selected.diagnosis_fee ?? FIXED_DIAGNOSIS_FEE)} (${
                selected.diagnosis_payment_status ?? 'pending'
              })`}
            />
            {selected.repair_charges != null || selected.final_cost != null ? (
              <DetailFieldRow
                icon="receipt-outline"
                label="Repair Charges"
                value={`${formatPKR(selected.repair_charges ?? selected.final_cost)} (${
                  selected.repair_payment_status ?? 'pending'
                })`}
              />
            ) : null}
            {selected.description ? (
              <DetailFieldRow icon="chatbox-outline" label="Customer Note" value={selected.description} />
            ) : null}
            {selected.diagnosis ? (
              <DetailFieldRow icon="medkit-outline" label="Diagnosis" value={selected.diagnosis} />
            ) : null}
            {selected.work_performed ? (
              <DetailFieldRow icon="build-outline" label="Work Performed" value={selected.work_performed} />
            ) : null}
            <DetailFieldRow
              icon="calendar-outline"
              label="Created"
              value={new Date(selected.created_at).toLocaleString()}
            />
            <DetailFieldRow icon="finger-print-outline" label="Request ID" value={selected.id} mono />
          </View>
        ) : null}
      </AdminDetailModal>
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
    padding: 13,
    marginBottom: 10,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  problemText: {
    fontSize: 15,
    fontWeight: '800',
  },
  subText: {
    fontSize: 11.5,
    marginTop: 2,
    fontWeight: '500',
  },
  metaGrid: {
    marginTop: 9,
    gap: 4,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaItemText: {
    fontSize: 12.5,
    fontWeight: '500',
    flex: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
    paddingTop: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  costRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  costText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  footerBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modalBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 12,
  },
  modalBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
