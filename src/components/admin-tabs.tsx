import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getAdminTabBadgeCounts } from '../lib/admin';
import { supabase } from '../lib/supabase';
import { useAppTheme } from '../providers/theme-provider';

function TabIcon({
  name,
  focused,
  color,
  badgeCount,
  badgeColor,
}: {
  name: keyof typeof Ionicons.glyphMap;
  focused: boolean;
  color: string;
  badgeCount?: number;
  badgeColor?: string;
}) {
  const { theme } = useAppTheme();

  return (
    <View
      style={[
        styles.iconWrap,
        focused && { backgroundColor: theme.colors.primaryLight },
      ]}>
      <Ionicons name={name} color={color} size={20} />
      {badgeCount && badgeCount > 0 ? (
        <View
          style={[
            styles.badgeDot,
            { backgroundColor: badgeColor ?? '#EF4444', borderColor: theme.colors.surface },
          ]}>
          <Text style={styles.badgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function AdminTabs() {
  const { theme, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [badges, setBadges] = useState({
    pendingMechanics: 0,
    activeAlerts: 0,
    openTickets: 0,
  });

  const refreshBadges = useCallback(async () => {
    const counts = await getAdminTabBadgeCounts();
    setBadges(counts);
  }, []);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      const counts = await getAdminTabBadgeCounts();
      if (active) setBadges(counts);
    };
    void loadInitial();

    const channel = supabase
      .channel(`admin_tab_badges_${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mechanic_profiles' }, () => {
        void refreshBadges();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_requests' }, () => {
        void refreshBadges();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_tickets' }, () => {
        void refreshBadges();
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [refreshBadges]);

  const hasBottomInset = insets.bottom > 0;
  const bottomPadding = hasBottomInset
    ? insets.bottom + (Platform.OS === 'android' ? 6 : 4)
    : Platform.OS === 'android'
    ? 10
    : 8;

  const topPadding = 8;
  const contentHeight = 54;
  const tabHeight = contentHeight + topPadding + bottomPadding;

  return (
    <Tabs
      screenListeners={{
        state: () => {
          void refreshBadges();
        },
      }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.muted,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '700',
          marginTop: 2,
          marginBottom: 0,
          letterSpacing: 0.1,
        },
        tabBarIconStyle: {
          marginTop: 2,
        },
        tabBarItemStyle: {
          justifyContent: 'center',
          alignItems: 'center',
        },
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
          borderTopWidth: StyleSheet.hairlineWidth || 1,
          height: tabHeight,
          paddingTop: topPadding,
          paddingBottom: bottomPadding,
          elevation: 12,
          shadowColor: isDark ? '#000000' : '#0F172A',
          shadowOffset: { width: 0, height: -3 },
          shadowOpacity: isDark ? 0.45 : 0.08,
          shadowRadius: 8,
        },
      }}>
      <Tabs.Screen
        name="users"
        options={{
          title: 'Users',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'people' : 'people-outline'}
              focused={focused}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="verify"
        options={{
          title: 'Verify',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'shield-checkmark' : 'shield-checkmark-outline'}
              focused={focused}
              color={color as string}
              badgeCount={badges.pendingMechanics}
              badgeColor="#F59E0B"
            />
          ),
        }}
      />
      <Tabs.Screen
        name="oversight"
        options={{
          title: 'Oversight',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'pulse' : 'pulse-outline'}
              focused={focused}
              color={color as string}
              badgeCount={badges.activeAlerts}
              badgeColor="#EF4444"
            />
          ),
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          title: 'Analytics',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'bar-chart' : 'bar-chart-outline'}
              focused={focused}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="tools"
        options={{
          title: 'Tools',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name={focused ? 'grid' : 'grid-outline'}
              focused={focused}
              color={color as string}
              badgeCount={badges.openTickets}
              badgeColor="#FF9800"
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    minWidth: 42,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badgeDot: {
    position: 'absolute',
    top: -4,
    right: -1,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
});
