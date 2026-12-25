import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  AdminHeader,
  AdminIconButton,
  HorizontalBarRow,
  KpiCard,
  SectionTitle,
  StatusPill,
  VerticalBarChart,
} from '../../../components/admin-ui';
import { Avatar } from '../../../components/avatar';
import { customAlert } from '../../../components/custom-alert';
import { Card, ErrorText, Field, LoadingState, Screen } from '../../../components/ui';
import { exportRowsToCsv, listAdminPayments, listServiceCategories } from '../../../lib/admin';
import { listMechanicsByVerificationStatus } from '../../../lib/mechanics';
import { formatPKR } from '../../../lib/payments';
import { listProfilesByRole } from '../../../lib/profiles';
import { listAllRequests } from '../../../lib/requests';
import type {
  MechanicProfile,
  PaymentRecord,
  Profile,
  ServiceCategory,
  ServiceRequest,
} from '../../../lib/types';
import { useAppTheme } from '../../../providers/theme-provider';

type Preset = '7d' | '30d' | '90d' | 'all' | 'custom';

const BAR_COLORS = ['#38B8E8', '#FF9800', '#16A34A', '#9333EA', '#EAB308', '#EF4444', '#06B6D4'];

function dateString(date: Date) {
  return date.toISOString().slice(0, 10);
}

function getPresetDates(preset: Preset): { from: string; to: string } {
  const now = new Date();
  const to = dateString(now);
  if (preset === '7d') return { from: dateString(new Date(now.getTime() - 6 * 86400000)), to };
  if (preset === '30d') return { from: dateString(new Date(now.getTime() - 29 * 86400000)), to };
  if (preset === '90d') return { from: dateString(new Date(now.getTime() - 89 * 86400000)), to };
  return { from: '2020-01-01', to };
}

