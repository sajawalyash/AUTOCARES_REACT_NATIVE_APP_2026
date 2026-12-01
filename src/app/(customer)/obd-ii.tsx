import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { customAlert } from '../../components/custom-alert';
import { theme } from '../../constants/autocares-theme';
import { getVehicleGuidance, type AiGuidance, type ObdContext } from '../../lib/ai';
import {
  discoverObdAdapters,
  getBluetoothSupport,
  listObdAdapters,
  ObdConnection,
  type ObdAdapter,
  type ObdCode,
  type ObdReading,
} from '../../lib/obd';
import { computeVehicleHealthOverview, describeDtcCode } from '../../lib/obd-dtc';
import {
  listObdScanHistory,
  saveObdScanRecord,
  type ObdScanRecord,
} from '../../lib/obd-history';
import type { Vehicle } from '../../lib/types';
import { listVehicles } from '../../lib/vehicles';
import { useAuth } from '../../providers/auth-provider';

type ConnectionState = 'disconnected' | 'searching' | 'connecting' | 'connected';

type SensorCardConfig = {
  pid: string;
  label: string;
  unit: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bgColor: string;
  maxScale: number;
  decimals?: number;
};

const SENSOR_CARDS: SensorCardConfig[] = [
  {
    pid: '0C',
    label: 'Engine RPM',
    unit: 'rpm',
    icon: 'speedometer-outline',
    color: '#0284C7',
    bgColor: '#E0F2FE',
    maxScale: 8000,
    decimals: 0,
  },
  {
    pid: '0D',
    label: 'Vehicle Speed',
    unit: 'km/h',
    icon: 'car-sport-outline',
    color: '#2563EB',
    bgColor: '#EFF6FF',
    maxScale: 200,
    decimals: 0,
  },
  {
    pid: '05',
    label: 'Coolant Temp',
    unit: '°C',
    icon: 'thermometer-outline',
    color: '#D97706',
    bgColor: '#FEF3C7',
    maxScale: 130,
    decimals: 0,
  },
  {
    pid: '42',
    label: 'Battery Voltage',
    unit: 'V',
    icon: 'battery-charging-outline',
    color: '#16A34A',
    bgColor: '#DCFCE7',
    maxScale: 16,
    decimals: 2,
  },
  {
    pid: '04',
    label: 'Engine Load',
    unit: '%',
    icon: 'pulse-outline',
    color: '#7C3AED',
    bgColor: '#EDE9FE',
    maxScale: 100,
    decimals: 1,
  },
  {
    pid: '11',
    label: 'Throttle Position',
    unit: '%',
    icon: 'analytics-outline',
    color: '#0D9488',
    bgColor: '#CCFBF1',
    maxScale: 100,
    decimals: 1,
  },
  {
    pid: '2F',
    label: 'Fuel Level',
    unit: '%',
    icon: 'water-outline',
    color: '#EA580C',
    bgColor: '#FFEDD5',
    maxScale: 100,
    decimals: 1,
  },
];

