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
} from '../../../components/admin-ui';
import { Avatar } from '../../../components/avatar';
import { customAlert } from '../../../components/custom-alert';
import { Card, EmptyState, ErrorText, LoadingState, Screen } from '../../../components/ui';
import { exportRowsToCsv, formatRelativeTime, recordAdminActivity } from '../../../lib/admin';
import { listProfilesByRole, setProfileDisabled, setProfileRole } from '../../../lib/profiles';
import type { Profile } from '../../../lib/types';
import { useAuth } from '../../../providers/auth-provider';
import { useAppTheme } from '../../../providers/theme-provider';

type UserFilter = 'all' | 'customer' | 'mechanic' | 'disabled';

export default function AdminUsers() {
  const { user } = useAuth();
  const { theme } = useAppTheme();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Profile | null>(null);

  const load = useCallback(async () => {
    const result = await listProfilesByRole();
    setProfiles(result.profiles.filter((p) => p.role !== 'admin'));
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
    let customers = 0;
    let mechanics = 0;
    let disabled = 0;
    let active = 0;
    for (const p of profiles) {
      if (p.role === 'customer') customers++;
      if (p.role === 'mechanic') mechanics++;
      if (p.is_disabled) disabled++;
      else active++;
    }
    return { all: profiles.length, customers, mechanics, disabled, active };
  }, [profiles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return profiles.filter((p) => {
      if (filter === 'customer' && p.role !== 'customer') return false;
      if (filter === 'mechanic' && p.role !== 'mechanic') return false;
      if (filter === 'disabled' && !p.is_disabled) return false;
      if (!q) return true;
      return (
        (p.full_name ?? '').toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q) ||
        (p.phone ?? '').toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [profiles, query, filter]);

  function confirmToggleDisabled(p: Profile) {
    const willDisable = !p.is_disabled;
    const displayName = p.full_name || 'this user';
    customAlert.confirm(
      willDisable ? 'Disable Account?' : 'Enable Account?',
      willDisable
        ? `Suspend access for ${displayName}? They will not be able to use the platform until re-enabled.`
        : `Restore full access for ${displayName}?`,
      async () => {
        setBusyId(p.id);
        const result = await setProfileDisabled(p.id, willDisable);
        setBusyId(null);
        if (result.error) {
          customAlert.error('Update Failed', result.error);
          return;
        }
        setProfiles((prev) =>
          prev.map((item) => (item.id === p.id ? { ...item, is_disabled: willDisable } : item))
        );
        setSelected((prev) => (prev?.id === p.id ? { ...prev, is_disabled: willDisable } : prev));
        if (user) {
          recordAdminActivity({
            actor_id: user.id,
            action: willDisable ? 'disabled account' : 'enabled account',
            entity_type: 'profile',
            entity_id: p.id,
            details: { name: p.full_name, role: p.role },
          }).catch(() => {});
        }
        customAlert.success(
          willDisable ? 'Account Disabled' : 'Account Enabled',
          `${displayName} is now ${willDisable ? 'disabled' : 'active'}.`
        );
      },
      undefined,
      willDisable ? 'Disable' : 'Enable',
      'Cancel',
      willDisable
    );
  }

  function confirmRoleSwitch(p: Profile) {
    const nextRole = p.role === 'customer' ? 'mechanic' : 'customer';
    const displayName = p.full_name || 'this user';
    customAlert.confirm(
      'Switch User Role?',
      `Change ${displayName}'s role from "${p.role}" to "${nextRole}"?`,
      async () => {
        setBusyId(p.id);
        const result = await setProfileRole(p.id, nextRole);
        setBusyId(null);
        if (result.error) {
          customAlert.error('Role Change Failed', result.error);
          return;
        }
        setProfiles((prev) =>
          prev.map((item) => (item.id === p.id ? { ...item, role: nextRole } : item))
        );
        setSelected((prev) => (prev?.id === p.id ? { ...prev, role: nextRole } : prev));
        if (user) {
          recordAdminActivity({
            actor_id: user.id,
            action: `changed role to ${nextRole}`,
            entity_type: 'profile',
            entity_id: p.id,
            details: { name: p.full_name, from: p.role, to: nextRole },
          }).catch(() => {});
        }
        customAlert.success('Role Updated', `${displayName} is now a ${nextRole}.`);
      },
      undefined,
      `Set as ${nextRole}`,
      'Cancel'
    );
  }

  async function handleExport() {
    if (filtered.length === 0) {
      customAlert.info('Nothing to export', 'Adjust your filters so at least one user is shown.');
      return;
    }
    const res = await exportRowsToCsv(
      `autocares-users-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ID', 'Full Name', 'Role', 'Phone', 'Status', 'Joined'],
      filtered.map((p) => [
        p.id,
        p.full_name ?? '',
        p.role,
        p.phone ?? '',
        p.is_disabled ? 'Disabled' : 'Active',
        p.created_at,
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
        <LoadingState label="Loading platform users…" />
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
              title="User Management"
              subtitle="Directory, role controls, and account safety."
              rightAction={
                <AdminIconButton icon="download-outline" label="CSV" onPress={handleExport} />
              }
            />

            <View style={styles.kpiRow}>
              <KpiCard
                label="Total Users"
                value={counts.all}
                icon="people"
                tone="primary"
                active={filter === 'all'}
                onPress={() => setFilter('all')}
              />
              <KpiCard
                label="Customers"
                value={counts.customers}
                icon="car-sport"
                tone="success"
                active={filter === 'customer'}
                onPress={() => setFilter('customer')}
              />
              <KpiCard
                label="Mechanics"
                value={counts.mechanics}
                icon="build"
                tone="warning"
                active={filter === 'mechanic'}
                onPress={() => setFilter('mechanic')}
              />
              <KpiCard
                label="Disabled"
                value={counts.disabled}
                icon="ban"
                tone="danger"
                active={filter === 'disabled'}
                onPress={() => setFilter('disabled')}
              />
            </View>

            <AdminSearchBar
              value={query}
              onChangeText={setQuery}
              placeholder="Search name, phone, role, or ID…"
            />

            <FilterChipRow<UserFilter>
              selected={filter}
              onSelect={setFilter}
              items={[
                { id: 'all', label: 'All', count: counts.all },
                { id: 'customer', label: 'Customers', count: counts.customers },
                { id: 'mechanic', label: 'Mechanics', count: counts.mechanics },
                { id: 'disabled', label: 'Disabled', count: counts.disabled },
              ]}
            />

            <ErrorText message={error} />
          </View>
        }
        ListEmptyComponent={
          <Card>
            <EmptyState
              message={
                query.trim() || filter !== 'all'
                  ? 'No users match your search or filter.'
                  : 'No user accounts registered yet.'
              }
            />
          </Card>
        }
        renderItem={({ item }) => {
          const isBusy = busyId === item.id;
          return (
            <Pressable
              onPress={() => setSelected(item)}
              style={({ pressed }) => [pressed && { opacity: 0.92 }]}>
              <Card
                style={[
                  styles.userCard,
                  item.is_disabled && { borderColor: '#FCA5A5', opacity: 0.92 },
                ]}>
                <View style={styles.userTopRow}>
                  <Avatar url={item.avatar_url} name={item.full_name || 'User'} size={46} />
                  <View style={styles.userInfo}>
                    <View style={styles.nameRow}>
                      <Text
                        style={[styles.userName, { color: theme.colors.text }]}
                        numberOfLines={1}>
                        {item.full_name || 'Unnamed User'}
                      </Text>
                      <StatusPill
                        label={item.is_disabled ? 'Disabled' : 'Active'}
                        tone={item.is_disabled ? 'danger' : 'success'}
                        dot
                      />
                    </View>

                    <View style={styles.metaRow}>
                      <StatusPill
                        label={item.role}
                        tone={item.role === 'mechanic' ? 'warning' : 'primary'}
                        icon={item.role === 'mechanic' ? 'construct-outline' : 'car-outline'}
                      />
                      <Text style={[styles.metaDot, { color: theme.colors.muted }]}>·</Text>
                      <Text style={[styles.metaText, { color: theme.colors.muted }]}>
                        Joined {formatRelativeTime(item.created_at)}
                      </Text>
                    </View>

                    <Text style={[styles.phoneText, { color: theme.colors.textSecondary }]}>
                      {item.phone || 'No phone number'}
                    </Text>
                  </View>
                </View>

                <View style={[styles.cardActions, { borderTopColor: theme.colors.divider }]}>
                  {item.phone ? (
                    <AdminIconButton
                      icon="call-outline"
                      label="Call"
                      tone="primary"
                      onPress={() => callPhone(item.phone)}
                    />
                  ) : null}

                  <AdminIconButton
                    icon="eye-outline"
                    label="Details"
                    onPress={() => setSelected(item)}
                  />

                  <View style={{ flex: 1 }} />

                  {isBusy ? (
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  ) : (
                    <AdminIconButton
                      icon={item.is_disabled ? 'checkmark-circle-outline' : 'ban-outline'}
                      label={item.is_disabled ? 'Enable' : 'Disable'}
                      tone={item.is_disabled ? 'success' : 'danger'}
                      onPress={() => confirmToggleDisabled(item)}
                    />
                  )}
                </View>
              </Card>
            </Pressable>
          );
        }}
      />

      <AdminDetailModal
        visible={Boolean(selected)}
        title={selected?.full_name || 'User Details'}
        subtitle={selected ? `${selected.role.toUpperCase()} ACCOUNT` : undefined}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <View style={styles.modalActionsRow}>
              <Pressable
                onPress={() => confirmRoleSwitch(selected)}
                disabled={busyId === selected.id}
                style={({ pressed }) => [
                  styles.modalBtn,
                  {
                    backgroundColor: theme.colors.primaryLight,
                    borderColor: theme.colors.primary,
                    borderWidth: 1,
                  },
                  pressed && { opacity: 0.8 },
                ]}>
                <Ionicons name="swap-horizontal" size={16} color={theme.colors.primary} />
                <Text style={[styles.modalBtnText, { color: theme.colors.primary }]}>
                  Make {selected.role === 'customer' ? 'Mechanic' : 'Customer'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => confirmToggleDisabled(selected)}
                disabled={busyId === selected.id}
                style={({ pressed }) => [
                  styles.modalBtn,
                  {
                    backgroundColor: selected.is_disabled ? '#16A34A' : '#DC2626',
                  },
                  pressed && { opacity: 0.85 },
                ]}>
                <Ionicons
                  name={selected.is_disabled ? 'checkmark-circle-outline' : 'ban-outline'}
                  size={16}
                  color="#FFFFFF"
                />
                <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                  {selected.is_disabled ? 'Enable Account' : 'Disable Account'}
                </Text>
              </Pressable>
            </View>
          ) : null
        }>
        {selected ? (
          <View>
            <View style={styles.modalHero}>
              <Avatar url={selected.avatar_url} name={selected.full_name || 'User'} size={64} />
              <View style={styles.modalHeroBadges}>
                <StatusPill
                  label={selected.role}
                  tone={selected.role === 'mechanic' ? 'warning' : 'primary'}
                />
                <StatusPill
                  label={selected.is_disabled ? 'Disabled' : 'Active'}
                  tone={selected.is_disabled ? 'danger' : 'success'}
                  dot
                />
              </View>
            </View>
            <DetailFieldRow icon="person-outline" label="Full Name" value={selected.full_name || 'Unnamed'} />
            <DetailFieldRow icon="call-outline" label="Phone" value={selected.phone || 'Not provided'} />
            <DetailFieldRow
              icon="calendar-outline"
              label="Registered"
              value={new Date(selected.created_at).toLocaleString()}
            />
            <DetailFieldRow icon="finger-print-outline" label="User ID" value={selected.id} mono />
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
  userCard: {
    padding: 13,
    marginBottom: 10,
  },
  userTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  userInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  userName: {
    fontSize: 15.5,
    fontWeight: '800',
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    marginBottom: 4,
  },
  metaDot: {
    fontSize: 12,
    fontWeight: '700',
  },
  metaText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  phoneText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  cardActions: {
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
    marginBottom: 12,
  },
  modalHeroBadges: {
    flexDirection: 'row',
    gap: 8,
  },
  modalActionsRow: {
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
    fontSize: 13,
    fontWeight: '800',
  },
});
