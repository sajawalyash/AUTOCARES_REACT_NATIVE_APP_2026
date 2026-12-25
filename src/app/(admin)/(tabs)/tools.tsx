import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  AdminHeader,
  KpiCard,
  SectionTitle,
  StatusPill,
  type PillTone,
} from '../../../components/admin-ui';
import { Avatar } from '../../../components/avatar';
import { ThemeSelector } from '../../../components/theme-selector';
import { Screen } from '../../../components/ui';
import { getAdminToolsSummary } from '../../../lib/admin';
import { useAuth } from '../../../providers/auth-provider';
import { useAppTheme } from '../../../providers/theme-provider';

type Summary = Awaited<ReturnType<typeof getAdminToolsSummary>>;

type ToolItem = {
  route: 'categories' | 'support' | 'reviews' | 'announcements' | 'activity' | 'profile';
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  tintBgLight: string;
  tintBgDark: string;
  getBadge?: (s: Summary) => { label: string; tone: PillTone } | null;
};

const TOOLS: ToolItem[] = [
  {
    route: 'categories',
    title: 'Service Categories',
    description: 'Configure roadside problem types, labels, and availability',
    icon: 'grid-outline',
    tint: '#38B8E8',
    tintBgLight: '#EBF8FD',
    tintBgDark: '#0B293A',
    getBadge: (s) => ({ label: `${s.activeCategoriesCount} Active`, tone: 'success' }),
  },
  {
    route: 'support',
    title: 'Complaints & Support',
    description: 'Triage and resolve customer & mechanic tickets',
    icon: 'chatbubbles-outline',
    tint: '#FF9800',
    tintBgLight: '#FFF5E6',
    tintBgDark: '#331B00',
    getBadge: (s) =>
      s.openTicketsCount > 0
        ? { label: `${s.openTicketsCount} Open`, tone: 'warning' }
        : { label: 'All clear', tone: 'success' },
  },
  {
    route: 'reviews',
    title: 'Review Moderation',
    description: 'Audit star ratings and remove abusive feedback',
    icon: 'star-half-outline',
    tint: '#EAB308',
    tintBgLight: '#FEFCE8',
    tintBgDark: '#2A2402',
    getBadge: (s) => ({
      label: s.avgRating > 0 ? `${s.avgRating}★ (${s.totalRatingsCount})` : `${s.totalRatingsCount} Reviews`,
      tone: 'yellow',
    }),
  },
  {
    route: 'announcements',
    title: 'Broadcast Center',
    description: 'Push system alerts and announcements by audience',
    icon: 'megaphone-outline',
    tint: '#9333EA',
    tintBgLight: '#F3E8FF',
    tintBgDark: '#2E1065',
  },
  {
    route: 'activity',
    title: 'Activity Audit Logs',
    description: 'Immutable timeline of all administrator actions',
    icon: 'shield-outline',
    tint: '#16A34A',
    tintBgLight: '#DCFCE7',
    tintBgDark: '#052E16',
    getBadge: (s) => ({ label: `${s.activityCount} Logs`, tone: 'muted' }),
  },
  {
    route: 'profile',
    title: 'Admin Profile',
    description: 'Security, password, appearance, and sign out',
    icon: 'person-circle-outline',
    tint: '#0284C7',
    tintBgLight: '#E0F2FE',
    tintBgDark: '#0C2D48',
  },
];