export default function ObdDiagnosticsDashboard() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const connectionRef = useRef<ObdConnection | null>(null);
  const scanLockRef = useRef(false);

  // Vehicle garage state
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);

  // Bluetooth connection state
  const [connState, setConnState] = useState<ConnectionState>('disconnected');
  const [connectedAdapter, setConnectedAdapter] = useState<ObdAdapter | null>(null);
  const [lastAdapter, setLastAdapter] = useState<ObdAdapter | null>(null);
  const [adapters, setAdapters] = useState<ObdAdapter[]>([]);
  const [hasSearchedAdapters, setHasSearchedAdapters] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Diagnostic scan state
  const [readings, setReadings] = useState<ObdReading[]>([]);
  const [codes, setCodes] = useState<ObdCode[]>([]);
  const [codeStatus, setCodeStatus] = useState<Record<ObdCode['status'], boolean> | null>(null);
  const [supportedPids, setSupportedPids] = useState<string[] | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [lastScanAt, setLastScanAt] = useState<string | null>(null);

  // AI diagnosis state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiGuidance, setAiGuidance] = useState<AiGuidance | null>(null);

  // Scan history state
  const [history, setHistory] = useState<ObdScanRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyTableMissing, setHistoryTableMissing] = useState(false);
  const [savingHistory, setSavingHistory] = useState(false);
  const [historyMessage, setHistoryMessage] = useState<string | null>(null);

  const bluetoothSupport = useMemo(() => getBluetoothSupport(), []);

  const unsupportedReason = useMemo(() => {
    if (Platform.OS === 'web') {
      if (bluetoothSupport.supported) return null;
      return bluetoothSupport.secure
        ? 'This browser does not support Web Bluetooth. Use Chrome on desktop or Android with Bluetooth enabled.'
        : 'Web Bluetooth requires HTTPS (or localhost) and a BLE-capable browser.';
    }
    if (!bluetoothSupport.supported) {
      return Platform.OS === 'android'
        ? 'Bluetooth Classic hardware support requires an AutoCares Android development/production build (unavailable in Expo Go).'
        : 'Bluetooth Low Energy requires an AutoCares iOS development/production build (unavailable in Expo Go).';
    }
    return null;
  }, [bluetoothSupport]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? null,
    [vehicles, selectedVehicleId]
  );

  const vehicleDisplayName = selectedVehicle
    ? `${selectedVehicle.year ? `${selectedVehicle.year} ` : ''}${selectedVehicle.make} ${selectedVehicle.model}`.trim()
    : 'No vehicle selected';

  const healthOverview = useMemo(
    () =>
      computeVehicleHealthOverview({
        isConnected: connState === 'connected',
        hasScanned,
        readings,
        codes,
        codeStatus,
        lastScanAt,
      }),
    [connState, hasScanned, readings, codes, codeStatus, lastScanAt]
  );

  const loadVehiclesAndHistory = useCallback(async () => {
    if (!user) return;
    setHistoryLoading(true);
    try {
      const [{ vehicles: vList }, historyRes] = await Promise.all([
        listVehicles(user.id),
        listObdScanHistory(user.id, 10),
      ]);
      setVehicles(vList);
      setSelectedVehicleId((prev) => prev ?? vList[0]?.id ?? null);
      setHistory(historyRes.records);
      setHistoryTableMissing(historyRes.tableMissing);
    } finally {
      setHistoryLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void loadVehiclesAndHistory();
    }, [loadVehiclesAndHistory])
  );

  useEffect(() => {
    return () => {
      connectionRef.current?.disconnect();
      connectionRef.current = null;
    };
  }, []);

  const runDiagnosticScan = useCallback(async (connection = connectionRef.current) => {
    if (!connection || scanLockRef.current) return;
    scanLockRef.current = true;
    setIsScanning(true);
    setScanError(null);
    try {
      const result = await connection.readDashboard();
      setReadings(result.readings);
      setCodes(result.codes);
      setCodeStatus(result.codeStatus);
      setSupportedPids(result.supportedPids);
      setHasScanned(true);
      setLastScanAt(new Date().toISOString());
      setScanError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not read valid OBD-II data.';
      setScanError(msg);
    } finally {
      scanLockRef.current = false;
      setIsScanning(false);
    }
  }, []);

  // Poll live ECU parameters while connected
  useEffect(() => {
    if (connState !== 'connected') return;
    const timer = setInterval(() => {
      void runDiagnosticScan();
    }, 8000);
    return () => clearInterval(timer);
  }, [connState, runDiagnosticScan]);

  async function searchBluetoothDevices(nearbyScan = true) {
    if (Platform.OS === 'web') {
      await connectAdapter();
      return;
    }

    setConnState('searching');
    setConnectionError(null);
    try {
      const found = nearbyScan ? await discoverObdAdapters() : await listObdAdapters();
      setAdapters(found);
      setHasSearchedAdapters(true);
    } catch (err) {
      setConnectionError(
        err instanceof Error ? err.message : 'Could not search for Bluetooth OBD-II adapters.'
      );
    } finally {
      setConnState((prev) => (prev === 'searching' ? 'disconnected' : prev));
    }
  }

  async function connectAdapter(adapter?: ObdAdapter) {
    setConnState('connecting');
    setConnectionError(null);
    setScanError(null);
    setHistoryMessage(null);
    try {
      const connection = await ObdConnection.connect(() => {
        connectionRef.current = null;
        setConnState('disconnected');
        setConnectedAdapter(null);
        setConnectionError(
          'OBD-II adapter disconnected unexpectedly. Tap Reconnect to resume diagnostics.'
        );
      }, adapter?.id);

      const resolvedAdapter: ObdAdapter = adapter ?? {
        id: connection.deviceName,
        name: connection.deviceName,
        transport: Platform.OS === 'android' ? 'classic' : 'ble',
      };

      connectionRef.current = connection;
      setConnectedAdapter(resolvedAdapter);
      setLastAdapter(resolvedAdapter);
      setConnState('connected');
      await runDiagnosticScan(connection);
    } catch (err) {
      connectionRef.current = null;
      setConnectedAdapter(null);
      setConnState('disconnected');
      setConnectionError(
        err instanceof Error ? err.message : 'Could not connect to the OBD-II adapter.'
      );
    }
  }

  function disconnectAdapter() {
    connectionRef.current?.disconnect();
    connectionRef.current = null;
    setConnState('disconnected');
    setConnectedAdapter(null);
    setConnectionError(null);
    setScanError(null);
    setReadings([]);
    setCodes([]);
    setCodeStatus(null);
    setSupportedPids(null);
    setHasScanned(false);
    setLastScanAt(null);
    setAiGuidance(null);
    setAiError(null);
  }

  function buildObdContext(): ObdContext {
    return {
      source: 'connected_adapter',
      captured_at: lastScanAt ?? new Date().toISOString(),
      readings: readings.map(({ pid, name, value, unit }) => ({ pid, name, value, unit })),
      codes: codes.map(({ code, status }) => ({ code, status })),
    };
  }

  async function runAiDiagnosis() {
    if (!hasScanned && readings.length === 0) return;

    setAiLoading(true);
    setAiError(null);

    const obdContext = buildObdContext();
    const codeSummary =
      codes.length > 0
        ? `Diagnostic trouble codes reported: ${codes
            .map((c) => `${c.code} (${c.status})`)
            .join(', ')}.`
        : 'No diagnostic trouble codes were reported, review the live sensor readings.';

    const readingSummary = readings
      .map((r) => `${r.name}: ${r.value}${r.unit ? ` ${r.unit}` : ''}`)
      .join(', ');

    const promptText = [
      `Analyze my vehicle OBD-II diagnostic scan for ${vehicleDisplayName}.`,
      codeSummary,
      readingSummary ? `Live sensor readings: ${readingSummary}.` : '',
      'Explain any potential issue in simple language, list possible causes (without claiming a code alone confirms a definitive fault), suggest safe next steps, and indicate whether professional mechanic inspection is recommended.',
    ]
      .filter(Boolean)
      .join(' ');

    try {
      const result = await getVehicleGuidance({
        messages: [{ role: 'user', text: promptText }],
        vehicle: {
          vehicle_type: selectedVehicle?.vehicle_type ?? 'Car',
          make: selectedVehicle?.make ?? '',
          model: selectedVehicle?.model ?? '',
          year: selectedVehicle?.year ?? null,
          fuel_type: null,
        },
        problemType: codes.length > 0 ? 'engine_issue' : 'other',
        diagnostics: obdContext,
      });

      if (result.error || !result.guidance) {
        setAiError(result.error || 'Could not generate AI diagnostic guidance right now.');
      } else {
        setAiGuidance(result.guidance);
      }
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to reach AutoCares AI for analysis.'
      );
    } finally {
      setAiLoading(false);
    }
  }

  function openFullAiChat() {
    const report = buildObdContext();
    router.push({
      pathname: '/(customer)/(tabs)/ai-help',
      params: { diagnosticData: JSON.stringify(report) },
    });
  }

  function openFindMechanics() {
    router.push({
      pathname: '/(customer)/(tabs)/mechanics',
      params: {
        vehicleType: selectedVehicle?.vehicle_type ?? 'Car',
        problemType: codes.length > 0 ? 'engine_issue' : 'other',
      },
    });
  }

  async function saveScanToHistory() {
    if (!user || !hasScanned) return;
    setSavingHistory(true);
    setHistoryMessage(null);

    const summary = aiGuidance?.summary || healthOverview.statusSummary;
    const res = await saveObdScanRecord({
      userId: user.id,
      vehicleId: selectedVehicle?.id ?? null,
      adapterName: connectedAdapter?.name ?? lastAdapter?.name ?? null,
      scannedAt: lastScanAt ?? new Date().toISOString(),
      troubleCodes: codes,
      readings,
      diagnosticSummary: summary,
      overallStatus: healthOverview.statusLabel,
      milOn: healthOverview.milOn,
    });

    setSavingHistory(false);

    if (res.tableMissing) {
      setHistoryTableMissing(true);
      setHistoryMessage(res.error);
      return;
    }

    if (res.error) {
      customAlert.error('Save Failed', res.error);
      return;
    }

    if (res.record) {
      setHistory((prev) => [res.record!, ...prev].slice(0, 10));
      setHistoryMessage('Diagnostic scan saved to your history.');
    }
  }

  const connectionBadge = useMemo(() => {
    switch (connState) {
      case 'connected':
        return {
          label: 'Connected',
          bg: theme.colors.successLight,
          border: '#BBF7D0',
          color: theme.colors.success,
        };
      case 'connecting':
        return {
          label: 'Connecting…',
          bg: theme.colors.yellowLight,
          border: theme.colors.yellow,
          color: theme.colors.yellowText,
        };
      case 'searching':
        return {
          label: 'Searching…',
          bg: theme.colors.primaryLight,
          border: theme.colors.primarySubtle,
          color: theme.colors.primaryDark,
        };
      default:
        return {
          label: 'Disconnected',
          bg: theme.colors.surfaceSubtle,
          border: theme.colors.border,
          color: theme.colors.muted,
        };
    }
  }, [connState]);

  const healthColors = useMemo(() => {
    switch (healthOverview.statusLevel) {
      case 'normal':
        return {
          bg: theme.colors.successLight,
          border: '#BBF7D0',
          text: theme.colors.success,
          icon: 'checkmark-circle' as const,
        };
      case 'warning':
        return {
          bg: theme.colors.dangerLight,
          border: '#FECACA',
          text: theme.colors.danger,
          icon: 'warning' as const,
        };
      case 'attention':
      case 'partial':
        return {
          bg: theme.colors.yellowLight,
          border: theme.colors.yellow,
          text: theme.colors.yellowText,
          icon: 'alert-circle' as const,
        };
      default:
        return {
          bg: theme.colors.primaryLight,
          border: theme.colors.primarySubtle,
          text: theme.colors.primaryDark,
          icon: 'pulse' as const,
        };
    }
  }, [healthOverview.statusLevel]);

  return (
    <View style={styles.screen}>
      {/* Custom Automotive Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) + 6 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Vehicle Diagnostics
          </Text>
          <Text style={styles.headerVehicle} numberOfLines={1}>
            {vehicleDisplayName}
          </Text>
        </View>

        <View
          style={[
            styles.statusPill,
            { backgroundColor: connectionBadge.bg, borderColor: connectionBadge.border },
          ]}>
          <Ionicons name="bluetooth" size={12} color={connectionBadge.color} />
          <Text style={[styles.statusPillText, { color: connectionBadge.color }]}>
            {connectionBadge.label}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) + 20 },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Vehicle Selector Strip (if user has saved vehicles) */}
        {vehicles.length > 0 && (
          <View style={styles.vehicleSelectorWrap}>
            <Text style={styles.miniLabel}>Active Vehicle</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.vehicleChipsRow}>
              {vehicles.map((v) => {
                const isSelected = v.id === selectedVehicleId;
                const label = `${v.year ? `${v.year} ` : ''}${v.make} ${v.model}`.trim();
                return (
                  <Pressable
                    key={v.id}
                    onPress={() => setSelectedVehicleId(v.id)}
                    style={[styles.vehicleChip, isSelected && styles.vehicleChipSelected]}>
                    <Ionicons
                      name="car-sport-outline"
                      size={14}
                      color={isSelected ? theme.colors.primaryDark : theme.colors.muted}
                    />
                    <Text
                      style={[
                        styles.vehicleChipText,
                        isSelected && styles.vehicleChipTextSelected,
                      ]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* 1. Connection Management Card */}
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <View style={styles.cardIconBox}>
              <Ionicons name="bluetooth" size={19} color={theme.colors.primaryDark} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>OBD-II Adapter Connection</Text>
              <Text style={styles.cardSub}>
                {Platform.OS === 'android'
                  ? 'Bluetooth Classic SPP (ELM327 compatible)'
                  : Platform.OS === 'ios'
                  ? 'Bluetooth Low Energy (FFE0/FFE1 or Nordic UART)'
                  : 'Web Bluetooth BLE Serial'}
              </Text>
            </View>
          </View>

          {unsupportedReason && (
            <View style={styles.warningBox}>
              <Ionicons name="information-circle" size={18} color={theme.colors.orangeText} />
              <Text style={styles.warningBoxText}>{unsupportedReason}</Text>
            </View>
          )}

          {connectionError && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color={theme.colors.danger} />
              <Text style={styles.errorBoxText}>{connectionError}</Text>
            </View>
          )}

          {connState === 'connected' && connectedAdapter ? (
            <View style={styles.connectedPanel}>
              <View style={styles.connectedInfo}>
                <View style={styles.connectedDot} />
                <View style={styles.flex}>
                  <Text style={styles.connectedName}>{connectedAdapter.name}</Text>
                  <Text style={styles.connectedMeta}>
                    Live telemetry active · {connectedAdapter.transport.toUpperCase()}
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={disconnectAdapter}
                style={({ pressed }) => [styles.disconnectBtn, pressed && styles.pressed]}>
                <Ionicons name="close-circle-outline" size={16} color={theme.colors.danger} />
                <Text style={styles.disconnectBtnText}>Disconnect</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.connectionActions}>
              <Pressable
                onPress={() => void searchBluetoothDevices(true)}
                disabled={connState === 'searching' || connState === 'connecting' || !!unsupportedReason}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  (connState === 'searching' || connState === 'connecting' || !!unsupportedReason) &&
                    styles.disabledBtn,
                  pressed && styles.pressed,
                ]}>
                {connState === 'searching' || connState === 'connecting' ? (
                  <View style={styles.btnInline}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>
                      {connState === 'searching' ? 'Searching Devices…' : 'Connecting…'}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.btnInline}>
                    <Ionicons name="search" size={17} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>
                      {Platform.OS === 'web'
                        ? 'Connect OBD-II Adapter'
                        : 'Scan for OBD-II Adapters'}
                    </Text>
                  </View>
                )}
              </Pressable>

              {Platform.OS === 'android' && (
                <Pressable
                  onPress={() => void searchBluetoothDevices(false)}
                  disabled={connState === 'searching' || connState === 'connecting' || !!unsupportedReason}
                  style={({ pressed }) => [
                    styles.outlineBtn,
                    (connState === 'searching' || connState === 'connecting' || !!unsupportedReason) &&
                      styles.disabledBtn,
                    pressed && styles.pressed,
                  ]}>
                  <Ionicons name="bluetooth-outline" size={16} color={theme.colors.primaryDark} />
                  <Text style={styles.outlineBtnText}>Search Paired Bluetooth Devices</Text>
                </Pressable>
              )}

              {lastAdapter && connState === 'disconnected' && !unsupportedReason && (
                <Pressable
                  onPress={() => void connectAdapter(lastAdapter)}
                  style={({ pressed }) => [styles.reconnectBtn, pressed && styles.pressed]}>
                  <Ionicons name="refresh" size={16} color={theme.colors.primaryDark} />
                  <Text style={styles.reconnectBtnText}>Reconnect to {lastAdapter.name}</Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Discovered Adapters List */}
          {connState !== 'connected' && adapters.length > 0 && (
            <View style={styles.adapterList}>
              <Text style={styles.miniLabel}>Available Bluetooth Devices</Text>
              {adapters.map((adapter) => (
                <Pressable
                  key={adapter.id}
                  onPress={() => void connectAdapter(adapter)}
                  disabled={connState === 'connecting'}
                  style={({ pressed }) => [styles.adapterRow, pressed && styles.pressed]}>
                  <View style={styles.adapterIcon}>
                    <Ionicons name="hardware-chip-outline" size={17} color={theme.colors.primaryDark} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.adapterName}>{adapter.name}</Text>
                    <Text style={styles.adapterMeta}>
                      {adapter.transport.toUpperCase()}
                      {adapter.paired === true
                        ? ' · Paired'
                        : adapter.paired === false
                        ? ' · Nearby'
                        : ''}
                    </Text>
                  </View>
                  <View style={styles.connectChip}>
                    <Text style={styles.connectChipText}>Connect</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}

          {connState === 'disconnected' && hasSearchedAdapters && adapters.length === 0 && (
            <Text style={styles.helperNote}>
              {Platform.OS === 'android'
                ? 'No Bluetooth devices found. Ensure your ELM327 adapter is plugged into the vehicle OBD-II port with ignition ON, then try scanning again or pair in Android Settings.'
                : 'No BLE OBD-II adapters found. Turn on ignition, keep the adapter nearby, and scan again.'}
            </Text>
          )}
        </View>

        {/* 2. Vehicle Health Overview Card */}
        <View style={styles.card}>
          <View style={styles.overviewHeader}>
            <Text style={styles.sectionTitle}>Vehicle Health Overview</Text>
            <View
              style={[
                styles.healthBadge,
                { backgroundColor: healthColors.bg, borderColor: healthColors.border },
              ]}>
              <Ionicons name={healthColors.icon} size={13} color={healthColors.text} />
              <Text style={[styles.healthBadgeText, { color: healthColors.text }]}>
                {healthOverview.statusLabel}
              </Text>
            </View>
          </View>

          <Text style={styles.overviewSummary}>{healthOverview.statusSummary}</Text>

          <View style={styles.overviewStatsGrid}>
            <View style={styles.overviewStatBox}>
              <Text style={styles.overviewStatLabel}>Fault Codes</Text>
              <Text style={styles.overviewStatValue}>
                {healthOverview.faultCount === null ? '--' : healthOverview.faultCount}
              </Text>
            </View>
            <View style={styles.overviewStatBox}>
              <Text style={styles.overviewStatLabel}>Engine Warning</Text>
              <Text style={styles.overviewStatValue}>
                {healthOverview.milOn === null
                  ? '--'
                  : healthOverview.milOn
                  ? 'MIL ON'
                  : 'MIL OFF'}
              </Text>
            </View>
            <View style={styles.overviewStatBox}>
              <Text style={styles.overviewStatLabel}>Sensors Active</Text>
              <Text style={styles.overviewStatValue}>
                {hasScanned
                  ? `${healthOverview.activeSensorCount}/${healthOverview.totalKeySensors}`
                  : '--'}
              </Text>
            </View>
            <View style={styles.overviewStatBox}>
              <Text style={styles.overviewStatLabel}>Last Scan</Text>
              <Text style={styles.overviewStatValue} numberOfLines={1}>
                {healthOverview.lastScanAt
                  ? new Date(healthOverview.lastScanAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '--'}
              </Text>
            </View>
          </View>
        </View>

        {/* 3. Live Telemetry Sensor Cards */}
        <View style={styles.sectionHeaderRow}>
          <View>
            <Text style={styles.sectionTitle}>Live Engine Telemetry</Text>
            <Text style={styles.sectionSub}>
              {connState === 'connected'
                ? 'Live readings directly from vehicle ECU'
                : 'Connect adapter to stream real-time parameters'}
            </Text>
          </View>
          {connState === 'connected' && (
            <View style={styles.liveChip}>
              <View style={styles.liveDot} />
              <Text style={styles.liveChipText}>LIVE</Text>
            </View>
          )}
        </View>

        <View style={styles.sensorGrid}>
          {SENSOR_CARDS.map((sensor) => {
            const reading = readings.find((r) => r.pid === sensor.pid);
            const isConnected = connState === 'connected';
            const isUnsupported =
              isConnected &&
              hasScanned &&
              supportedPids !== null &&
              !supportedPids.includes(sensor.pid) &&
              !reading;

            const displayValue =
              reading !== undefined
                ? sensor.decimals !== undefined
                  ? reading.value.toFixed(sensor.decimals)
                  : String(reading.value)
                : '--';

            const ratio =
              reading !== undefined
                ? Math.max(0, Math.min(1, reading.value / sensor.maxScale))
                : 0;

            return (
              <View key={sensor.pid} style={styles.sensorCard}>
                <View style={styles.sensorTopRow}>
                  <View style={[styles.sensorIconBox, { backgroundColor: sensor.bgColor }]}>
                    <Ionicons name={sensor.icon} size={17} color={sensor.color} />
                  </View>
                  <Text style={styles.sensorPid}>PID {sensor.pid}</Text>
                </View>

                <Text style={styles.sensorLabel}>{sensor.label}</Text>

                {isUnsupported ? (
                  <Text style={styles.sensorUnsupported}>Unsupported by ECU</Text>
                ) : (
                  <View style={styles.sensorValueRow}>
                    <Text style={styles.sensorValue}>{displayValue}</Text>
                    {reading !== undefined && (
                      <Text style={styles.sensorUnit}>{sensor.unit}</Text>
                    )}
                  </View>
                )}

                <View style={styles.gaugeTrack}>
                  <View
                    style={[
                      styles.gaugeFill,
                      {
                        width: `${Math.round(ratio * 100)}%`,
                        backgroundColor: sensor.color,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>

        {/* 4. Diagnostic Scanner Section */}
        <View style={styles.card}>
          <View style={styles.scannerHeader}>
            <View style={styles.flex}>
              <Text style={styles.sectionTitle}>Diagnostic Fault Scanner</Text>
              <Text style={styles.cardSub}>
                Reads Stored (03), Pending (07), and Permanent (0A) ECU codes
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => void runDiagnosticScan()}
            disabled={connState !== 'connected' || isScanning}
            style={({ pressed }) => [
              styles.primaryBtn,
              (connState !== 'connected' || isScanning) && styles.disabledBtn,
              pressed && styles.pressed,
            ]}>
            {isScanning ? (
              <View style={styles.btnInline}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Scanning Vehicle ECU…</Text>
              </View>
            ) : (
              <View style={styles.btnInline}>
                <Ionicons name="scan-outline" size={17} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Scan Vehicle</Text>
              </View>
            )}
          </Pressable>

          {scanError && (
            <View style={[styles.errorBox, { marginTop: 12 }]}>
              <Ionicons name="alert-circle" size={18} color={theme.colors.danger} />
              <Text style={styles.errorBoxText}>{scanError}</Text>
            </View>
          )}

          {connState !== 'connected' && !hasScanned ? (
            <Text style={styles.helperNote}>
              Connect your OBD-II adapter above to scan for diagnostic trouble codes.
            </Text>
          ) : hasScanned && codes.length > 0 ? (
            <View style={styles.dtcList}>
              {codes.map((item) => {
                const desc = describeDtcCode(item.code);
                const statusStyle =
                  item.status === 'stored'
                    ? { bg: theme.colors.dangerLight, border: '#FECACA', text: theme.colors.danger }
                    : item.status === 'pending'
                    ? {
                        bg: theme.colors.yellowLight,
                        border: theme.colors.yellow,
                        text: theme.colors.yellowText,
                      }
                    : {
                        bg: theme.colors.orangeLight,
                        border: theme.colors.orangeSubtle,
                        text: theme.colors.orangeText,
                      };

                return (
                  <View key={`${item.status}-${item.code}`} style={styles.dtcCard}>
                    <View style={styles.dtcTopRow}>
                      <Text style={styles.dtcCode}>{item.code}</Text>
                      <View
                        style={[
                          styles.dtcStatusBadge,
                          { backgroundColor: statusStyle.bg, borderColor: statusStyle.border },
                        ]}>
                        <Text style={[styles.dtcStatusText, { color: statusStyle.text }]}>
                          {item.status.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.dtcTitle}>{desc.title}</Text>
                    <Text style={styles.dtcMeta}>
                      System: {desc.system} · Code alone is not a confirmed diagnosis
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : hasScanned && codeStatus && Object.values(codeStatus).every(Boolean) ? (
            <View style={styles.noFaultBox}>
              <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
              <Text style={styles.noFaultText}>
                No stored, pending, or permanent fault codes were reported by the ECU.
              </Text>
            </View>
          ) : hasScanned ? (
            <View style={styles.warningBox}>
              <Ionicons name="information-circle" size={18} color={theme.colors.orangeText} />
              <Text style={styles.warningBoxText}>
                Some diagnostic code modes were not supported or did not respond on this ECU.
              </Text>
            </View>
          ) : null}

          <Text style={styles.readOnlyNote}>
            Read-only diagnostics: AutoCares never clears fault codes or issues vehicle control
            commands.
          </Text>
        </View>

        {/* 5. AI Diagnosis Section */}
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <View style={[styles.cardIconBox, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="sparkles" size={18} color="#D97706" />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>AutoCares AI Diagnosis</Text>
              <Text style={styles.cardSub}>
                Plain-language fault interpretation using your real OBD data
              </Text>
            </View>
          </View>

          <View style={styles.aiButtonsRow}>
            <Pressable
              onPress={() => void runAiDiagnosis()}
              disabled={!hasScanned || aiLoading}
              style={({ pressed }) => [
                styles.primaryBtn,
                styles.flex,
                (!hasScanned || aiLoading) && styles.disabledBtn,
                pressed && styles.pressed,
              ]}>
              {aiLoading ? (
                <View style={styles.btnInline}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Analyzing Scan…</Text>
                </View>
              ) : (
                <View style={styles.btnInline}>
                  <Ionicons name="sparkles-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Analyze with AI</Text>
                </View>
              )}
            </Pressable>

            <Pressable
              onPress={openFullAiChat}
              disabled={!hasScanned}
              style={({ pressed }) => [
                styles.chatSecondaryBtn,
                !hasScanned && styles.disabledBtn,
                pressed && styles.pressed,
              ]}>
              <Ionicons name="chatbubble-ellipses-outline" size={16} color={theme.colors.primaryDark} />
              <Text style={styles.chatSecondaryText}>AI Chat</Text>
            </Pressable>
          </View>

          {!hasScanned && (
            <Text style={styles.helperNote}>
              Complete a vehicle scan first to share live readings and trouble codes with AutoCares
              AI.
            </Text>
          )}

          {aiError && (
            <View style={[styles.errorBox, { marginTop: 12 }]}>
              <Ionicons name="alert-circle" size={18} color={theme.colors.danger} />
              <Text style={styles.errorBoxText}>{aiError}</Text>
            </View>
          )}

          {aiGuidance && (
            <View style={styles.aiResultWrap}>
              <View style={styles.aiResultHeader}>
                <Text style={styles.aiResultHeading}>Diagnostic Explanation</Text>
                <View
                  style={[
                    styles.urgencyPill,
                    aiGuidance.urgency === 'high'
                      ? styles.urgencyHigh
                      : aiGuidance.urgency === 'medium'
                      ? styles.urgencyMedium
                      : styles.urgencyLow,
                  ]}>
                  <Text style={styles.urgencyText}>{aiGuidance.urgency.toUpperCase()} PRIORITY</Text>
                </View>
              </View>

              <Text style={styles.aiSummaryText}>{aiGuidance.summary}</Text>

              {aiGuidance.possible_causes.length > 0 && (
                <View style={styles.aiListBlock}>
                  <Text style={styles.aiBlockTitle}>Possible Causes (Not Confirmed)</Text>
                  {aiGuidance.possible_causes.map((cause, idx) => (
                    <View key={`${idx}-${cause}`} style={styles.bulletRow}>
                      <View style={styles.bulletDot} />
                      <Text style={styles.bulletText}>{cause}</Text>
                    </View>
                  ))}
                </View>
              )}

              {aiGuidance.next_steps.length > 0 && (
                <View style={styles.aiListBlock}>
                  <Text style={styles.aiBlockTitle}>Safe Next Steps</Text>
                  {aiGuidance.next_steps.map((step, idx) => (
                    <View key={`${idx}-${step}`} style={styles.bulletRow}>
                      <Text style={styles.stepNum}>{idx + 1}.</Text>
                      <Text style={styles.bulletText}>{step}</Text>
                    </View>
                  ))}
                </View>
              )}

              {aiGuidance.safety_note ? (
                <View style={styles.warningBox}>
                  <Ionicons name="shield-checkmark" size={18} color={theme.colors.orangeText} />
                  <Text style={styles.warningBoxText}>{aiGuidance.safety_note}</Text>
                </View>
              ) : null}

              <Text style={styles.disclaimerText}>
                Note: A trouble code alone does not confirm a definitive diagnosis.{' '}
                {aiGuidance.recommend_mechanic
                  ? 'Professional mechanic inspection is recommended.'
                  : 'Have a technician inspect the vehicle if symptoms persist.'}
              </Text>

              <Pressable
                onPress={openFindMechanics}
                style={({ pressed }) => [styles.mechanicCtaBtn, pressed && styles.pressed]}>
                <Ionicons name="navigate" size={17} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Find Nearby Mechanics</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* 6. Scan History Section */}
        <View style={styles.card}>
          <View style={styles.historyHeaderRow}>
            <View style={styles.flex}>
              <Text style={styles.sectionTitle}>Diagnostic Scan History</Text>
              <Text style={styles.cardSub}>Saved OBD-II snapshots for your account</Text>
            </View>

            {hasScanned && user && (
              <Pressable
                onPress={() => void saveScanToHistory()}
                disabled={savingHistory}
                style={({ pressed }) => [
                  styles.saveScanBtn,
                  savingHistory && styles.disabledBtn,
                  pressed && styles.pressed,
                ]}>
                {savingHistory ? (
                  <ActivityIndicator size="small" color={theme.colors.primaryDark} />
                ) : (
                  <>
                    <Ionicons name="bookmark-outline" size={15} color={theme.colors.primaryDark} />
                    <Text style={styles.saveScanBtnText}>Save Scan</Text>
                  </>
                )}
              </Pressable>
            )}
          </View>

          {historyMessage && (
            <View style={[styles.infoBanner, { marginTop: 10 }]}>
              <Ionicons name="information-circle" size={16} color={theme.colors.primaryDark} />
              <Text style={styles.infoBannerText}>{historyMessage}</Text>
            </View>
          )}

          {historyTableMissing ? (
            <Text style={styles.helperNote}>
              Cloud scan history will appear here once the `obd_scan_history` Supabase migration is
              applied.
            </Text>
          ) : historyLoading ? (
            <ActivityIndicator style={{ marginTop: 14 }} color={theme.colors.primary} />
          ) : history.length === 0 ? (
            <Text style={styles.helperNote}>
              No saved scans yet. Scan your vehicle and tap Save Scan to record history.
            </Text>
          ) : (
            <View style={styles.historyList}>
              {history.map((rec) => {
                const matchedVehicle = vehicles.find((v) => v.id === rec.vehicle_id);
                const vehicleTitle = matchedVehicle
                  ? `${matchedVehicle.make} ${matchedVehicle.model}`.trim()
                  : rec.adapter_name || 'OBD-II Scan';

                return (
                  <View key={rec.id} style={styles.historyItem}>
                    <View style={styles.historyTopRow}>
                      <Text style={styles.historyTitle}>{vehicleTitle}</Text>
                      <Text style={styles.historyDate}>
                        {new Date(rec.scanned_at).toLocaleDateString()} ·{' '}
                        {new Date(rec.scanned_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </Text>
                    </View>
                    <Text style={styles.historySummary} numberOfLines={2}>
                      {rec.diagnostic_summary}
                    </Text>
                    <Text style={styles.historyMeta}>
                      {rec.trouble_codes.length > 0
                        ? `Codes: ${rec.trouble_codes.map((c) => c.code).join(', ')}`
                        : '0 fault codes'}{' '}
                      · {rec.readings.length} readings
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
  },
  headerTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  headerVehicle: {
    color: theme.colors.muted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  scrollContent: {
    padding: 16,
    maxWidth: theme.layout.maxContentWidth,
    width: '100%',
    alignSelf: 'center',
  },
  vehicleSelectorWrap: {
    marginBottom: 12,
  },
  miniLabel: {
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  vehicleChipsRow: {
    gap: 8,
  },
  vehicleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  vehicleChipSelected: {
    backgroundColor: theme.colors.primaryLight,
    borderColor: theme.colors.primary,
  },
  vehicleChipText: {
    color: theme.colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  vehicleChipTextSelected: {
    color: theme.colors.primaryDark,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    marginBottom: 16,
    ...theme.shadows.card,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  cardIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  cardSub: {
    color: theme.colors.muted,
    fontSize: 12.5,
    marginTop: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  sectionSub: {
    color: theme.colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.successLight,
    borderColor: '#BBF7D0',
    borderWidth: 1,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: theme.colors.success,
  },
  liveChipText: {
    color: theme.colors.success,
    fontSize: 10.5,
    fontWeight: '800',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: theme.colors.orangeLight,
    borderColor: theme.colors.orangeSubtle,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 11,
    marginBottom: 10,
  },
  warningBoxText: {
    flex: 1,
    color: theme.colors.orangeText,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: theme.colors.dangerLight,
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 11,
    marginBottom: 10,
  },
  errorBoxText: {
    flex: 1,
    color: theme.colors.danger,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  connectedPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.primaryLight,
    borderColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 12,
    gap: 10,
  },
  connectedInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  connectedDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.success,
  },
  connectedName: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  connectedMeta: {
    color: theme.colors.primaryDark,
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 1,
  },
  disconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  disconnectBtnText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '800',
  },
  connectionActions: {
    gap: 8,
  },
  primaryBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    minHeight: 46,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.primaryButton,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.primary,
    borderWidth: 1.5,
    borderRadius: theme.radius.md,
    minHeight: 44,
    paddingHorizontal: 14,
  },
  outlineBtnText: {
    color: theme.colors.primaryDark,
    fontSize: 13.5,
    fontWeight: '700',
  },
  reconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.primaryLight,
    borderColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    paddingVertical: 10,
  },
  reconnectBtnText: {
    color: theme.colors.primaryDark,
    fontSize: 13,
    fontWeight: '700',
  },
  btnInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  disabledBtn: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.86,
  },
  adapterList: {
    marginTop: 14,
    gap: 8,
  },
  adapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: 11,
  },
  adapterIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adapterName: {
    color: theme.colors.text,
    fontSize: 13.5,
    fontWeight: '700',
  },
  adapterMeta: {
    color: theme.colors.muted,
    fontSize: 11.5,
    marginTop: 1,
  },
  connectChip: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  connectChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  helperNote: {
    color: theme.colors.muted,
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 10,
  },
  overviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  healthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  healthBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  overviewSummary: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
  overviewStatsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  overviewStatBox: {
    width: '48.5%',
    backgroundColor: theme.colors.surfaceSubtle,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 10,
  },
  overviewStatLabel: {
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: '700',
  },
  overviewStatValue: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 3,
  },
  sensorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    marginBottom: 16,
  },
  sensorCard: {
    width: '48.5%',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 13,
    ...theme.shadows.card,
  },
  sensorTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sensorIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sensorPid: {
    color: theme.colors.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  sensorLabel: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  sensorValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginBottom: 8,
  },
  sensorValue: {
    color: theme.colors.text,
    fontSize: 21,
    fontWeight: '800',
  },
  sensorUnit: {
    color: theme.colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  sensorUnsupported: {
    color: theme.colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 12,
  },
  gaugeTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.surfaceSubtle,
    overflow: 'hidden',
  },
  gaugeFill: {
    height: '100%',
    borderRadius: 3,
  },
  scannerHeader: {
    marginBottom: 12,
  },
  dtcList: {
    marginTop: 12,
    gap: 8,
  },
  dtcCard: {
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: 12,
  },
  dtcTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  dtcCode: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  dtcStatusBadge: {
    borderWidth: 1,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  dtcStatusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  dtcTitle: {
    color: theme.colors.text,
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  dtcMeta: {
    color: theme.colors.muted,
    fontSize: 11.5,
    marginTop: 3,
  },
  noFaultBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.successLight,
    borderColor: '#BBF7D0',
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 12,
    marginTop: 12,
  },
  noFaultText: {
    flex: 1,
    color: theme.colors.success,
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  readOnlyNote: {
    color: theme.colors.muted,
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 12,
  },
  aiButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chatSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: theme.colors.primaryLight,
    borderColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    minHeight: 46,
  },
  chatSecondaryText: {
    color: theme.colors.primaryDark,
    fontSize: 13,
    fontWeight: '800',
  },
  aiResultWrap: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  aiResultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  aiResultHeading: {
    color: theme.colors.text,
    fontSize: 14.5,
    fontWeight: '800',
  },
  urgencyPill: {
    borderRadius: theme.radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  urgencyHigh: { backgroundColor: '#FEE2E2' },
  urgencyMedium: { backgroundColor: '#FEF3C7' },
  urgencyLow: { backgroundColor: '#DCFCE7' },
  urgencyText: {
    color: theme.colors.text,
    fontSize: 10,
    fontWeight: '800',
  },
  aiSummaryText: {
    color: theme.colors.text,
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 10,
  },
  aiListBlock: {
    marginBottom: 10,
  },
  aiBlockTitle: {
    color: theme.colors.text,
    fontSize: 12.5,
    fontWeight: '800',
    marginBottom: 5,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    marginBottom: 4,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.primary,
    marginTop: 6,
  },
  stepNum: {
    color: theme.colors.primaryDark,
    fontSize: 12.5,
    fontWeight: '800',
  },
  bulletText: {
    flex: 1,
    color: theme.colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  disclaimerText: {
    color: theme.colors.muted,
    fontSize: 11.5,
    lineHeight: 17,
    marginBottom: 12,
  },
  mechanicCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.md,
    minHeight: 46,
    paddingVertical: 12,
    ...theme.shadows.orangeButton,
  },
  historyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  saveScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.primaryLight,
    borderColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  saveScanBtnText: {
    color: theme.colors.primaryDark,
    fontSize: 12,
    fontWeight: '800',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.primaryLight,
    borderColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 10,
  },
  infoBannerText: {
    flex: 1,
    color: theme.colors.primaryDark,
    fontSize: 12,
    fontWeight: '600',
  },
  historyList: {
    marginTop: 12,
    gap: 8,
  },
  historyItem: {
    backgroundColor: theme.colors.surfaceSubtle,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 11,
  },
  historyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 3,
  },
  historyTitle: {
    color: theme.colors.text,
    fontSize: 13.5,
    fontWeight: '800',
  },
  historyDate: {
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: '600',
  },
  historySummary: {
    color: theme.colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 17,
  },
  historyMeta: {
    color: theme.colors.primaryDark,
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 4,
  },
});
