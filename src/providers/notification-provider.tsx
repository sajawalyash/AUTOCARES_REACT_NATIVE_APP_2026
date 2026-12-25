import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { theme } from '../constants/autocares-theme';
import {
  deleteAllNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/notifications';
import {
  getNotificationPermissionStatus,
  presentLocalAlertNotification,
  registerForPushNotificationsAsync,
  setupNotificationChannels,
  type NotificationPermissionState,
} from '../lib/push-notifications';
import { supabase } from '../lib/supabase';
import type { AppNotification } from '../lib/types';
import { useAuth } from './auth-provider';
import { useAppTheme } from './theme-provider';

type NotificationContextValue = {
  notifications: AppNotification[];
  unreadCount: number;
  isLoading: boolean;
  permissionStatus: NotificationPermissionState;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  clearAllNotifications: () => Promise<{ error: string | null }>;
  refresh: () => Promise<void>;
  refreshPermissionStatus: () => Promise<NotificationPermissionState>;
};

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}

export function NotificationProvider({ children }: PropsWithChildren) {
  const { user, role } = useAuth();
  const { theme: appTheme, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [permissionStatus, setPermissionStatus] =
    useState<NotificationPermissionState>('undetermined');
  const [toastNotification, setToastNotification] = useState<AppNotification | null>(null);

  // Deduplication tracking to prevent duplicate sounds/toasts between push & realtime
  const handledNotificationIds = useRef(new Set<string>());
  const recentAlertSignatures = useRef(new Map<string, number>());
  const pendingLocalSoundTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const makeAlertSignature = useCallback((title?: string | null, body?: string | null) => {
    const t = (title ?? '').trim().toLowerCase();
    const b = (body ?? '').trim().toLowerCase();
    return `${t}|${b}`;
  }, []);

  const recordAlertSignature = useCallback((signature: string) => {
    if (!signature || signature === '|') return;
    const now = Date.now();
    for (const [key, ts] of recentAlertSignatures.current.entries()) {
      if (now - ts > 60_000) {
        recentAlertSignatures.current.delete(key);
      }
    }
    recentAlertSignatures.current.set(signature, now);
  }, []);

  const hasRecentAlertSignature = useCallback((signature: string, windowMs = 15_000) => {
    if (!signature || signature === '|') return false;
    const prev = recentAlertSignatures.current.get(signature);
    return prev != null && Date.now() - prev < windowMs;
  }, []);

  // Animated toast values
  const [translateY] = useState(() => new Animated.Value(-120));
  const [opacity] = useState(() => new Animated.Value(0));
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const dismissToast = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -120,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setToastNotification(null);
    });
  }, [opacity, translateY]);

  const showToast = useCallback(
    (notification: AppNotification) => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
      setToastNotification(notification);

      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          tension: 70,
          friction: 9,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();

      // Auto dismiss after 5 seconds
      hideTimerRef.current = setTimeout(() => {
        dismissToast();
      }, 5000);
    },
    [dismissToast, opacity, translateY]
  );

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      return;
    }
    setIsLoading(true);
    try {
      const { notifications: list } = await listNotifications(user.id);
      setNotifications(list);
    } catch (err) {
      console.warn('Failed to load notifications:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  const refreshPermissionStatus = useCallback(async () => {
    const status = await getNotificationPermissionStatus();
    setPermissionStatus(status);
    return status;
  }, []);

  // Configure Android channels immediately on mount and keep permission status fresh
  useEffect(() => {
    let mounted = true;
    setupNotificationChannels();
    getNotificationPermissionStatus().then((status) => {
      if (mounted) setPermissionStatus(status);
    });

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshPermissionStatus();
      }
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, [refreshPermissionStatus]);

  // Register push token for authenticated user and configure Android channels
  const registeredUserRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user) {
      registeredUserRef.current = null;
      return;
    }
    if (registeredUserRef.current === user.id) return;
    registeredUserRef.current = user.id;
    setupNotificationChannels();
    registerForPushNotificationsAsync(user.id).finally(() => {
      refreshPermissionStatus();
    });
  }, [refreshPermissionStatus, user]);

  // Handle incoming push notification taps (background / lockscreen / heads-up tap)
  useEffect(() => {
    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, any> | undefined;
      const requestId = data?.requestId;

      if (role === 'admin') {
        router.push(requestId ? '/(admin)/(tabs)/oversight' : '/(admin)/(tabs)/tools');
      } else if (requestId) {
        if (role === 'mechanic') {
          router.push('/(mechanic)/(tabs)/requests');
        } else {
          router.push(`/(customer)/tracking/${requestId}` as any);
        }
      } else {
        if (role === 'mechanic') {
          router.push('/(mechanic)/notifications');
        } else {
          router.push('/(customer)/notifications');
        }
      }
    });

    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const content = notification.request.content;
      const data = content.data as Record<string, any> | undefined;
      const notifId = notification.request.identifier;

      // Ignore local notifications we scheduled ourselves in response to Realtime INSERT
      if (data?.isLocalRealtimeEcho) {
        return;
      }

      if (notifId && handledNotificationIds.current.has(notifId)) {
        return;
      }
      if (notifId) handledNotificationIds.current.add(notifId);

      // Mark content signature as alerted by OS push so Realtime won't play a duplicate sound
      const sig = makeAlertSignature(content.title, content.body);
      recordAlertSignature(sig);
      const pendingTimer = pendingLocalSoundTimers.current.get(sig);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingLocalSoundTimers.current.delete(sig);
      }

      loadNotifications();
    });

    return () => {
      responseSub.remove();
      receivedSub.remove();
    };
  }, [loadNotifications, makeAlertSignature, recordAlertSignature, role]);

  // Initial fetch and Realtime Subscription
  useEffect(() => {
    let isMounted = true;
    const timersMap = pendingLocalSoundTimers.current;
    if (!user) {
      return;
    }

    listNotifications(user.id)
      .then(({ notifications: list }) => {
        if (isMounted) {
          setNotifications(list);
        }
      })
      .catch((err) => {
        console.warn('Initial notifications fetch skipped/failed:', err);
      });

    // Set up Supabase Realtime Channel
    let channel: any;
    try {
      const channelName = `realtime:notifications:${user.id}_${Date.now()}`;
      channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const newNotif = payload.new as AppNotification;

            if (newNotif.id && handledNotificationIds.current.has(newNotif.id)) {
              return;
            }
            if (newNotif.id) handledNotificationIds.current.add(newNotif.id);

            setNotifications((prev) => [newNotif, ...prev.filter((n) => n.id !== newNotif.id)]);

            // Show floating in-app banner immediately
            showToast(newNotif);

            // Play notification sound through Android notification channel if not already
            // played by an incoming remote push notification for the same event.
            if (Platform.OS !== 'web') {
              const sig = makeAlertSignature(newNotif.title, newNotif.body);
              if (!hasRecentAlertSignature(sig) && !timersMap.has(sig)) {
                const timer = setTimeout(() => {
                  timersMap.delete(sig);
                  if (hasRecentAlertSignature(sig)) {
                    return;
                  }
                  recordAlertSignature(sig);
                  presentLocalAlertNotification({
                    title: newNotif.title,
                    body: newNotif.body,
                    data: {
                      ...(newNotif.data ?? {}),
                      isLocalRealtimeEcho: true,
                    },
                    notificationId: newNotif.id,
                  });
                }, 500);
                timersMap.set(sig, timer);
              }
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const updated = payload.new as AppNotification;
            setNotifications((prev) =>
              prev.map((n) => (n.id === updated.id ? updated : n))
            );
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const deleted = payload.old as { id: string };
            setNotifications((prev) => prev.filter((n) => n.id !== deleted.id));
          }
        )
        .subscribe();
    } catch (err) {
      console.warn('Failed to subscribe to realtime notifications channel:', err);
    }

    return () => {
      isMounted = false;
      for (const timer of timersMap.values()) {
        clearTimeout(timer);
      }
      timersMap.clear();
      if (channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [hasRecentAlertSignature, makeAlertSignature, recordAlertSignature, showToast, user]);

  const markAsRead = useCallback(async (id: string) => {
    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    try {
      await markNotificationRead(id);
    } catch (err) {
      console.warn('Failed to mark notification read:', err);
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    if (!user) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    try {
      await markAllNotificationsRead(user.id);
    } catch (err) {
      console.warn('Failed to mark all notifications read:', err);
    }
  }, [user]);

  const clearAllNotifications = useCallback(async (): Promise<{ error: string | null }> => {
    if (!user) return { error: 'Not authenticated.' };
    try {
      const { error } = await deleteAllNotifications(user.id);
      if (error) {
        console.warn('Failed to clear all notifications:', error);
        return { error };
      }
      setNotifications([]);
      return { error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not clear notifications.';
      console.warn('Failed to clear all notifications:', err);
      return { error: message };
    }
  }, [user]);

  const handleToastPress = useCallback(() => {
    const currentToast = toastNotification;
    dismissToast();
    const requestId = currentToast?.data?.requestId;

    if (role === 'admin') {
      router.push(requestId ? '/(admin)/(tabs)/oversight' : '/(admin)/(tabs)/tools');
    } else if (role === 'mechanic') {
      if (requestId) {
        router.push('/(mechanic)/(tabs)/requests');
      } else {
        router.push('/(mechanic)/notifications');
      }
    } else {
      if (requestId) {
        router.push(`/(customer)/tracking/${requestId}` as any);
      } else {
        router.push('/(customer)/notifications');
      }
    }
  }, [dismissToast, role, toastNotification]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      isLoading,
      permissionStatus,
      markAsRead,
      markAllAsRead,
      clearAllNotifications,
      refresh: loadNotifications,
      refreshPermissionStatus,
    }),
    [
      clearAllNotifications,
      isLoading,
      loadNotifications,
      markAllAsRead,
      markAsRead,
      notifications,
      permissionStatus,
      refreshPermissionStatus,
      unreadCount,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}

      {/* Floating Modern Capsule Notification Popup */}
      {toastNotification && (
        <Animated.View
          style={[
            styles.toastContainer,
            {
              top: Math.max(insets.top, 16) + 6,
              transform: [{ translateY }],
              opacity,
            },
          ]}>
          <Pressable
            style={({ pressed }) => [
              styles.toastCard,
              {
                backgroundColor: appTheme.colors.surface,
                borderColor: isDark ? appTheme.colors.border : '#D6F1FA',
              },
              pressed && styles.toastPressed,
            ]}
            onPress={handleToastPress}
            accessibilityRole="alert"
            accessibilityLabel={`Notification: ${toastNotification.title}`}>
            
            <View style={styles.toastAccentGlow} />

            <View
              style={[
                styles.toastIconBox,
                {
                  backgroundColor: appTheme.colors.primaryLight,
                  borderColor: appTheme.colors.primarySubtle,
                },
              ]}>
              <Ionicons name="notifications" size={19} color={appTheme.colors.primaryDark} />
              <View style={[styles.toastActivePulse, { borderColor: appTheme.colors.surface }]} />
            </View>

            <View style={styles.toastTextBox}>
              <View style={styles.toastHeaderRow}>
                <View style={styles.brandTag}>
                  <Text style={[styles.brandTagText, { color: appTheme.colors.primaryDark }]}>
                    AutoCares
                  </Text>
                  <Text style={styles.brandDot}>•</Text>
                  <Text style={styles.toastTime}>Just now</Text>
                </View>
                <Pressable
                  onPress={dismissToast}
                  hitSlop={10}
                  style={[styles.toastCloseBtn, { backgroundColor: appTheme.colors.surfaceSubtle }]}
                  accessibilityLabel="Dismiss">
                  <Ionicons name="close" size={15} color={appTheme.colors.muted} />
                </Pressable>
              </View>

              <Text style={[styles.toastTitle, { color: appTheme.colors.text }]} numberOfLines={1}>
                {toastNotification.title}
              </Text>
              <Text
                style={[styles.toastBody, { color: appTheme.colors.textSecondary }]}
                numberOfLines={2}>
                {toastNotification.body}
              </Text>
            </View>

            <View style={[styles.toastActionChip, { backgroundColor: appTheme.colors.surfaceSubtle }]}>
              <Ionicons name="chevron-forward" size={14} color={appTheme.colors.primaryDark} />
            </View>
          </Pressable>
        </Animated.View>
      )}
    </NotificationContext.Provider>
  );
}

const styles = StyleSheet.create({
  toastContainer: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 99999,
    alignItems: 'center',
  },
  toastCard: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#D6F1FA',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 12,
  },
  toastPressed: {
    opacity: 0.96,
    transform: [{ scale: 0.99 }],
  },
  toastAccentGlow: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 5,
    backgroundColor: theme.colors.primary,
  },
  toastIconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#EBF8FD',
    borderWidth: 1,
    borderColor: '#D6F1FA',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  toastActivePulse: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.orange,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  toastTextBox: {
    flex: 1,
    marginRight: 6,
  },
  toastHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  brandTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  brandTagText: {
    color: theme.colors.primaryDark,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  brandDot: {
    color: theme.colors.muted,
    fontSize: 10,
  },
  toastTime: {
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: '500',
  },
  toastTitle: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  toastBody: {
    color: '#475569',
    fontSize: 12.5,
    lineHeight: 16.5,
    fontWeight: '400',
  },
  toastCloseBtn: {
    padding: 3,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  toastActionChip: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
  },
});
