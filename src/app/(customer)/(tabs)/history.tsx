import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import {
  Card,
  EmptyState,
  ErrorText,
  Field,
  LoadingState,
  PrimaryButton,
  Screen,
  StatusBadge,
  Subtitle,
  Title,
} from '../../../components/ui';
import { customAlert } from '../../../components/custom-alert';
import { theme } from '../../../constants/autocares-theme';
import { useProblemLabels } from '../../../hooks/use-problem-labels';
import { go } from '../../../lib/nav';
import { formatPKR, listUserPayments } from '../../../lib/payments';
import { createRating, getRatingForRequest } from '../../../lib/ratings';
import {
  clearAllCustomerHistory,
  clearCustomerCompletedHistory,
  listCustomerRequests,
  removeCustomerHistoryRequest,
} from '../../../lib/requests';
import type { PaymentRecord, ServiceRequest } from '../../../lib/types';
import { FIXED_DIAGNOSIS_FEE, vehicleLabel } from '../../../lib/types';
import { useAuth } from '../../../providers/auth-provider';

export default function HistoryScreen() {
  const { user } = useAuth();
  const { problemLabels, categoryError } = useProblemLabels();
  const [activeTab, setActiveTab] = useState<'requests' | 'payments'>('requests');
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ratingRequest, setRatingRequest] = useState<ServiceRequest | null>(null);
  const [stars, setStars] = useState('5');
  const [comment, setComment] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingCompleted, setClearingCompleted] = useState(false);
  const [clearingAllHistory, setClearingAllHistory] = useState(false);

  const isMutating = Boolean(deletingId) || clearingCompleted || clearingAllHistory;

  const completedCount = useMemo(
    () => requests.filter((r) => r.status === 'completed').length,
    [requests]
  );

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [{ requests: reqData, error: reqErr }, { payments: payData, error: payErr }] =
      await Promise.all([
        listCustomerRequests(user.id),
        listUserPayments(user.id, 'customer'),
      ]);
    setError(reqErr ?? payErr);
    setRequests(reqData.filter((r) => !r.customer_deleted_from_history));
    setPayments(payData);
    setLoading(false);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function submitRating() {
    if (!user || !ratingRequest?.mechanic_id) return;
    const value = Number(stars);
    if (value < 1 || value > 5) {
      customAlert.warning('Invalid rating', 'Stars must be between 1 and 5.');
      return;
    }
    const existing = await getRatingForRequest(ratingRequest.id);
    if (existing.rating) {
      customAlert.info('Already rated', 'You already rated this job.');
      return;
    }
    const { error: rateError } = await createRating({
      request_id: ratingRequest.id,
      customer_id: user.id,
      mechanic_id: ratingRequest.mechanic_id,
      stars: value,
      comment,
    });
    if (rateError) {
      customAlert.error('Rating failed', rateError);
      return;
    }
    customAlert.success('Thank you', 'Your review and rating were submitted.');
    setRatingRequest(null);
    setComment('');
    load();
  }

  function handleClearAllHistory() {
    if (!user || isMutating || requests.length === 0) return;
    customAlert.confirm(
      'Clear All History?',
      'Are you sure you want to permanently delete all your request history? This action cannot be undone.',
      async () => {
        if (!user || isMutating) return;
        setClearingAllHistory(true);
        const { error: clearErr } = await clearAllCustomerHistory(user.id);
        setClearingAllHistory(false);
        if (clearErr) {
          customAlert.error('Clear Failed', clearErr);
          return;
        }
        setRequests([]);
        setRatingRequest(null);
        customAlert.success(
          'History Cleared',
          'Your request history has been cleared. Financial receipts remain preserved.'
        );
      },
      undefined,
      'Clear All',
      'Cancel',
      true
    );
  }

  function handleClearCompletedRequests() {
    if (!user || isMutating || completedCount === 0) return;
    customAlert.confirm(
      'Clear All Completed Requests?',
      'Are you sure you want to remove all completed requests from your history? Payment receipts and mechanic records will remain preserved.',
      async () => {
        if (!user || isMutating) return;
        setClearingCompleted(true);
        const { error: clearErr } = await clearCustomerCompletedHistory(user.id);
        setClearingCompleted(false);
        if (clearErr) {
          customAlert.error('Clear Failed', clearErr);
          return;
        }
        setRequests((prev) => prev.filter((item) => item.status !== 'completed'));
        if (ratingRequest?.status === 'completed') {
          setRatingRequest(null);
        }
        customAlert.success(
          'Completed Requests Cleared',
          'All completed requests have been removed from your history.'
        );
      },
      undefined,
      'Clear All',
      'Cancel',
      true
    );
  }

  function handleRemoveRequest(item: ServiceRequest) {
    if (!user || isMutating) return;
    const message =
      item.status === 'completed'
        ? 'Are you sure you want to remove this completed request from your history? Payment receipts and mechanic records will remain preserved.'
        : 'Are you sure you want to remove this request from your history? Ongoing services and financial records will remain preserved.';
    customAlert.confirm(
      'Remove From History?',
      message,
      async () => {
        if (!user || isMutating) return;
        setDeletingId(item.id);
        const { error: removeErr } = await removeCustomerHistoryRequest(item.id, user.id);
        setDeletingId(null);
        if (removeErr) {
          customAlert.error('Remove Failed', removeErr);
          return;
        }
        setRequests((prev) => prev.filter((r) => r.id !== item.id));
        if (ratingRequest?.id === item.id) {
          setRatingRequest(null);
        }
        customAlert.success(
          'Removed From History',
          'The selected request was removed from your history.'
        );
      },
      undefined,
      'Remove',
      'Cancel',
      true
    );
  }

  if (loading) {
    return (
      <Screen>
        <LoadingState label="Loading service history…" />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.headerRow}>
        <View style={styles.headerTextWrap}>
          <Title>Service History & Receipts</Title>
          <Subtitle style={styles.subtitle}>
            Review past assistance requests, fees, and receipts.
          </Subtitle>
        </View>
        {activeTab === 'requests' && requests.length > 0 && (
          <Pressable
            onPress={handleClearAllHistory}
            disabled={isMutating}
            accessibilityRole="button"
            accessibilityLabel="Clear All History"
            style={({ pressed }) => [
              styles.clearHistoryBtn,
              isMutating && styles.btnDisabled,
              pressed && styles.btnPressed,
            ]}>
            {clearingAllHistory ? (
              <ActivityIndicator size="small" color={theme.colors.danger} />
            ) : (
              <Ionicons name="trash-outline" size={15} color={theme.colors.danger} />
            )}
            <Text style={styles.clearHistoryBtnText}>
              {clearingAllHistory ? 'Clearing…' : 'Clear All History'}
            </Text>
          </Pressable>
        )}
      </View>
      <ErrorText message={error} />
      <ErrorText message={categoryError} />

      {/* Segmented Tab Controls */}
      <View style={styles.tabBar}>
        <Pressable
          style={[styles.tabButton, activeTab === 'requests' && styles.tabButtonActive]}
          onPress={() => setActiveTab('requests')}>
          <Text style={[styles.tabText, activeTab === 'requests' && styles.tabTextActive]}>
            Requests ({requests.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tabButton, activeTab === 'payments' && styles.tabButtonActive]}
          onPress={() => setActiveTab('payments')}>
          <Text style={[styles.tabText, activeTab === 'payments' && styles.tabTextActive]}>
            Receipts ({payments.length})
          </Text>
        </Pressable>
      </View>

      {/* Rating Modal/Card */}
      {ratingRequest && (
        <Card style={styles.ratingCard}>
          <Text style={styles.ratingTitle}>Rate Mechanic</Text>
          <Text style={styles.ratingSub}>How was your experience?</Text>
          <Field
            value={stars}
            onChangeText={setStars}
            keyboardType="number-pad"
            placeholder="Stars (1 to 5)"
          />
          <Field
            value={comment}
            onChangeText={setComment}
            placeholder="Optional comments or feedback"
            multiline
            style={{ minHeight: 60 }}
          />
          <PrimaryButton label="Submit Rating" onPress={submitRating} />
          <PrimaryButton label="Cancel" onPress={() => setRatingRequest(null)} danger />
        </Card>
      )}

      {activeTab === 'requests' ? (
        requests.length === 0 ? (
          <EmptyState message="No past roadside assistance requests found." />
        ) : (
          <View style={styles.listSection}>
            {completedCount > 0 && (
              <View style={styles.historyActionBar}>
                <Text style={styles.historyActionCount}>
                  {completedCount} completed {completedCount === 1 ? 'request' : 'requests'}
                </Text>
                <Pressable
                  onPress={handleClearCompletedRequests}
                  disabled={isMutating}
                  accessibilityRole="button"
                  accessibilityLabel="Clear All Completed Requests"
                  style={({ pressed }) => [
                    styles.clearCompletedBtn,
                    isMutating && styles.btnDisabled,
                    pressed && styles.btnPressed,
                  ]}>
                  {clearingCompleted ? (
                    <ActivityIndicator size="small" color={theme.colors.danger} />
                  ) : (
                    <Ionicons name="trash-outline" size={14} color={theme.colors.danger} />
                  )}
                  <Text style={styles.clearCompletedText}>
                    {clearingCompleted ? 'Clearing…' : 'Clear All Completed'}
                  </Text>
                </Pressable>
              </View>
            )}
            <FlatList
              data={requests}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.list}
              renderItem={({ item }) => {
                const diagFee = item.diagnosis_fee ?? FIXED_DIAGNOSIS_FEE;
                const repCost =
                  item.repair_charges != null
                    ? Number(item.repair_charges)
                    : item.final_cost != null
                    ? Number(item.final_cost)
                    : null;
                const total = diagFee + (repCost ?? 0);
                const diagPaid = item.diagnosis_payment_status === 'paid';
                const repPaid = item.repair_payment_status === 'paid';
                const isCardBusy = isMutating && deletingId !== item.id;

                return (
                  <Card style={styles.itemCard}>
                    <View style={styles.cardHeader}>
                      <Pressable
                        onPress={() => go(`/(customer)/tracking/${item.id}`)}
                        style={styles.cardHeaderMain}>
                        <Text style={styles.cardTitle}>
                          {problemLabels[item.problem_type]}
                          {item.is_sos ? ' · SOS' : ''}
                        </Text>
                        <StatusBadge status={item.status} />
                      </Pressable>
                      <Pressable
                        onPress={() => handleRemoveRequest(item)}
                        disabled={isMutating}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Remove request from history"
                        style={({ pressed }) => [
                          styles.cardDeleteBtn,
                          (isCardBusy || deletingId === item.id) && styles.btnDisabled,
                          pressed && styles.btnPressed,
                        ]}>
                        {deletingId === item.id ? (
                          <ActivityIndicator size="small" color={theme.colors.danger} />
                        ) : (
                          <Ionicons name="trash-outline" size={16} color={theme.colors.danger} />
                        )}
                      </Pressable>
                    </View>

                    <Pressable onPress={() => go(`/(customer)/tracking/${item.id}`)}>
                      {item.vehicles && (
                        <Text style={styles.vehicleText}>🚗 {vehicleLabel(item.vehicles)}</Text>
                      )}

                      <View style={styles.feeBreakdown}>
                        <View style={styles.feeItem}>
                          <Text style={styles.feeLabel}>Diagnosis Fee:</Text>
                          <Text style={styles.feeValue}>
                            {formatPKR(diagFee)}{' '}
                            <Text
                              style={{
                                color: diagPaid ? theme.colors.success : theme.colors.yellowText,
                                fontWeight: '800',
                              }}>
                              ({diagPaid ? 'Paid' : 'Pending'})
                            </Text>
                          </Text>
                        </View>

                        {repCost != null && (
                          <View style={styles.feeItem}>
                            <Text style={styles.feeLabel}>Repair Charges:</Text>
                            <Text style={styles.feeValue}>
                              {formatPKR(repCost)}{' '}
                              <Text
                                style={{
                                  color: repPaid ? theme.colors.success : theme.colors.yellowText,
                                  fontWeight: '800',
                                }}>
                                ({repPaid ? 'Paid' : 'Pending'})
                              </Text>
                            </Text>
                          </View>
                        )}

                        <View style={styles.feeTotalRow}>
                          <Text style={styles.feeTotalLabel}>Total Amount:</Text>
                          <Text style={styles.feeTotalValue}>{formatPKR(total)}</Text>
                        </View>
                      </View>

                      <Text style={styles.dateText}>
                        {new Date(item.created_at).toLocaleDateString()} · Tap to track or view
                      </Text>
                    </Pressable>

                    {item.status === 'completed' && item.mechanic_id && (
                      <PrimaryButton
                        variant="yellow"
                        label="Rate Technician"
                        onPress={() => setRatingRequest(item)}
                      />
                    )}
                  </Card>
                );
              }}
            />
          </View>
        )
      ) : (
        payments.length === 0 ? (
          <EmptyState message="No payment transactions recorded yet." />
        ) : (
          <FlatList
            data={payments}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <Card style={styles.itemCard}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>
                    {item.payment_type === 'diagnosis_fee'
                      ? 'Diagnosis Fee'
                      : 'Repair Charges'}
                  </Text>
                  <View
                    style={[
                      styles.paymentBadge,
                      item.status === 'paid' ? styles.paidBadge : styles.pendingBadge,
                    ]}>
                    <Text
                      style={[
                        styles.paymentBadgeText,
                        item.status === 'paid' ? styles.paidBadgeText : styles.pendingBadgeText,
                      ]}>
                      {item.status.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <Text style={styles.paymentAmount}>{formatPKR(item.amount)}</Text>

                <View style={styles.paymentDetails}>
                  <Text style={styles.paymentInfo}>Method: Cash payment</Text>
                  {item.paid_at && (
                    <Text style={styles.paymentInfo}>
                      Date: {new Date(item.paid_at).toLocaleString()}
                    </Text>
                  )}
                  {item.mechanic?.full_name && (
                    <Text style={styles.paymentInfo}>Mechanic: {item.mechanic.full_name}</Text>
                  )}
                </View>
              </Card>
            )}
          />
        )
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 14,
  },
  headerTextWrap: {
    flex: 1,
  },
  subtitle: {
    marginBottom: 0,
  },
  clearHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.dangerLight,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: theme.radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 8,
    minHeight: 36,
    marginTop: 2,
  },
  clearHistoryBtnText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '800',
  },
  listSection: {
    flex: 1,
  },
  historyActionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  historyActionCount: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.muted,
  },
  clearCompletedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.dangerLight,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: theme.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 34,
  },
  clearCompletedText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  btnPressed: {
    opacity: 0.82,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 4,
    marginBottom: 14,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: theme.radius.sm,
  },
  tabButtonActive: {
    backgroundColor: theme.colors.primary, // Sky Blue
  },
  tabText: {
    color: theme.colors.muted,
    fontWeight: '700',
    fontSize: 13,
  },
  tabTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  list: {
    paddingBottom: 24,
  },
  itemCard: {
    marginBottom: 10,
    borderRadius: theme.radius.lg,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 8,
  },
  cardHeaderMain: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardDeleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: theme.colors.dangerLight,
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontWeight: '800',
    color: theme.colors.text,
    fontSize: 15,
    flex: 1,
  },
  vehicleText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  feeBreakdown: {
    backgroundColor: theme.colors.surfaceSubtle,
    borderRadius: theme.radius.sm,
    padding: 10,
    marginVertical: 6,
    gap: 3,
  },
  feeItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  feeLabel: {
    fontSize: 12,
    color: theme.colors.muted,
    fontWeight: '600',
  },
  feeValue: {
    fontSize: 12,
    color: theme.colors.text,
    fontWeight: '700',
  },
  feeTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 4,
  },
  feeTotalLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.text,
  },
  feeTotalValue: {
    fontSize: 14,
    fontWeight: '900',
    color: theme.colors.primaryDark,
  },
  dateText: {
    color: theme.colors.muted,
    fontSize: 11,
    marginTop: 4,
  },
  ratingCard: {
    marginBottom: 16,
    borderColor: theme.colors.yellow,
    borderWidth: 1.5,
    backgroundColor: theme.colors.yellowLight,
  },
  ratingTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.text,
  },
  ratingSub: {
    fontSize: 13,
    color: theme.colors.muted,
    marginBottom: 10,
  },
  paymentAmount: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.primaryDark,
    marginVertical: 4,
  },
  paymentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  paymentBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  paidBadge: {
    backgroundColor: theme.colors.successLight,
  },
  paidBadgeText: {
    color: theme.colors.success,
  },
  pendingBadge: {
    backgroundColor: theme.colors.yellowLight,
  },
  pendingBadgeText: {
    color: theme.colors.yellowText,
  },
  paymentDetails: {
    gap: 2,
    marginTop: 4,
  },
  paymentInfo: {
    fontSize: 12,
    color: theme.colors.muted,
  },
});
