import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';

import { useAuth } from '../providers/auth-provider';
import { useAppTheme } from '../providers/theme-provider';
import AutoCaresLogo from './autocares-logo';
import { Avatar } from './avatar';

export type PillTone = 'primary' | 'success' | 'warning' | 'danger' | 'yellow' | 'purple' | 'muted';

export function useTonePalette(tone: PillTone) {
  const { isDark, theme } = useAppTheme();
  switch (tone) {
    case 'primary':
      return {
        bg: theme.colors.primaryLight,
        border: isDark ? '#155E75' : '#BAE6FD',
        text: isDark ? '#7DD3FC' : '#0369A1',
        solid: theme.colors.primary,
      };
    case 'success':
      return {
        bg: isDark ? '#052E16' : '#DCFCE7',
        border: isDark ? '#166534' : '#86EFAC',
        text: isDark ? '#4ADE80' : '#15803D',
        solid: isDark ? '#22C55E' : '#16A34A',
      };
    case 'warning':
      return {
        bg: isDark ? '#331B00' : '#FFF7ED',
        border: isDark ? '#9A3412' : '#FDBA74',
        text: isDark ? '#FDBA74' : '#C2410C',
        solid: theme.colors.orange,
      };
    case 'danger':
      return {
        bg: isDark ? '#3B0D0D' : '#FEF2F2',
        border: isDark ? '#991B1B' : '#FECACA',
        text: isDark ? '#FCA5A5' : '#B91C1C',
        solid: isDark ? '#EF4444' : '#DC2626',
      };
    case 'yellow':
      return {
        bg: isDark ? '#2A2402' : '#FEF9C3',
        border: isDark ? '#854D0E' : '#FDE047',
        text: isDark ? '#FDE047' : '#854D0E',
        solid: '#EAB308',
      };
    case 'purple':
      return {
        bg: isDark ? '#2E1065' : '#F3E8FF',
        border: isDark ? '#6B21A8' : '#D8B4FE',
        text: isDark ? '#D8B4FE' : '#7E22CE',
        solid: '#9333EA',
      };
    default:
      return {
        bg: theme.colors.surfaceSubtle,
        border: theme.colors.border,
        text: theme.colors.textSecondary,
        solid: theme.colors.muted,
      };
  }
}