export default function AdminTools() {
  const { profile, user } = useAuth();
  const { theme, isDark } = useAppTheme();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const data = await getAdminToolsSummary();
      setSummary(data);
    } catch {
      // Non-blocking fallback
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSummary();
    }, [loadSummary])
  );

  return (
    <Screen safeBottom={false}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadSummary();
            }}
            tintColor={theme.colors.primary}
          />
        }>
        <AdminHeader
          title="Command Hub"
          subtitle="Platform operations, moderation, broadcasts, and settings."
          showAvatar={false}
        />

        {/* Admin Identity Banner */}
        <Pressable
          onPress={() => router.push('/(admin)/profile')}
          style={({ pressed }) => [
            styles.profileBanner,
            {
              backgroundColor: isDark ? '#151D2C' : '#0F172A',
              borderColor: isDark ? '#243044' : '#1E293B',
            },
            pressed && { opacity: 0.92 },
          ]}>
          <Avatar url={profile?.avatar_url} name={profile?.full_name || 'Admin'} size={48} />
          <View style={{ flex: 1 }}>
            <View style={styles.bannerNameRow}>
              <Text style={styles.bannerName} numberOfLines={1}>
                {profile?.full_name || 'System Administrator'}
              </Text>
              <View style={styles.adminChip}>
                <Ionicons name="shield-checkmark" size={11} color="#4ADE80" />
                <Text style={styles.adminChipText}>ADMIN</Text>
              </View>
            </View>
            <Text style={styles.bannerEmail} numberOfLines={1}>
              {user?.email || 'admin@autocares.com'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
        </Pressable>

        {/* System Health Metrics */}
        {summary ? (
          <View style={styles.metricsRow}>
            <KpiCard
              label="Services"
              value={summary.activeCategoriesCount}
              icon="layers"
              tone="success"
              onPress={() => router.push('/(admin)/categories')}
            />
            <KpiCard
              label="Open Tickets"
              value={summary.openTicketsCount}
              icon="ticket"
              tone={summary.openTicketsCount > 0 ? 'warning' : 'success'}
              onPress={() => router.push('/(admin)/support')}
            />
            <KpiCard
              label="Pending Mech"
              value={summary.pendingMechanicsCount}
              icon="time"
              tone={summary.pendingMechanicsCount > 0 ? 'yellow' : 'muted'}
              onPress={() => router.push('/(admin)/(tabs)/verify')}
            />
          </View>
        ) : null}

        <SectionTitle title="Management Modules" rightText={`${TOOLS.length} tools`} />

        <View style={styles.grid}>
          {TOOLS.map((tool) => {
            const badge = summary && tool.getBadge ? tool.getBadge(summary) : null;
            return (
              <Pressable
                key={tool.route}
                onPress={() => router.push(`/(admin)/${tool.route}`)}
                style={({ pressed }) => [
                  styles.tile,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    ...theme.shadows.card,
                  },
                  pressed && { backgroundColor: theme.colors.surfaceSubtle, transform: [{ scale: 0.985 }] },
                ]}
                accessibilityRole="button"
                accessibilityLabel={tool.title}>
                <View style={styles.tileTop}>
                  <View
                    style={[
                      styles.tileIconBox,
                      { backgroundColor: isDark ? tool.tintBgDark : tool.tintBgLight },
                    ]}>
                    <Ionicons name={tool.icon} size={22} color={tool.tint} />
                  </View>
                  <Ionicons name="arrow-up-outline" size={16} color={theme.colors.muted} style={{ transform: [{ rotate: '45deg' }] }} />
                </View>

                <Text style={[styles.tileTitle, { color: theme.colors.text }]} numberOfLines={1}>
                  {tool.title}
                </Text>
                <Text style={[styles.tileDesc, { color: theme.colors.muted }]} numberOfLines={2}>
                  {tool.description}
                </Text>

                {badge ? (
                  <View style={{ marginTop: 'auto', paddingTop: 10 }}>
                    <StatusPill label={badge.label} tone={badge.tone} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <SectionTitle title="Quick Appearance" />
        <ThemeSelector />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  profileBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  bannerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 2,
  },
  bannerName: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  adminChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(74, 222, 128, 0.14)',
    borderColor: 'rgba(74, 222, 128, 0.35)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  adminChipText: {
    color: '#4ADE80',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  bannerEmail: {
    color: '#94A3B8',
    fontSize: 12.5,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 18,
  },
  tile: {
    width: '48.3%',
    minHeight: 154,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  tileTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  tileIconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    marginBottom: 4,
  },
  tileDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
});