export default function AdminAnalytics() {
  const { theme, isDark } = useAppTheme();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [mechanics, setMechanics] = useState<MechanicProfile[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [preset, setPreset] = useState<Preset>('30d');
  const [fromDate, setFromDate] = useState(() => dateString(new Date(Date.now() - 29 * 86400000)));
  const [toDate, setToDate] = useState(() => dateString(new Date()));
  const [showAllCompleted, setShowAllCompleted] = useState(false);
  const [showAllCancelled, setShowAllCancelled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [profileRes, requestRes, mechanicRes, categoryRes, paymentRes] = await Promise.all([
      listProfilesByRole(),
      listAllRequests(),
      listMechanicsByVerificationStatus(),
      listServiceCategories(true),
      listAdminPayments(500),
    ]);
    setProfiles(profileRes.profiles);
    setRequests(requestRes.requests);
    setMechanics(mechanicRes.mechanics);
    setCategories(categoryRes.categories);
    setPayments(paymentRes.payments);
    const errors = [
      profileRes.error,
      requestRes.error,
      mechanicRes.error,
      categoryRes.error,
    ].filter((m): m is string => Boolean(m));
    setError(errors.length ? errors.join('\n') : null);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  function selectPreset(next: Preset) {
    setPreset(next);
    if (next === 'custom') return;
    const range = getPresetDates(next);
    setFromDate(range.from);
    setToDate(range.to);
  }

  const dateError = useMemo(() => {
    if (preset === 'all') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
      return 'Enter dates in YYYY-MM-DD format.';
    }
    const parsedFrom = new Date(`${fromDate}T00:00:00Z`);
    const parsedTo = new Date(`${toDate}T00:00:00Z`);
    if (
      Number.isNaN(parsedFrom.getTime()) ||
      Number.isNaN(parsedTo.getTime()) ||
      parsedFrom.toISOString().slice(0, 10) !== fromDate ||
      parsedTo.toISOString().slice(0, 10) !== toDate
    ) {
      return 'Enter valid calendar dates.';
    }
    if (fromDate > toDate) return 'Start date must be on or before end date.';
    return null;
  }, [fromDate, toDate, preset]);

  const report = useMemo(() => {
    const customers = profiles.filter((p) => p.role === 'customer').length;
    const mechanicUsers = profiles.filter((p) => p.role === 'mechanic').length;
    const disabledUsers = profiles.filter((p) => p.is_disabled).length;

    const pendingMech = mechanics.filter((m) => m.verification_status === 'pending').length;
    const approvedMech = mechanics.filter((m) => m.verification_status === 'approved').length;
    const rejectedMech = mechanics.filter((m) => m.verification_status === 'rejected').length;

    const inRange = (iso: string | null | undefined) => {
      if (!iso) return false;
      if (preset === 'all') return true;
      if (dateError) return false;
      const d = iso.slice(0, 10);
      return d >= fromDate && d <= toDate;
    };

    const matchingRequests = requests.filter((r) => inRange(r.created_at));
    const completed = requests.filter(
      (r) => r.status === 'completed' && inRange(r.completed_at ?? r.updated_at)
    );
    const cancelled = requests.filter((r) => r.status === 'cancelled' && inRange(r.updated_at));
    const disputes = matchingRequests.filter((r) => r.dispute_flag).length;
    const sosCount = matchingRequests.filter((r) => r.is_sos).length;
    const activeCount = requests.filter((r) =>
      ['pending', 'accepted', 'on_the_way', 'en_route', 'arrived', 'in_progress'].includes(r.status)
    ).length;

    // Revenue: prefer paid payments table records, fallback to completed request totals
    const paidPaymentsInRange = payments.filter(
      (p) => p.status === 'paid' && inRange(p.paid_at ?? p.created_at)
    );
    const paymentRevenue = paidPaymentsInRange.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const requestRevenue = completed.reduce(
      (sum, r) => sum + Number(r.repair_charges ?? r.final_cost ?? 0) + Number(r.diagnosis_fee ?? 0),
      0
    );
    const totalRevenue = paymentRevenue > 0 ? paymentRevenue : requestRevenue;
    const avgJobValue = completed.length > 0 ? Math.round(totalRevenue / completed.length) : 0;

    const resolvedTotal = completed.length + cancelled.length;
    const completionRate = resolvedTotal > 0 ? Math.round((completed.length / resolvedTotal) * 100) : 0;
    const cancelRate = resolvedTotal > 0 ? Math.round((cancelled.length / resolvedTotal) * 100) : 0;

    const byProblem = new Map<string, number>();
    for (const req of matchingRequests) {
      byProblem.set(req.problem_type, (byProblem.get(req.problem_type) ?? 0) + 1);
    }
    const sortedProblems = [...byProblem.entries()].sort((a, b) => b[1] - a[1]);

    const categoryLabels = new Map<string, string>();
    for (const cat of categories) categoryLabels.set(cat.id, cat.label);

    // Build 7-day trend chart ending at min(toDate, today)
    const trendBuckets: { key: string; label: string; value: number; highlight?: boolean }[] = [];
    const anchor = preset === 'all' ? new Date() : new Date(`${toDate}T12:00:00Z`);
    const safeAnchor = Number.isNaN(anchor.getTime()) ? new Date() : anchor;
    for (let i = 6; i >= 0; i--) {
      const d = new Date(safeAnchor.getTime() - i * 86400000);
      const key = dateString(d);
      const label = d.toLocaleDateString([], { weekday: 'short' }).slice(0, 3);
      trendBuckets.push({ key, label, value: 0 });
    }
    for (const req of requests) {
      const k = req.created_at.slice(0, 10);
      const bucket = trendBuckets.find((b) => b.key === k);
      if (bucket) bucket.value++;
    }
    const maxBucket = Math.max(0, ...trendBuckets.map((b) => b.value));
    const trendChart = trendBuckets.map((b) => ({
      label: b.label,
      value: b.value,
      highlight: maxBucket > 0 && b.value === maxBucket,
    }));

    // Top mechanics leaderboard
    const topMechanics = [...mechanics]
      .filter((m) => m.verification_status === 'approved')
      .sort((a, b) => b.completed_jobs - a.completed_jobs || b.average_rating - a.average_rating)
      .slice(0, 5);

    return {
      customers,
      mechanicUsers,
      disabledUsers,
      pendingMech,
      approvedMech,
      rejectedMech,
      matchingRequests,
      completed,
      cancelled,
      disputes,
      sosCount,
      activeCount,
      totalRevenue,
      avgJobValue,
      completionRate,
      cancelRate,
      sortedProblems,
      categoryLabels,
      trendChart,
      topMechanics,
      hasLivePayments: paymentRevenue > 0,
    };
  }, [profiles, requests, mechanics, categories, payments, preset, dateError, fromDate, toDate]);

  async function handleExport() {
    if (report.matchingRequests.length === 0) {
      customAlert.info('Nothing to export', 'No requests fall in the selected date range.');
      return;
    }
    const res = await exportRowsToCsv(
      `autocares-report-${fromDate}-to-${toDate}.csv`,
      ['Request ID', 'Category', 'Status', 'Customer', 'SOS', 'Dispute', 'Cost PKR', 'Date'],
      report.matchingRequests.map((r) => [
        r.id,
        report.categoryLabels.get(r.problem_type) ?? r.problem_type,
        r.status,
        r.profiles?.full_name ?? '',
        r.is_sos ? 'Yes' : 'No',
        r.dispute_flag ? 'Yes' : 'No',
        r.repair_charges ?? r.final_cost ?? r.diagnosis_fee ?? 0,
        r.created_at,
      ])
    );
    if (res.ok) customAlert.success('Report Exported', res.message);
    else customAlert.error('Export Failed', res.message);
  }

  const totalMechanics = Math.max(1, report.approvedMech + report.pendingMech + report.rejectedMech);
  const completedList = showAllCompleted ? report.completed : report.completed.slice(0, 4);
  const cancelledList = showAllCancelled ? report.cancelled : report.cancelled.slice(0, 4);

  if (loading) {
    return (
      <Screen>
        <LoadingState label="Crunching platform analytics…" />
      </Screen>
    );
  }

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
              load();
            }}
            tintColor={theme.colors.primary}
          />
        }>
        <AdminHeader
          title="Analytics & Reports"
          subtitle="Executive insights, revenue trends, and platform health."
          badge="EXECUTIVE"
          rightAction={
            <AdminIconButton icon="download-outline" label="Export" onPress={handleExport} />
          }
        />

        {/* Date Range Presets */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginBottom: 12 }}
          contentContainerStyle={{ gap: 7 }}>
          {(
            [
              ['7d', 'Last 7 days'],
              ['30d', 'Last 30 days'],
              ['90d', 'Last 90 days'],
              ['all', 'All time'],
              ['custom', 'Custom'],
            ] as const
          ).map(([id, label]) => {
            const active = preset === id;
            return (
              <Pressable
                key={id}
                onPress={() => selectPreset(id)}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? theme.colors.primary : theme.colors.surface,
                    borderColor: active ? theme.colors.primary : theme.colors.border,
                  },
                ]}>
                <Text
                  style={[
                    styles.presetText,
                    { color: active ? '#FFFFFF' : theme.colors.text },
                  ]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {preset === 'custom' ? (
          <Card style={styles.customDateCard}>
            <View style={styles.dateRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.dateLabel, { color: theme.colors.muted }]}>Start Date</Text>
                <Field
                  value={fromDate}
                  onChangeText={setFromDate}
                  placeholder="2026-01-01"
                  style={{ marginBottom: 0, minHeight: 42 }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.dateLabel, { color: theme.colors.muted }]}>End Date</Text>
                <Field
                  value={toDate}
                  onChangeText={setToDate}
                  placeholder="2026-01-31"
                  style={{ marginBottom: 0, minHeight: 42 }}
                />
              </View>
            </View>
            <ErrorText message={dateError} />
          </Card>
        ) : null}

        <ErrorText message={error} />

        {/* Hero Revenue & Health Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: isDark ? '#0B293A' : '#0F172A',
              borderColor: isDark ? '#155E75' : '#1E293B',
            },
          ]}>
          <View style={styles.heroTopRow}>
            <View>
              <Text style={styles.heroEyebrow}>
                {report.hasLivePayments ? 'COLLECTED REVENUE' : 'EST. COMPLETED VALUE'}
              </Text>
              <Text style={styles.heroValue}>{formatPKR(report.totalRevenue)}</Text>
            </View>
            <View style={styles.heroIconBadge}>
              <Ionicons name="trending-up" size={22} color="#38B8E8" />
            </View>
          </View>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatItem}>
              <Text style={styles.heroStatNum}>{report.completionRate}%</Text>
              <Text style={styles.heroStatLbl}>Completion</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStatItem}>
              <Text style={styles.heroStatNum}>{formatPKR(report.avgJobValue).replace(' PKR', '')}</Text>
              <Text style={styles.heroStatLbl}>Avg Job</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStatItem}>
              <Text style={[styles.heroStatNum, report.disputes > 0 && { color: '#FCA5A5' }]}>
                {report.disputes}
              </Text>
              <Text style={styles.heroStatLbl}>Disputes</Text>
            </View>
          </View>

          <View style={styles.heroProgressTrack}>
            <View
              style={[
                styles.heroProgressFill,
                { width: `${report.completionRate}%`, backgroundColor: '#22C55E' },
              ]}
            />
            <View
              style={[
                styles.heroProgressFill,
                { width: `${report.cancelRate}%`, backgroundColor: '#EF4444' },
              ]}
            />
          </View>
          <View style={styles.heroLegend}>
            <Text style={styles.heroLegendTxt}>● {report.completed.length} Completed</Text>
            <Text style={[styles.heroLegendTxt, { color: '#FCA5A5' }]}>
              ● {report.cancelled.length} Cancelled
            </Text>
            <Text style={[styles.heroLegendTxt, { color: '#7DD3FC' }]}>
              ● {report.activeCount} Live Now
            </Text>
          </View>
        </View>

        {/* KPI Grid */}
        <View style={styles.kpiGridRow}>
          <KpiCard label="Customers" value={report.customers} icon="car-sport" tone="primary" />
          <KpiCard label="Mechanics" value={report.mechanicUsers} icon="construct" tone="warning" />
          <KpiCard label="Requests" value={report.matchingRequests.length} icon="layers" tone="purple" />
        </View>
        <View style={[styles.kpiGridRow, { marginBottom: 14 }]}>
          <KpiCard label="Completed" value={report.completed.length} icon="checkmark-done" tone="success" />
          <KpiCard label="SOS Alerts" value={report.sosCount} icon="warning" tone="danger" />
          <KpiCard label="Suspended" value={report.disabledUsers} icon="ban" tone="muted" />
        </View>

        {/* 7-Day Activity Chart */}
        <Card style={styles.chartCard}>
          <SectionTitle title="7-Day Request Trend" rightText="Peak highlighted" />
          <VerticalBarChart data={report.trendChart} height={116} />
        </Card>

        {/* Mechanic Verification Funnel */}
        <Card style={styles.chartCard}>
          <SectionTitle
            title="Mechanic Verification Funnel"
            rightText={`${report.approvedMech + report.pendingMech + report.rejectedMech} total`}
          />
          <View style={[styles.funnelBar, { backgroundColor: theme.colors.surfaceSubtle }]}>
            {report.approvedMech > 0 ? (
              <View
                style={{
                  flex: report.approvedMech / totalMechanics,
                  backgroundColor: '#16A34A',
                }}
              />
            ) : null}
            {report.pendingMech > 0 ? (
              <View
                style={{
                  flex: report.pendingMech / totalMechanics,
                  backgroundColor: '#F59E0B',
                }}
              />
            ) : null}
            {report.rejectedMech > 0 ? (
              <View
                style={{
                  flex: report.rejectedMech / totalMechanics,
                  backgroundColor: '#EF4444',
                }}
              />
            ) : null}
          </View>
          <View style={styles.funnelLegendRow}>
            <StatusPill label={`Approved ${report.approvedMech}`} tone="success" dot />
            <StatusPill label={`Pending ${report.pendingMech}`} tone="yellow" dot />
            <StatusPill label={`Rejected ${report.rejectedMech}`} tone="danger" dot />
          </View>
        </Card>

        {/* Requests by Category */}
        <Card style={styles.chartCard}>
          <SectionTitle
            title="Requests by Category"
            rightText={`${report.matchingRequests.length} total`}
          />
          {report.sortedProblems.length === 0 ? (
            <Text style={[styles.emptyHint, { color: theme.colors.muted }]}>
              No requests recorded in this period.
            </Text>
          ) : (
            report.sortedProblems.map(([key, count], idx) => {
              const total = Math.max(1, report.matchingRequests.length);
              const pct = Math.round((count / total) * 100);
              return (
                <HorizontalBarRow
                  key={key}
                  label={report.categoryLabels.get(key) ?? key.replace(/_/g, ' ')}
                  value={count}
                  maxValue={report.sortedProblems[0][1]}
                  displayRight={`${count} (${pct}%)`}
                  color={BAR_COLORS[idx % BAR_COLORS.length]}
                />
              );
            })
          )}
        </Card>

        {/* Top Performing Mechanics */}
        {report.topMechanics.length > 0 ? (
          <Card style={styles.chartCard}>
            <SectionTitle title="Top Performing Mechanics" rightText="Approved" />
            {report.topMechanics.map((m, idx) => (
              <View
                key={m.user_id}
                style={[
                  styles.leaderRow,
                  idx < report.topMechanics.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.divider,
                  },
                ]}>
                <View
                  style={[
                    styles.rankBadge,
                    {
                      backgroundColor:
                        idx === 0 ? '#FEF3C7' : idx === 1 ? '#E2E8F0' : theme.colors.surfaceSubtle,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.rankText,
                      { color: idx === 0 ? '#B45309' : theme.colors.text },
                    ]}>
                    {idx + 1}
                  </Text>
                </View>
                <Avatar
                  url={m.profiles?.avatar_url}
                  name={m.workshop_name || m.profiles?.full_name || 'Mechanic'}
                  size={36}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.leaderName, { color: theme.colors.text }]} numberOfLines={1}>
                    {m.workshop_name || m.profiles?.full_name || 'Mechanic'}
                  </Text>
                  <Text style={[styles.leaderMeta, { color: theme.colors.muted }]}>
                    {m.completed_jobs} jobs completed
                  </Text>
                </View>
                <View style={styles.ratingPill}>
                  <Ionicons name="star" size={12} color="#F59E0B" />
                  <Text style={[styles.ratingTxt, { color: theme.colors.text }]}>
                    {Number(m.average_rating || 0).toFixed(1)}
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        ) : null}

        {/* Completed Job Report */}
        <SectionTitle
          title={`Completed Jobs (${report.completed.length})`}
          rightText={
            report.completed.length > 4
              ? showAllCompleted
                ? 'Show less'
                : 'Show all'
              : undefined
          }
          onRightPress={() => setShowAllCompleted((v) => !v)}
        />
        {completedList.length === 0 ? (
          <Card>
            <Text style={[styles.emptyHint, { color: theme.colors.muted }]}>
              No completed jobs in this date range.
            </Text>
          </Card>
        ) : (
          <Card style={styles.listCard}>
            {completedList.map((req, idx) => (
              <View
                key={req.id}
                style={[
                  styles.reportRow,
                  idx < completedList.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.divider,
                  },
                ]}>
                <View style={[styles.reportDot, { backgroundColor: '#16A34A' }]} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.reportTitle, { color: theme.colors.text }]}>
                    {report.categoryLabels.get(req.problem_type) ?? req.problem_type}
                  </Text>
                  <Text style={[styles.reportSub, { color: theme.colors.muted }]}>
                    {new Date(req.completed_at ?? req.created_at).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
                <Text style={[styles.reportAmount, { color: '#16A34A' }]}>
                  {formatPKR(Number(req.repair_charges ?? req.final_cost ?? req.diagnosis_fee ?? 0))}
                </Text>
              </View>
            ))}
          </Card>
        )}

        {/* Cancelled Job Report */}
        <SectionTitle
          title={`Cancelled Jobs (${report.cancelled.length})`}
          rightText={
            report.cancelled.length > 4
              ? showAllCancelled
                ? 'Show less'
                : 'Show all'
              : undefined
          }
          onRightPress={() => setShowAllCancelled((v) => !v)}
        />
        {cancelledList.length === 0 ? (
          <Card>
            <Text style={[styles.emptyHint, { color: theme.colors.muted }]}>
              No cancelled jobs in this date range.
            </Text>
          </Card>
        ) : (
          <Card style={styles.listCard}>
            {cancelledList.map((req, idx) => (
              <View
                key={req.id}
                style={[
                  styles.reportRow,
                  idx < cancelledList.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.divider,
                  },
                ]}>
                <View style={[styles.reportDot, { backgroundColor: '#EF4444' }]} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.reportTitle, { color: theme.colors.text }]}>
                    {report.categoryLabels.get(req.problem_type) ?? req.problem_type}
                  </Text>
                  <Text style={[styles.reportSub, { color: theme.colors.muted }]}>
                    {req.profiles?.full_name || 'Customer'} ·{' '}
                    {new Date(req.created_at).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </Text>
                </View>
                <StatusPill label="Cancelled" tone="muted" />
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  presetChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  presetText: {
    fontSize: 12,
    fontWeight: '700',
  },
  customDateCard: {
    padding: 12,
    marginBottom: 12,
  },
  dateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dateLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 5,
  },
  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    marginBottom: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  heroEyebrow: {
    color: '#7DD3FC',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 4,
  },
  heroValue: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  heroIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(56, 184, 232, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  heroStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  heroStatNum: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  heroStatLbl: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  heroDivider: {
    width: 1,
    height: 26,
    backgroundColor: 'rgba(148, 163, 184, 0.24)',
  },
  heroProgressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 8,
  },
  heroProgressFill: {
    height: '100%',
  },
  heroLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  heroLegendTxt: {
    color: '#86EFAC',
    fontSize: 11,
    fontWeight: '700',
  },
  kpiGridRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  chartCard: {
    padding: 15,
    marginBottom: 12,
  },
  funnelBar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 10,
    gap: 2,
  },
  funnelLegendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  emptyHint: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 10,
  },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
  },
  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontSize: 11,
    fontWeight: '800',
  },
  leaderName: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  leaderMeta: {
    fontSize: 11.5,
    marginTop: 1,
  },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  ratingTxt: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  listCard: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  reportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  reportDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  reportTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  reportSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  reportAmount: {
    fontSize: 13,
    fontWeight: '800',
  },
});
