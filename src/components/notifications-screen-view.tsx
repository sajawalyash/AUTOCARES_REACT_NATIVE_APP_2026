import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { customAlert } from './custom-alert';
import { EmptyState, LoadingState, Screen, Subtitle, Title } from './ui';
import { theme } from '../constants/autocares-theme';
import { openAppNotificationSettings } from '../lib/push-notifications';
import type { AppNotification } from '../lib/types';
import { useNotifications } from '../providers/notification-provider';

function formatRelativeTime(dateString: string): string {
  try {
    const now = Date.now();
    const date = new Date(dateString).getTime();
    const diffSeconds = Math.floor((now - date) / 1000);

    if (diffSeconds < 60) return 'Just now';
    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Date(dateString).toLocaleDateString();
  } catch {
    return '';
  }
}

type NotificationsScreenViewProps = {
  title: string;
  subtitle: string;
  emptyMessage: string;
};

/**
 * Shared Notifications screen view with Mark All Read and Clear All actions.
 */
export function NotificationsScreenView({
  title,
  subtitle,
  emptyMessage,
}: NotificationsScreenViewProps) {
  const {
    notifications,
    unreadCount,
    isLoading,
    permissionStatus,
    refresh,
    refreshPermissionStatus,
    markAsRead,
    markAllAsRead,
    clearAllNotifications,
  } = useNotifications();
  const [clearing, setClearing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      refresh();
      refreshPermissionStatus();
    }, [refresh, refreshPermissionStatus])
  );

  function handleClearAllPress() {
    if (clearing || notifications.length === 0) return;
    customAlert.confirm(
      'Clear All Notifications?',
      'Are you sure you want to delete all notifications? This action cannot be undone.',
      async () => {
        if (clearing) return;
        setClearing(true);
        const { error } = await clearAllNotifications();
        setClearing(false);
        if (error) {
          customAlert.error('Clear Failed', error);
          return;
        }
        customAlert.success('Notifications Cleared', 'All notifications have been deleted.');
      },
      undefined,
      'Clear All',
      'Cancel',
      true
    );
  }

  if (isLoading && notifications.length === 0) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.headerRow}>
        <View style={styles.headerTextWrap}>
          <Title>{title}</Title>
          <Subtitle style={styles.subtitle}>{subtitle}</Subtitle>
        </View>
        {(unreadCount > 0 || notifications.length > 0) && (
          <View style={styles.headerActions}>
            {unreadCount > 0 && (
              <Pressable
                onPress={markAllAsRead}
                disabled={clearing}
                accessibilityRole="button"
                accessibilityLabel="Mark all notifications as read"
                style={({ pressed }) => [
                  styles.markAllBtn,
                  clearing && styles.btnDisabled,
                  pressed && styles.btnPressed,
                ]}>
                <Ionicons name="checkmark-done" size={16} color={theme.colors.primaryDark} />
                <Text style={styles.markAllText}>Mark read</Text>
              </Pressable>
            )}
            {notifications.length > 0 && (
              <Pressable
                onPress={handleClearAllPress}
                disabled={clearing}
                accessibilityRole="button"
                accessibilityLabel="Clear All Notifications"
                style={({ pressed }) => [
                  styles.clearAllBtn,
                  clearing && styles.btnDisabled,
                  pressed && styles.btnPressed,
                ]}>
                {clearing ? (
                  <ActivityIndicator size="small" color={theme.colors.danger} />
                ) : (
                  <Ionicons name="trash-outline" size={15} color={theme.colors.danger} />
                )}
                <Text style={styles.clearAllText}>{clearing ? 'Clearing…' : 'Clear All'}</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      {permissionStatus === 'denied' && (
        <View style={styles.permissionBanner}>
          <View style={styles.permissionIconBox}>
            <Ionicons name="volume-mute-outline" size={18} color={theme.colors.orangeText} />
          </View>
          <View style={styles.permissionTextBox}>
            <Text style={styles.permissionTitle}>Notifications & Sounds Disabled</Text>
            <Text style={styles.permissionBody}>
              Enable notifications in Android Settings to hear request alerts (respects Silent and Do Not Disturb modes).
            </Text>
          </View>
          <Pressable
            onPress={openAppNotificationSettings}
            accessibilityRole="button"
            accessibilityLabel="Open Android notification settings"
            style={({ pressed }) => [styles.permissionBtn, pressed && styles.btnPressed]}>
            <Text style={styles.permissionBtnText}>Settings</Text>
          </Pressable>
        </View>
      )}

      {notifications.length === 0 ? (
        <EmptyState message={emptyMessage} />
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={refresh}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
            />
          }
          contentContainerStyle={styles.listContent}
          renderItem={({ item }: { item: AppNotification }) => (
            <Pressable
              onPress={() => {
                if (!item.is_read) {
                  markAsRead(item.id);
                }
              }}
              style={({ pressed }) => [
                styles.itemCard,
                !item.is_read && styles.itemCardUnread,
                pressed && styles.cardPressed,
              ]}>
              <View
                style={[
                  styles.iconBox,
                  !item.is_read ? styles.iconBoxUnread : styles.iconBoxRead,
                ]}>
                <Ionicons
                  name={!item.is_read ? 'notifications' : 'notifications-outline'}
                  size={20}
                  color={!item.is_read ? theme.colors.orange : theme.colors.primary}
                />
              </View>
              <View style={styles.textBox}>
                <View style={styles.itemTopRow}>
                  <Text
                    style={[
                      styles.itemTitle,
                      !item.is_read && styles.itemTitleUnread,
                    ]}>
                    {item.title}
                  </Text>
                  <Text style={styles.itemTime}>
                    {formatRelativeTime(item.created_at)}
                  </Text>
                </View>
                <Text style={styles.itemBody}>{item.body}</Text>
              </View>
              {!item.is_read && <View style={styles.unreadDot} />}
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
    gap: 10,
  },
  headerTextWrap: {
    flex: 1,
  },
  subtitle: {
    marginBottom: 0,
  },
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.primarySubtle,
  },
  markAllText: {
    color: theme.colors.primaryDark,
    fontSize: 12,
    fontWeight: '700',
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.dangerLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  clearAllText: {
    color: theme.colors.danger,
    fontSize: 12.5,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  btnPressed: {
    opacity: 0.8,
  },
  permissionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.orangeLight,
    borderWidth: 1,
    borderColor: theme.colors.orangeSubtle,
    borderRadius: theme.radius.md,
    padding: 12,
    marginBottom: 14,
  },
  permissionIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionTextBox: {
    flex: 1,
  },
  permissionTitle: {
    color: theme.colors.orangeText,
    fontSize: 13,
    fontWeight: '800',
  },
  permissionBody: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 2,
  },
  permissionBtn: {
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 34,
    justifyContent: 'center',
  },
  permissionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  listContent: {
    paddingBottom: 24,
    gap: 10,
  },
  itemCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    ...theme.shadows.card,
  },
  itemCardUnread: {
    backgroundColor: '#FFFDF5',
    borderColor: '#FED7AA',
    borderWidth: 1.5,
  },
  cardPressed: {
    opacity: 0.95,
    transform: [{ scale: 0.99 }],
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  iconBoxUnread: {
    backgroundColor: theme.colors.orangeLight,
  },
  iconBoxRead: {
    backgroundColor: theme.colors.primaryLight,
  },
  textBox: {
    flex: 1,
  },
  itemTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  itemTitle: {
    color: theme.colors.text,
    fontSize: 14.5,
    fontWeight: '700',
    flex: 1,
    marginRight: 6,
  },
  itemTitleUnread: {
    color: theme.colors.text,
    fontWeight: '800',
  },
  itemTime: {
    color: theme.colors.muted,
    fontSize: 11.5,
    fontWeight: '500',
  },
  itemBody: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.orange,
    marginLeft: 8,
  },
});