export function AdminHeader({
  title,
  subtitle,
  badge = 'ADMIN CONSOLE',
  rightAction,
  showAvatar = true,
  live = true,
}: {
  title: string;
  subtitle?: string;
  badge?: string;
  rightAction?: ReactNode;
  showAvatar?: boolean;
  live?: boolean;
}) {
  const { theme, isDark } = useAppTheme();
  const { profile } = useAuth();
  const [pulse] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!live) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.35, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [live, pulse]);

  return (
    <View style={styles.headerWrap}>
      <View style={styles.headerTopRow}>
        <View style={styles.headerBrandRow}>
          <AutoCaresLogo size="sm" />
          <View
            style={[
              styles.livePill,
              {
                backgroundColor: isDark ? '#0B293A' : '#EBF8FD',
                borderColor: isDark ? '#155E75' : '#BAE6FD',
              },
            ]}>
            {live ? (
              <Animated.View
                style={[styles.liveDot, { opacity: pulse, backgroundColor: '#22C55E' }]}
              />
            ) : null}
            <Text style={[styles.livePillText, { color: isDark ? '#7DD3FC' : '#0369A1' }]}>
              {badge}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {rightAction}
          {showAvatar ? (
            <Pressable
              onPress={() => router.push('/(admin)/profile')}
              accessibilityRole="button"
              accessibilityLabel="Open admin profile"
              style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
              <Avatar url={profile?.avatar_url} name={profile?.full_name || 'Admin'} size={36} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <Text style={[styles.headerTitle, { color: theme.colors.text }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.headerSubtitle, { color: theme.colors.muted }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

export function AdminIconButton({
  icon,
  label,
  onPress,
  tone = 'muted',
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label?: string;
  onPress: () => void;
  tone?: PillTone;
  disabled?: boolean;
}) {
  const { theme } = useAppTheme();
  const palette = useTonePalette(tone);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconBtn,
        {
          backgroundColor: tone === 'muted' ? theme.colors.surface : palette.bg,
          borderColor: tone === 'muted' ? theme.colors.border : palette.border,
          opacity: disabled ? 0.5 : pressed ? 0.78 : 1,
        },
      ]}>
      <Ionicons name={icon} size={15} color={tone === 'muted' ? theme.colors.text : palette.text} />
      {label ? (
        <Text
          style={[
            styles.iconBtnLabel,
            { color: tone === 'muted' ? theme.colors.text : palette.text },
          ]}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function KpiCard({
  label,
  value,
  icon,
  tone = 'primary',
  subtitle,
  active = false,
  onPress,
  style,
}: {
  label: string;
  value: string | number;
  icon: keyof typeof Ionicons.glyphMap;
  tone?: PillTone;
  subtitle?: string;
  active?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  const { theme } = useAppTheme();
  const palette = useTonePalette(tone);

  const content = (
    <View
      style={[
        styles.kpiCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: active ? palette.solid : theme.colors.border,
          borderWidth: active ? 1.5 : 1,
          ...theme.shadows.card,
        },
        style,
      ]}>
      <View style={styles.kpiTopRow}>
        <View style={[styles.kpiIconCircle, { backgroundColor: palette.bg }]}>
          <Ionicons name={icon} size={16} color={palette.solid} />
        </View>
        {subtitle ? (
          <Text style={[styles.kpiSub, { color: palette.text }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.kpiValue, { color: theme.colors.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.kpiLabel, { color: theme.colors.muted }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.88, transform: [{ scale: 0.985 }] }]}>
        {content}
      </Pressable>
    );
  }
  return <View style={{ flex: 1 }}>{content}</View>;
}

export function AdminSearchBar({
  value,
  onChangeText,
  placeholder,
  rightSlot,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  rightSlot?: ReactNode;
}) {
  const { theme } = useAppTheme();
  return (
    <View style={styles.searchRow}>
      <View
        style={[
          styles.searchBar,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
          },
        ]}>
        <Ionicons name="search-outline" size={17} color={theme.colors.muted} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.searchInput, { color: theme.colors.text }]}
        />
        {value.length > 0 ? (
          <Pressable onPress={() => onChangeText('')} hitSlop={8}>
            <Ionicons name="close-circle" size={17} color={theme.colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {rightSlot}
    </View>
  );
}

export function FilterChipRow<T extends string>({
  items,
  selected,
  onSelect,
  scrollable = true,
}: {
  items: { id: T; label: string; count?: number; tone?: PillTone }[];
  selected: T;
  onSelect: (id: T) => void;
  scrollable?: boolean;
}) {
  const { theme } = useAppTheme();

  const chips = items.map((item) => {
    const isActive = selected === item.id;
    return (
      <Pressable
        key={item.id}
        onPress={() => onSelect(item.id)}
        style={({ pressed }) => [
          styles.filterChip,
          {
            backgroundColor: isActive ? theme.colors.primary : theme.colors.surface,
            borderColor: isActive ? theme.colors.primary : theme.colors.border,
          },
          pressed && { opacity: 0.85 },
        ]}>
        <Text
          style={[
            styles.filterChipText,
            { color: isActive ? '#FFFFFF' : theme.colors.text },
          ]}>
          {item.label}
        </Text>
        {item.count !== undefined ? (
          <View
            style={[
              styles.filterCountPill,
              {
                backgroundColor: isActive
                  ? 'rgba(255,255,255,0.28)'
                  : theme.colors.surfaceSubtle,
              },
            ]}>
            <Text
              style={[
                styles.filterCountText,
                { color: isActive ? '#FFFFFF' : theme.colors.muted },
              ]}>
              {item.count}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  });

  if (!scrollable) {
    return <View style={styles.filterWrap}>{chips}</View>;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.filterScroll}
      contentContainerStyle={styles.filterScrollContent}>
      {chips}
    </ScrollView>
  );
}

export function StatusPill({
  label,
  tone = 'muted',
  icon,
  dot = false,
}: {
  label: string;
  tone?: PillTone;
  icon?: keyof typeof Ionicons.glyphMap;
  dot?: boolean;
}) {
  const palette = useTonePalette(tone);
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}>
      {dot ? <View style={[styles.pillDot, { backgroundColor: palette.solid }]} /> : null}
      {icon ? <Ionicons name={icon} size={11} color={palette.text} /> : null}
      <Text style={[styles.pillText, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

export function HorizontalBarRow({
  label,
  value,
  maxValue,
  displayRight,
  color,
}: {
  label: string;
  value: number;
  maxValue: number;
  displayRight: string;
  color: string;
}) {
  const { theme } = useAppTheme();
  const pct = maxValue > 0 ? Math.min(100, Math.max(value > 0 ? 4 : 0, (value / maxValue) * 100)) : 0;

  return (
    <View style={styles.barRow}>
      <View style={styles.barLabelRow}>
        <Text style={[styles.barLabel, { color: theme.colors.text }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.barRight, { color: theme.colors.muted }]}>{displayRight}</Text>
      </View>
      <View style={[styles.barTrack, { backgroundColor: theme.colors.surfaceSubtle }]}>
        <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

export function VerticalBarChart({
  data,
  height = 128,
}: {
  data: { label: string; value: number; highlight?: boolean }[];
  height?: number;
}) {
  const { theme } = useAppTheme();
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <View style={[styles.vChartWrap, { height: height + 38 }]}>
      <View style={[styles.vChartBars, { height }]}>
        {data.map((point, idx) => {
          const barH = point.value > 0 ? Math.max(8, (point.value / maxVal) * (height - 20)) : 4;
          return (
            <View key={`${point.label}-${idx}`} style={styles.vChartCol}>
              <Text style={[styles.vChartVal, { color: point.value > 0 ? theme.colors.text : theme.colors.muted }]}>
                {point.value > 0 ? point.value : ''}
              </Text>
              <View
                style={[
                  styles.vChartBar,
                  {
                    height: barH,
                    backgroundColor: point.value === 0
                      ? theme.colors.surfaceSubtle
                      : point.highlight
                      ? theme.colors.orange
                      : theme.colors.primary,
                  },
                ]}
              />
            </View>
          );
        })}
      </View>
      <View style={[styles.vChartAxis, { borderTopColor: theme.colors.border }]}>
        {data.map((point, idx) => (
          <Text key={`lbl-${point.label}-${idx}`} style={[styles.vChartLabel, { color: theme.colors.muted }]} numberOfLines={1}>
            {point.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function AdminDetailModal({
  visible,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { theme } = useAppTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.modalBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.modalSheet,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.colors.border }]}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[styles.modalTitle, { color: theme.colors.text }]} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={[styles.modalSub, { color: theme.colors.muted }]} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={[styles.modalCloseBtn, { backgroundColor: theme.colors.surfaceSubtle }]}>
              <Ionicons name="close" size={18} color={theme.colors.text} />
            </Pressable>
          </View>

          <ScrollView style={styles.modalBody} contentContainerStyle={{ paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>

          {footer ? (
            <View style={[styles.modalFooter, { borderTopColor: theme.colors.border }]}>
              {footer}
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

export function DetailFieldRow({
  icon,
  label,
  value,
  mono = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  mono?: boolean;
}) {
  const { theme } = useAppTheme();
  return (
    <View style={[styles.detailRow, { borderBottomColor: theme.colors.divider }]}>
      <View style={[styles.detailIconWrap, { backgroundColor: theme.colors.surfaceSubtle }]}>
        <Ionicons name={icon} size={14} color={theme.colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.detailLabel, { color: theme.colors.muted }]}>{label}</Text>
        <Text
          selectable
          style={[
            styles.detailValue,
            { color: theme.colors.text },
            mono && { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 12 },
          ]}>
          {value}
        </Text>
      </View>
    </View>
  );
}

export function SectionTitle({
  title,
  rightText,
  onRightPress,
}: {
  title: string;
  rightText?: string;
  onRightPress?: () => void;
}) {
  const { theme } = useAppTheme();
  return (
    <View style={styles.sectionHeader}>
      <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>{title}</Text>
      {rightText ? (
        onRightPress ? (
          <Pressable onPress={onRightPress} hitSlop={6}>
            <Text style={[styles.sectionRightLink, { color: theme.colors.primary }]}>{rightText}</Text>
          </Pressable>
        ) : (
          <Text style={[styles.sectionRight, { color: theme.colors.muted }]}>{rightText}</Text>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headerWrap: {
    marginBottom: 14,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  headerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  livePillText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    lineHeight: 30,
  },
  headerSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 2,
  },
  iconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  iconBtnLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  kpiCard: {
    borderRadius: 14,
    padding: 11,
  },
  kpiTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 4,
  },
  kpiIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiSub: {
    fontSize: 10,
    fontWeight: '700',
    flexShrink: 1,
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  filterScroll: {
    flexGrow: 0,
    marginBottom: 12,
  },
  filterScrollContent: {
    gap: 7,
    paddingRight: 8,
  },
  filterWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 12,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterCountPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  filterCountText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  pillText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  barRow: {
    marginBottom: 10,
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
    gap: 8,
  },
  barLabel: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  barRight: {
    fontSize: 12,
    fontWeight: '700',
  },
  barTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
  },
  vChartWrap: {
    width: '100%',
  },
  vChartBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 2,
  },
  vChartCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  vChartVal: {
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 4,
  },
  vChartBar: {
    width: '72%',
    maxWidth: 28,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  vChartAxis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 6,
    marginTop: 6,
  },
  vChartLabel: {
    flex: 1,
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalSheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '86%',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: 12,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  modalFooter: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  detailIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  detailValue: {
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  sectionRight: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionRightLink: {
    fontSize: 12,
    fontWeight: '700',
  },
});
