import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import AdminSubscreenHeader from '@/components/admin-subscreen-header';
import { SectionTitle, StatusPill } from '@/components/admin-ui';
import { customAlert } from '@/components/custom-alert';
import { Card, Screen } from '@/components/ui';
import {
  formatRelativeTime,
  listAdminAnnouncements,
  publishAnnouncement,
  recordAdminActivity,
} from '@/lib/admin';
import { listProfilesByRole } from '@/lib/profiles';
import type { AdminActivityLog, UserRole } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';
import { useAppTheme } from '@/providers/theme-provider';

const AUDIENCES: {
  id: UserRole | 'all';
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    id: 'all',
    label: 'Everyone',
    description: 'All registered customers and mechanics',
    icon: 'people-outline',
  },
  {
    id: 'customer',
    label: 'Customers',
    description: 'Vehicle owners & roadside customers',
    icon: 'car-outline',
  },
  {
    id: 'mechanic',
    label: 'Mechanics',
    description: 'Verified and pending service providers',
    icon: 'construct-outline',
  },
];

const TEMPLATES = [
  {
    id: 'maintenance',
    label: 'Maintenance',
    icon: 'build-outline' as const,
    role: 'all' as const,
    title: 'Scheduled Maintenance Notice',
    body: 'AutoCares will undergo brief scheduled maintenance tonight from 2:00 AM to 2:30 AM PKT. Service requests will resume normally immediately after.',
  },
  {
    id: 'safety',
    label: 'Safety Alert',
    icon: 'warning-outline' as const,
    role: 'all' as const,
    title: 'Weather & Road Safety Advisory',
    body: 'Heavy rain expected in your area. Please drive carefully and use the Emergency SOS button if you experience a roadside breakdown.',
  },
  {
    id: 'mechanics',
    label: 'High Demand',
    icon: 'flash-outline' as const,
    role: 'mechanic' as const,
    title: 'High Demand Alert Nearby',
    body: 'Roadside requests are peaking right now. Go online in your dashboard to accept nearby jobs and boost your earnings.',
  },
  {
    id: 'update',
    label: 'App Update',
    icon: 'sparkles-outline' as const,
    role: 'customer' as const,
    title: 'New AutoCares Features Available',
    body: 'We have updated AutoCares with faster mechanic matching, smoother live tracking, and improved OBD-II diagnostics.',
  },
];

