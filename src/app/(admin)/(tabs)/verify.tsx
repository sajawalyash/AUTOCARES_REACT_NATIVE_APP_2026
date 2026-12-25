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
  TextInput,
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
} from '../../../components/admin-ui';
import { Avatar } from '../../../components/avatar';
import { customAlert } from '../../../components/custom-alert';
import { Card, EmptyState, ErrorText, LoadingState, Screen } from '../../../components/ui';
import { formatCnic, listAdminMechanicProfiles, recordAdminActivity } from '../../../lib/admin';
import { setVerificationStatus } from '../../../lib/mechanics';
import { createNotification } from '../../../lib/notifications';
import type { AdminMechanicProfile, VerificationStatus } from '../../../lib/types';
import { useAuth } from '../../../providers/auth-provider';
import { useAppTheme } from '../../../providers/theme-provider';

type VerifyFilter = VerificationStatus | 'all';

export default function AdminVerify() {
  const { user } = useAuth();
  const { theme } = useAppTheme();
  const [mechanics, setMechanics] = useState<AdminMechanicProfile[]>([]);
  const [filter, setFilter] = useState<VerifyFilter>('pending');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminMechanicProfile | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const load = useCallback(async () => {
    const result = await listAdminMechanicProfiles();
    setMechanics(result.mechanics);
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
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const m of mechanics) {
      if (m.verification_status === 'pending') pending++;
      else if (m.verification_status === 'approved') approved++;
      else if (m.verification_status === 'rejected') rejected++;
    }
    return { all: mechanics.length, pending, approved, rejected };
  }, [mechanics]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mechanics.filter((m) => {
      if (filter !== 'all' && m.verification_status !== filter) return false;
      if (!q) return true;
      return (
        (m.workshop_name ?? '').toLowerCase().includes(q) ||
        (m.profiles?.full_name ?? '').toLowerCase().includes(q) ||
        (m.cnic_number ?? '').toLowerCase().includes(q) ||
        (m.profiles?.phone ?? '').toLowerCase().includes(q) ||
        (m.mechanic_type ?? '').toLowerCase().includes(q) ||
        (m.specialties ?? []).some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [mechanics, filter, query]);

  async function executeDecision(
    mechanic: AdminMechanicProfile,
    status: 'approved' | 'rejected',
    note?: string
  ) {
    setBusyId(mechanic.user_id);
    const result = await setVerificationStatus(mechanic.user_id, status);
    setBusyId(null);

    if (result.error) {
      customAlert.error('Update Failed', result.error);
      return;
    }

    setMechanics((prev) =>
      prev.map((m) =>
        m.user_id === mechanic.user_id ? { ...m, verification_status: status } : m
      )
    );
    setSelected((prev) =>
      prev?.user_id === mechanic.user_id ? { ...prev, verification_status: status } : prev
    );
    setRejectNote('');

    if (user) {
      recordAdminActivity({
        actor_id: user.id,
        action: status === 'approved' ? 'approved mechanic' : 'rejected mechanic',
        entity_type: 'mechanic_profile',
        entity_id: mechanic.user_id,
        details: {
          workshop: mechanic.workshop_name ?? mechanic.profiles?.full_name ?? null,
          note: note?.trim() || null,
        },
      }).catch(() => {});
    }

    const body =
      status === 'approved'
        ? 'Your mechanic profile was approved. You can now accept roadside assistance jobs.'
        : note?.trim()
        ? `Your mechanic application was rejected. Reason: ${note.trim()}`
        : 'Your mechanic application was rejected. Contact support for details.';

    const notif = await createNotification({
      user_id: mechanic.user_id,
      title: status === 'approved' ? 'Verification Approved 🎉' : 'Application Rejected',
      body,
    });

    if (notif.error) {
      customAlert.warning('Decision saved, notification issue', notif.error);
    } else {
      customAlert.success(
        status === 'approved' ? 'Mechanic Approved' : 'Application Rejected',
        `${mechanic.workshop_name || mechanic.profiles?.full_name || 'Mechanic'} has been ${status} and notified.`
      );
    }
  }

  function confirmDecision(mechanic: AdminMechanicProfile, status: 'approved' | 'rejected') {
    const label = mechanic.workshop_name || mechanic.profiles?.full_name || 'this mechanic';
    customAlert.confirm(
      status === 'approved' ? 'Approve Mechanic?' : 'Reject Application?',
      status === 'approved'
        ? `Verify ${label} so they can go online and accept customer jobs?`
        : `Reject ${label}'s application and send a notification?`,
      () => executeDecision(mechanic, status, status === 'rejected' ? rejectNote : undefined),
      undefined,
      status === 'approved' ? 'Approve' : 'Reject',
      'Cancel',
      status === 'rejected'
    );
  }

  function statusTone(status: VerificationStatus) {
    if (status === 'approved') return 'success';
    if (status === 'rejected') return 'danger';
    return 'yellow';
  }

  function contactPhone(phone?: string | null, whatsapp = false) {
    if (!phone) return;
    const digits = phone.replace(/\D/g, '');
    const url = whatsapp ? `https://wa.me/${digits}` : `tel:${phone.replace(/[^\d+]/g, '')}`;
    Linking.openURL(url).catch(() => {
      customAlert.error('Action Failed', `Could not open ${whatsapp ? 'WhatsApp' : 'dialer'}.`);
    });
  }

  if (loading) {
    return (
      <Screen>
        <LoadingState label="Loading mechanic applications…" />
      </Screen>
    );
  }

  return (
    <Screen safeBottom={false}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.user_id}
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
              title="Mechanic Verification"
              subtitle="Review CNIC credentials, workshop details, and approve providers."
              badge={counts.pending > 0 ? `${counts.pending} PENDING` : 'UP TO DATE'}
            />

            <View style={styles.kpiRow}>
              <KpiCard
                label="Pending Review"
                value={counts.pending}
                icon="time"
                tone="yellow"
                active={filter === 'pending'}
                onPress={() => setFilter('pending')}
              />
              <KpiCard
                label="Approved"
                value={counts.approved}
                icon="shield-checkmark"
                tone="success"
                active={filter === 'approved'}
                onPress={() => setFilter('approved')}
              />
              <KpiCard
                label="Rejected"
                value={counts.rejected}
                icon="close-circle"
                tone="danger"
                active={filter === 'rejected'}
                onPress={() => setFilter('rejected')}
              />
            </View>

            <AdminSearchBar
              value={query}
              onChangeText={setQuery}
              placeholder="Search workshop, name, CNIC, or specialty…"
            />

            <FilterChipRow<VerifyFilter>
              selected={filter}
              onSelect={setFilter}
              items={[
                { id: 'pending', label: 'Pending', count: counts.pending },
                { id: 'approved', label: 'Approved', count: counts.approved },
                { id: 'rejected', label: 'Rejected', count: counts.rejected },
                { id: 'all', label: 'All', count: counts.all },
              ]}
            />

            <ErrorText message={error} />
          </View>
        }
        ListEmptyComponent={
          <Card>
            <EmptyState
              message={
                query.trim()
                  ? 'No mechanic applications match your search.'
                  : filter === 'pending'
                  ? 'All caught up! No pending mechanic applications.'
                  : `No ${filter} mechanic applications.`
              }
            />
          </Card>
        }
        renderItem={({ item }) => {
          const isBusy = busyId === item.user_id;
          const displayName = item.workshop_name || item.profiles?.full_name || 'Mechanic';
          const ownerName = item.profiles?.full_name;
          return (
            <Pressable
              onPress={() => {
                setRejectNote('');
                setSelected(item);
              }}
              style={({ pressed }) => [pressed && { opacity: 0.92 }]}>
              <Card style={styles.card}>
                <View style={styles.topRow}>
                  <Avatar url={item.profiles?.avatar_url} name={displayName} size={48} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.titleRow}>
                      <Text
                        style={[styles.workshopName, { color: theme.colors.text }]}
                        numberOfLines={1}>
                        {displayName}
                      </Text>
                      <StatusPill
                        label={item.verification_status}
                        tone={statusTone(item.verification_status)}
                        dot
                      />
                    </View>
                    {ownerName && item.workshop_name ? (
                      <Text style={[styles.ownerText, { color: theme.colors.muted }]}>
                        Owner: {ownerName}
                      </Text>
                    ) : null}
                    <View style={styles.tagRow}>
                      {item.mechanic_type ? (
                        <StatusPill label={item.mechanic_type} tone="primary" icon="car-outline" />
                      ) : null}
                      <StatusPill
                        label={`${item.experience_years}y exp`}
                        tone="muted"
                        icon="briefcase-outline"
                      />
                      <StatusPill
                        label={`${item.service_radius_km} km`}
                        tone="muted"
                        icon="navigate-outline"
                      />
                    </View>
                  </View>
                </View>

                <View
                  style={[
                    styles.infoBox,
                    { backgroundColor: theme.colors.surfaceSubtle, borderColor: theme.colors.border },
                  ]}>
                  <View style={styles.infoItem}>
                    <Ionicons name="card-outline" size={14} color={theme.colors.primary} />
                    <Text style={[styles.infoLabel, { color: theme.colors.muted }]}>CNIC:</Text>
                    <Text
                      selectable
                      style={[styles.infoValue, { color: theme.colors.text, fontWeight: '700' }]}>
                      {formatCnic(item.cnic_number)}
                    </Text>
                  </View>
                  <View style={styles.infoItem}>
                    <Ionicons name="time-outline" size={14} color={theme.colors.primary} />
                    <Text style={[styles.infoLabel, { color: theme.colors.muted }]}>Hours:</Text>
                    <Text style={[styles.infoValue, { color: theme.colors.text }]}>
                      {item.working_hours || 'Not specified'}
                    </Text>
                  </View>
                  {item.average_rating > 0 || item.completed_jobs > 0 ? (
                    <View style={styles.infoItem}>
                      <Ionicons name="star" size={13} color="#F59E0B" />
                      <Text style={[styles.infoValue, { color: theme.colors.text }]}>
                        {Number(item.average_rating || 0).toFixed(1)} ({item.rating_count}) ·{' '}
                        {item.completed_jobs} jobs done
                      </Text>
                    </View>
                  ) : null}
                </View>

                {item.specialties?.length ? (
                  <View style={styles.specialtiesRow}>
                    {item.specialties.slice(0, 4).map((sp) => (
                      <View
                        key={sp}
                        style={[
                          styles.specialtyChip,
                          {
                            backgroundColor: theme.colors.primaryLight,
                            borderColor: theme.colors.primarySubtle,
                          },
                        ]}>
                        <Text style={[styles.specialtyText, { color: theme.colors.primary }]}>
                          {sp.replace(/_/g, ' ')}
                        </Text>
                      </View>
                    ))}
                    {item.specialties.length > 4 ? (
                      <Text style={[styles.moreText, { color: theme.colors.muted }]}>
                        +{item.specialties.length - 4} more
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                <View style={[styles.actionsRow, { borderTopColor: theme.colors.divider }]}>
                  {item.profiles?.phone ? (
                    <AdminIconButton
                      icon="call-outline"
                      onPress={() => contactPhone(item.profiles?.phone, false)}
                    />
                  ) : null}
                  <AdminIconButton
                    icon="document-text-outline"
                    label="Inspect"
                    onPress={() => {
                      setRejectNote('');
                      setSelected(item);
                    }}
                  />
                  <View style={{ flex: 1 }} />
                  {isBusy ? (
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  ) : (
                    <>
                      {item.verification_status !== 'rejected' ? (
                        <AdminIconButton
                          icon="close-outline"
                          label="Reject"
                          tone="danger"
                          onPress={() => confirmDecision(item, 'rejected')}
                        />
                      ) : null}
                      {item.verification_status !== 'approved' ? (
                        <AdminIconButton
                          icon="checkmark-outline"
                          label="Approve"
                          tone="success"
                          onPress={() => confirmDecision(item, 'approved')}
                        />
                      ) : null}
                    </>
                  )}
                </View>
              </Card>
            </Pressable>
          );
        }}
      />

      <AdminDetailModal
        visible={Boolean(selected)}
        title={selected?.workshop_name || selected?.profiles?.full_name || 'Mechanic Profile'}
        subtitle={selected ? `Status: ${selected.verification_status.toUpperCase()}` : undefined}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <View>
              {selected.verification_status !== 'rejected' ? (
                <TextInput
                  value={rejectNote}
                  onChangeText={setRejectNote}
                  placeholder="Optional rejection reason sent to mechanic…"
                  placeholderTextColor={theme.colors.muted}
                  style={[
                    styles.noteInput,
                    {
                      backgroundColor: theme.colors.surfaceSubtle,
                      borderColor: theme.colors.border,
                      color: theme.colors.text,
                    },
                  ]}
                />
              ) : null}
              <View style={styles.modalBtnRow}>
                {selected.verification_status !== 'rejected' ? (
                  <Pressable
                    onPress={() => confirmDecision(selected, 'rejected')}
                    disabled={busyId === selected.user_id}
                    style={[styles.modalBtn, { backgroundColor: '#DC2626' }]}>
                    <Ionicons name="close-circle-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.modalBtnText}>Reject</Text>
                  </Pressable>
                ) : null}
                {selected.verification_status !== 'approved' ? (
                  <Pressable
                    onPress={() => confirmDecision(selected, 'approved')}
                    disabled={busyId === selected.user_id}
                    style={[styles.modalBtn, { backgroundColor: '#16A34A' }]}>
                    <Ionicons name="checkmark-circle-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.modalBtnText}>Approve Mechanic</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null
        }>
        {selected ? (
          <View>
            <View style={styles.modalHero}>
              <Avatar
                url={selected.profiles?.avatar_url}
                name={selected.workshop_name || selected.profiles?.full_name || 'Mechanic'}
                size={64}
              />
              <View style={styles.modalContactRow}>
                {selected.profiles?.phone ? (
                  <>
                    <AdminIconButton
                      icon="call-outline"
                      label="Call"
                      tone="primary"
                      onPress={() => contactPhone(selected.profiles?.phone, false)}
                    />
                    <AdminIconButton
                      icon="logo-whatsapp"
                      label="WhatsApp"
                      tone="success"
                      onPress={() => contactPhone(selected.profiles?.phone, true)}
                    />
                  </>
                ) : null}
              </View>
            </View>
            <DetailFieldRow
              icon="business-outline"
              label="Workshop Name"
              value={selected.workshop_name || 'Not listed'}
            />
            <DetailFieldRow
              icon="person-outline"
              label="Owner Name"
              value={selected.profiles?.full_name || 'Unnamed'}
            />
            <DetailFieldRow
              icon="card-outline"
              label="CNIC Number"
              value={formatCnic(selected.cnic_number)}
              mono
            />
            <DetailFieldRow
              icon="call-outline"
              label="Phone"
              value={selected.profiles?.phone || 'Not provided'}
            />
            <DetailFieldRow
              icon="car-sport-outline"
              label="Mechanic Type"
              value={selected.mechanic_type || 'Not specified'}
            />
            <DetailFieldRow
              icon="briefcase-outline"
              label="Experience & Radius"
              value={`${selected.experience_years} years · ${selected.service_radius_km} km service radius`}
            />
            <DetailFieldRow
              icon="time-outline"
              label="Working Hours"
              value={selected.working_hours || 'Not specified'}
            />
            <DetailFieldRow
              icon="construct-outline"
              label="Specialties"
              value={selected.specialties?.join(', ') || 'None listed'}
            />
            {selected.bio ? (
              <DetailFieldRow icon="reader-outline" label="Bio" value={selected.bio} />
            ) : null}
            <DetailFieldRow
              icon="finger-print-outline"
              label="User ID"
              value={selected.user_id}
              mono
            />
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
    padding: 14,
    marginBottom: 11,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  workshopName: {
    fontSize: 15.5,
    fontWeight: '800',
    flex: 1,
  },
  ownerText: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 5,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 2,
  },
  infoBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginTop: 11,
    gap: 5,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  infoValue: {
    fontSize: 12.5,
    flex: 1,
  },
  specialtiesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 9,
  },
  specialtyChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  specialtyText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  moreText: {
    fontSize: 11,
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  modalHero: {
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  modalContactRow: {
    flexDirection: 'row',
    gap: 8,
  },
  noteInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    marginBottom: 8,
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
    fontSize: 13.5,
    fontWeight: '800',
  },
});
