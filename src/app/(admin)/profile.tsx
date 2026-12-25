import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import AdminSubscreenHeader from '@/components/admin-subscreen-header';
import { KpiCard, SectionTitle } from '@/components/admin-ui';
import { Avatar } from '@/components/avatar';
import { ChangePasswordMenuItem } from '@/components/change-password-menu-item';
import { customAlert } from '@/components/custom-alert';
import { ThemeSelector } from '@/components/theme-selector';
import { Screen } from '@/components/ui';
import { getAdminToolsSummary } from '@/lib/admin';
import { useAuth } from '@/providers/auth-provider';
import { useAppTheme } from '@/providers/theme-provider';

const NAV_LINKS = [
  {
    route: '/(admin)/(tabs)/users' as const,
    title: 'User Management',
    desc: 'Directory, role switching, and suspensions',
    icon: 'people-outline' as const,
  },
  {
    route: '/(admin)/(tabs)/verify' as const,
    title: 'Verification Queue',
    desc: 'Review CNIC credentials & approve mechanics',
    icon: 'shield-checkmark-outline' as const,
  },
  {
    route: '/(admin)/(tabs)/oversight' as const,
    title: 'Service Oversight',
    desc: 'Live dispatches, SOS alerts, and disputes',
    icon: 'pulse-outline' as const,
  },
  {
    route: '/(admin)/(tabs)/analytics' as const,
    title: 'Analytics & Reports',
    desc: 'Revenue, trends, charts, and CSV exports',
    icon: 'bar-chart-outline' as const,
  },
];

export default function AdminProfile() {
  const { user, profile, signOut } = useAuth();
  const { theme, isDark } = useAppTheme();
  const [stats, setStats] = useState<{
    totalUsersCount: number;
    pendingMechanicsCount: number;
    openTicketsCount: number;
  } | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const s = await getAdminToolsSummary();
      setStats({
        totalUsersCount: s.totalUsersCount,
        pendingMechanicsCount: s.pendingMechanicsCount,
        openTicketsCount: s.openTicketsCount,
      });
    } catch {
      // ignore
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadStats();
    }, [loadStats])
  );

  function handleSignOut() {
    customAlert.confirm(
      'Sign Out',
      'Are you sure you want to sign out of the administrator console?',
      async () => {
        await signOut();
        router.replace('/login');
      },
      undefined,
      'Sign Out',
      'Cancel',
      true
    );
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
        <AdminSubscreenHeader
          title="Administrator Profile"
          subtitle="Account security, appearance preferences, and fast access."
        />

        {/* Hero Profile Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: isDark ? '#151D2C' : '#0F172A',
              borderColor: isDark ? '#243044' : '#1E293B',
            },
          ]}>
          <Avatar url={profile?.avatar_url} name={profile?.full_name || 'Admin'} size={62} />
          <View style={styles.heroInfo}>
            <View style={styles.nameRow}>
              <Text style={styles.nameText} numberOfLines={1}>
                {profile?.full_name || 'System Administrator'}
              </Text>
              <View style={styles.roleBadge}>
                <Ionicons name="shield-checkmark" size={11} color="#4ADE80" />
                <Text style={styles.roleBadgeText}>ADMIN</Text>
              </View>
            </View>
            <Text style={styles.emailText} numberOfLines={1}>
              {user?.email || 'admin@autocares.com'}
            </Text>
            <Text style={styles.metaText} selectable>
              ID: {user?.id?.slice(0, 18)}…
            </Text>
          </View>
        </View>

        {stats ? (
          <View style={styles.kpiRow}>
            <KpiCard label="Users" value={stats.totalUsersCount} icon="people" tone="primary" />
            <KpiCard
              label="Pending Mech"
              value={stats.pendingMechanicsCount}
              icon="time"
              tone={stats.pendingMechanicsCount > 0 ? 'yellow' : 'success'}
            />
            <KpiCard
              label="Open Tickets"
              value={stats.openTicketsCount}
              icon="ticket"
              tone={stats.openTicketsCount > 0 ? 'warning' : 'success'}
            />
          </View>
        ) : null}

        <ThemeSelector />

        <ChangePasswordMenuItem />

        <SectionTitle title="Platform Navigation" />

        <View style={styles.navGrid}>
          {NAV_LINKS.map((item) => (
            <Pressable
              key={item.route}
              onPress={() => router.push(item.route)}
              style={({ pressed }) => [
                styles.navCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  ...theme.shadows.card,
                },
                pressed && { backgroundColor: theme.colors.surfaceSubtle },
              ]}>
              <View
                style={[
                  styles.navIconBox,
                  { backgroundColor: theme.colors.primaryLight },
                ]}>
                <Ionicons name={item.icon} size={20} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.navTitle, { color: theme.colors.text }]}>{item.title}</Text>
                <Text style={[styles.navDesc, { color: theme.colors.muted }]}>{item.desc}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.muted} />
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={handleSignOut}
          style={({ pressed }) => [
            styles.signOutButton,
            {
              backgroundColor: isDark ? '#3B0D0D' : '#FEF2F2',
              borderColor: isDark ? '#991B1B' : '#FECACA',
            },
            pressed && { opacity: 0.8 },
          ]}>
          <Ionicons name="log-out-outline" size={18} color={isDark ? '#FCA5A5' : '#DC2626'} />
          <Text style={[styles.signOutText, { color: isDark ? '#FCA5A5' : '#DC2626' }]}>
            Sign out of Admin Console
          </Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 14,
    marginBottom: 12,
  },
  heroInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  nameText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(74, 222, 128, 0.14)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.35)',
  },
  roleBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#4ADE80',
    letterSpacing: 0.5,
  },
  emailText: {
    fontSize: 13,
    color: '#CBD5E1',
  },
  metaText: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'monospace',
    marginTop: 3,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  navGrid: {
    gap: 8,
    marginBottom: 22,
  },
  navCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 12,
  },
  navIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  navDesc: {
    fontSize: 11.5,
    marginTop: 1,
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 13,
    gap: 8,
  },
  signOutText: {
    fontSize: 14.5,
    fontWeight: '800',
  },
});