export default function AdminAnnouncements() {
  const { user } = useAuth();
  const { theme, isDark } = useAppTheme();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [role, setRole] = useState<UserRole | 'all'>('all');
  const [sending, setSending] = useState(false);
  const [recipientCounts, setRecipientCounts] = useState<{
    all: number;
    customer: number;
    mechanic: number;
  }>({ all: 0, customer: 0, mechanic: 0 });
  const [history, setHistory] = useState<AdminActivityLog[]>([]);

  const loadMeta = useCallback(async () => {
    const [profilesRes, historyRes] = await Promise.all([
      listProfilesByRole(),
      listAdminAnnouncements(8),
    ]);
    const list = profilesRes.profiles;
    setRecipientCounts({
      all: list.length,
      customer: list.filter((p) => p.role === 'customer').length,
      mechanic: list.filter((p) => p.role === 'mechanic').length,
    });
    setHistory(historyRes.announcements);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadMeta();
    }, [loadMeta])
  );

  function applyTemplate(tpl: (typeof TEMPLATES)[number]) {
    setRole(tpl.role);
    setTitle(tpl.title);
    setBody(tpl.body);
  }

  async function handleSend() {
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();

    if (!trimmedTitle || !trimmedBody) {
      customAlert.warning(
        'Missing details',
        'Please enter both an announcement title and a message body.'
      );
      return;
    }

    const audienceLabel = AUDIENCES.find((a) => a.id === role)?.label || role;
    const estCount = recipientCounts[role === 'admin' ? 'all' : role];

    customAlert.confirm(
      'Confirm Broadcast',
      `Send this announcement to "${audienceLabel}" (${estCount} recipient${estCount === 1 ? '' : 's'})?`,
      async () => {
        setSending(true);
        const result = await publishAnnouncement({
          title: trimmedTitle,
          body: trimmedBody,
          role,
        });
        setSending(false);

        if (result.error && !result.recipientCount) {
          customAlert.error('Could not send announcement', result.error);
          return;
        }

        const deliveredCount = result.recipientCount ?? 0;
        setTitle('');
        setBody('');

        if (user) {
          await recordAdminActivity({
            actor_id: user.id,
            action: 'sent announcement',
            entity_type: 'announcement',
            details: {
              title: trimmedTitle,
              audience: role,
              recipient_count: deliveredCount,
              error: result.error ?? null,
            },
          }).catch(() => {});
        }

        loadMeta();

        if (result.error) {
          customAlert.warning(
            'Partially delivered',
            `Delivered to ${deliveredCount} users before an error: ${result.error}`
          );
        } else {
          customAlert.success(
            'Broadcast Sent',
            `Delivered successfully to ${deliveredCount} user${deliveredCount === 1 ? '' : 's'}.`
          );
        }
      },
      undefined,
      'Send Broadcast',
      'Cancel'
    );
  }

  const selectedAudience = AUDIENCES.find((a) => a.id === role);

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
        <AdminSubscreenHeader
          title="Broadcast Center"
          subtitle="Send push & in-app announcements to targeted user groups."
        />

        {/* Quick Templates */}
        <SectionTitle title="Quick Templates" />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginBottom: 14 }}
          contentContainerStyle={{ gap: 8 }}>
          {TEMPLATES.map((tpl) => (
            <Pressable
              key={tpl.id}
              onPress={() => applyTemplate(tpl)}
              style={({ pressed }) => [
                styles.templateChip,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
                pressed && { opacity: 0.78 },
              ]}>
              <Ionicons name={tpl.icon} size={15} color={theme.colors.primary} />
              <Text style={[styles.templateText, { color: theme.colors.text }]}>{tpl.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Card style={styles.card}>
          <Text style={[styles.sectionLabel, { color: theme.colors.muted }]}>
            Target Audience
          </Text>
          <View style={styles.audienceList}>
            {AUDIENCES.map((audience) => {
              const selected = role === audience.id;
              const count =
                audience.id === 'all'
                  ? recipientCounts.all
                  : audience.id === 'customer'
                  ? recipientCounts.customer
                  : recipientCounts.mechanic;
              return (
                <Pressable
                  key={audience.id}
                  onPress={() => setRole(audience.id)}
                  style={[
                    styles.audienceCard,
                    {
                      backgroundColor: selected
                        ? theme.colors.primaryLight
                        : theme.colors.surfaceSubtle,
                      borderColor: selected ? theme.colors.primary : theme.colors.border,
                    },
                  ]}>
                  <View
                    style={[
                      styles.audienceIconCircle,
                      {
                        backgroundColor: selected
                          ? theme.colors.primary
                          : theme.colors.surface,
                      },
                    ]}>
                    <Ionicons
                      name={audience.icon}
                      size={18}
                      color={selected ? '#FFFFFF' : theme.colors.muted}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.audienceTitle,
                        { color: selected ? theme.colors.primaryDark : theme.colors.text },
                      ]}>
                      {audience.label}
                    </Text>
                    <Text style={[styles.audienceDesc, { color: theme.colors.muted }]}>
                      {audience.description}
                    </Text>
                  </View>
                  <StatusPill label={`${count}`} tone={selected ? 'primary' : 'muted'} />
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.sectionLabel, { color: theme.colors.muted }]}>
            Announcement Title
          </Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. System Maintenance Notice"
            placeholderTextColor={theme.colors.muted}
            maxLength={100}
            style={[
              styles.input,
              {
                backgroundColor: theme.colors.surfaceSubtle,
                borderColor: theme.colors.border,
                color: theme.colors.text,
              },
            ]}
          />

          <View style={styles.labelRow}>
            <Text style={[styles.sectionLabel, { color: theme.colors.muted, marginBottom: 0 }]}>
              Message Content
            </Text>
            <Text style={[styles.counterText, { color: theme.colors.muted }]}>
              {body.length}/500
            </Text>
          </View>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="Write your announcement details here…"
            placeholderTextColor={theme.colors.muted}
            multiline
            numberOfLines={4}
            maxLength={500}
            style={[
              styles.input,
              styles.multilineInput,
              {
                backgroundColor: theme.colors.surfaceSubtle,
                borderColor: theme.colors.border,
                color: theme.colors.text,
              },
            ]}
          />

          {/* Realistic Push Preview */}
          <Text style={[styles.sectionLabel, { color: theme.colors.muted }]}>Live Push Preview</Text>
          <View
            style={[
              styles.previewBox,
              {
                backgroundColor: isDark ? '#0B0F19' : '#F1F5F9',
                borderColor: theme.colors.border,
              },
            ]}>
            <View style={styles.previewTop}>
              <View style={styles.previewAppBadge}>
                <Ionicons name="car-sport" size={11} color="#FFFFFF" />
              </View>
              <Text style={[styles.previewAppName, { color: theme.colors.muted }]}>
                AUTOCARES · {selectedAudience?.label.toUpperCase()}
              </Text>
              <Text style={[styles.previewTime, { color: theme.colors.muted }]}>now</Text>
            </View>
            <Text style={[styles.previewTitle, { color: theme.colors.text }]}>
              {title.trim() || 'Untitled Announcement'}
            </Text>
            <Text style={[styles.previewBody, { color: theme.colors.textSecondary }]}>
              {body.trim() || 'Your broadcast message preview will appear here.'}
            </Text>
          </View>

          <Pressable
            onPress={handleSend}
            disabled={sending || !title.trim() || !body.trim()}
            style={({ pressed }) => [
              styles.sendButton,
              { backgroundColor: theme.colors.primary, ...theme.shadows.primaryButton },
              (!title.trim() || !body.trim() || sending) && { opacity: 0.45 },
              pressed && { opacity: 0.85 },
            ]}>
            {sending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="send" size={16} color="#FFFFFF" />
                <Text style={styles.sendButtonText}>Send Announcement</Text>
              </>
            )}
          </Pressable>
        </Card>

        {history.length > 0 ? (
          <>
            <SectionTitle title="Recent Broadcasts" rightText={`${history.length} sent`} />
            <Card style={styles.historyCard}>
              {history.map((item, idx) => {
                const details = item.details as {
                  title?: string;
                  audience?: string;
                  recipient_count?: number;
                };
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.historyRow,
                      idx < history.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: theme.colors.divider,
                      },
                    ]}>
                    <View
                      style={[
                        styles.historyIcon,
                        { backgroundColor: isDark ? '#2E1065' : '#F3E8FF' },
                      ]}>
                      <Ionicons name="megaphone-outline" size={15} color="#9333EA" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.historyTitle, { color: theme.colors.text }]} numberOfLines={1}>
                        {details?.title || 'Broadcast'}
                      </Text>
                      <Text style={[styles.historyMeta, { color: theme.colors.muted }]}>
                        To {details?.audience || 'all'} · {details?.recipient_count ?? 0} users ·{' '}
                        {formatRelativeTime(item.created_at)}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </Card>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  templateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  templateText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  card: {
    padding: 16,
    marginBottom: 16,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  counterText: {
    fontSize: 11,
    fontWeight: '600',
  },
  audienceList: {
    gap: 8,
    marginBottom: 16,
  },
  audienceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  audienceIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audienceTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  audienceDesc: {
    fontSize: 11.5,
    marginTop: 1,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 92,
    textAlignVertical: 'top',
  },
  previewBox: {
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    marginBottom: 16,
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 7,
  },
  previewAppBadge: {
    width: 18,
    height: 18,
    borderRadius: 5,
    backgroundColor: '#38B8E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewAppName: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    flex: 1,
  },
  previewTime: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  previewTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 3,
  },
  previewBody: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  sendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    paddingVertical: 13,
    paddingHorizontal: 16,
    gap: 8,
  },
  sendButtonText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  historyCard: {
    paddingVertical: 4,
    paddingHorizontal: 14,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  historyIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  historyMeta: {
    fontSize: 11.5,
    marginTop: 1,
  },
});
