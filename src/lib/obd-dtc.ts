import type { ObdCode, ObdReading } from './obd-protocol';

export type DtcDescription = {
  code: string;
  title: string;
  system: string;
  isExactMatch: boolean;
};

export type HealthStatusLevel = 'not_scanned' | 'normal' | 'warning' | 'attention' | 'partial';

export type VehicleHealthOverview = {
  statusLevel: HealthStatusLevel;
  statusLabel: string;
  statusSummary: string;
  faultCount: number | null;
  storedCount: number;
  pendingCount: number;
  permanentCount: number;
  milOn: boolean | null;
  activeSensorCount: number;
  totalKeySensors: number;
  lastScanAt: string | null;
};

const EXACT_DTC_DESCRIPTIONS: Record<string, { title: string; system: string }> = {
  P0100: { title: 'Mass or Volume Air Flow (MAF) Circuit Malfunction', system: 'Fuel & Air Metering' },
  P0101: { title: 'Mass or Volume Air Flow (MAF) Circuit Range/Performance', system: 'Fuel & Air Metering' },
  P0102: { title: 'Mass or Volume Air Flow (MAF) Circuit Low Input', system: 'Fuel & Air Metering' },
  P0106: { title: 'Manifold Absolute Pressure (MAP) Circuit Range/Performance', system: 'Fuel & Air Metering' },
  P0113: { title: 'Intake Air Temperature Sensor 1 Circuit High', system: 'Fuel & Air Metering' },
  P0115: { title: 'Engine Coolant Temperature Sensor 1 Circuit', system: 'Cooling & Temperature' },
  P0117: { title: 'Engine Coolant Temperature Sensor 1 Circuit Low', system: 'Cooling & Temperature' },
  P0118: { title: 'Engine Coolant Temperature Sensor 1 Circuit High', system: 'Cooling & Temperature' },
  P0120: { title: 'Throttle/Pedal Position Sensor/Switch A Circuit', system: 'Throttle & Intake' },
  P0121: { title: 'Throttle/Pedal Position Sensor/Switch A Range/Performance', system: 'Throttle & Intake' },
  P0128: { title: 'Coolant Thermostat (Coolant Temp Below Regulating Temp)', system: 'Cooling & Temperature' },
  P0130: { title: 'O2 Sensor Circuit (Bank 1, Sensor 1)', system: 'Oxygen & Exhaust Sensors' },
  P0131: { title: 'O2 Sensor Circuit Low Voltage (Bank 1, Sensor 1)', system: 'Oxygen & Exhaust Sensors' },
  P0133: { title: 'O2 Sensor Circuit Slow Response (Bank 1, Sensor 1)', system: 'Oxygen & Exhaust Sensors' },
  P0135: { title: 'O2 Sensor Heater Circuit (Bank 1, Sensor 1)', system: 'Oxygen & Exhaust Sensors' },
  P0141: { title: 'O2 Sensor Heater Circuit (Bank 1, Sensor 2)', system: 'Oxygen & Exhaust Sensors' },
  P0171: { title: 'System Too Lean (Bank 1)', system: 'Fuel & Air Metering' },
  P0172: { title: 'System Too Rich (Bank 1)', system: 'Fuel & Air Metering' },
  P0174: { title: 'System Too Lean (Bank 2)', system: 'Fuel & Air Metering' },
  P0175: { title: 'System Too Rich (Bank 2)', system: 'Fuel & Air Metering' },
  P0190: { title: 'Fuel Rail Pressure Sensor A Circuit', system: 'Fuel System' },
  P0200: { title: 'Injector Circuit/Open', system: 'Fuel System' },
  P0217: { title: 'Engine Coolant Over Temperature Condition', system: 'Cooling & Temperature' },
  P0300: { title: 'Random/Multiple Cylinder Misfire Detected', system: 'Ignition & Misfire' },
  P0301: { title: 'Cylinder 1 Misfire Detected', system: 'Ignition & Misfire' },
  P0302: { title: 'Cylinder 2 Misfire Detected', system: 'Ignition & Misfire' },
  P0303: { title: 'Cylinder 3 Misfire Detected', system: 'Ignition & Misfire' },
  P0304: { title: 'Cylinder 4 Misfire Detected', system: 'Ignition & Misfire' },
  P0305: { title: 'Cylinder 5 Misfire Detected', system: 'Ignition & Misfire' },
  P0306: { title: 'Cylinder 6 Misfire Detected', system: 'Ignition & Misfire' },
  P0325: { title: 'Knock Sensor 1 Circuit (Bank 1)', system: 'Ignition & Misfire' },
  P0335: { title: 'Crankshaft Position Sensor A Circuit', system: 'Ignition & Timing' },
  P0340: { title: 'Camshaft Position Sensor A Circuit (Bank 1)', system: 'Ignition & Timing' },
  P0401: { title: 'Exhaust Gas Recirculation (EGR) Flow Insufficient', system: 'Emissions Control' },
  P0420: { title: 'Catalyst System Efficiency Below Threshold (Bank 1)', system: 'Emissions Control' },
  P0430: { title: 'Catalyst System Efficiency Below Threshold (Bank 2)', system: 'Emissions Control' },
  P0440: { title: 'Evaporative Emission (EVAP) System Malfunction', system: 'Emissions Control' },
  P0442: { title: 'EVAP System Leak Detected (Small Leak)', system: 'Emissions Control' },
  P0446: { title: 'EVAP System Vent Control Circuit', system: 'Emissions Control' },
  P0455: { title: 'EVAP System Leak Detected (Large Leak)', system: 'Emissions Control' },
  P0456: { title: 'EVAP System Leak Detected (Very Small Leak)', system: 'Emissions Control' },
  P0500: { title: 'Vehicle Speed Sensor A Malfunction', system: 'Speed & Idle Control' },
  P0505: { title: 'Idle Air Control System', system: 'Speed & Idle Control' },
  P0507: { title: 'Idle Air Control System RPM Higher Than Expected', system: 'Speed & Idle Control' },
  P0562: { title: 'System Voltage Low', system: 'Electrical & Charging' },
  P0563: { title: 'System Voltage High', system: 'Electrical & Charging' },
  P0600: { title: 'Serial Communication Link', system: 'Computer & Output Circuits' },
  P0700: { title: 'Transmission Control System (MIL Request)', system: 'Transmission' },
  P0715: { title: 'Input/Turbine Speed Sensor A Circuit', system: 'Transmission' },
  P0720: { title: 'Output Speed Sensor Circuit', system: 'Transmission' },
  P0730: { title: 'Incorrect Gear Ratio', system: 'Transmission' },
  P0741: { title: 'Torque Converter Clutch Solenoid Performance/Stuck Off', system: 'Transmission' },
  U0100: { title: 'Lost Communication With ECM/PCM "A"', system: 'Network Communication' },
  U0101: { title: 'Lost Communication With TCM (Transmission Control Module)', system: 'Network Communication' },
  U0121: { title: 'Lost Communication With ABS Control Module', system: 'Network Communication' },
  U0155: { title: 'Lost Communication With Instrument Panel Cluster', system: 'Network Communication' },
};

function getSubsystemFallback(code: string): { title: string; system: string } {
  const normalized = code.trim().toUpperCase();
  const prefix = normalized[0];
  const group = normalized.slice(0, 3);

  if (prefix === 'P') {
    if (group === 'P01' || group === 'P02') {
      return { title: 'Powertrain Fuel or Air Metering Fault', system: 'Fuel & Air Metering' };
    }
    if (group === 'P03') {
      return { title: 'Powertrain Ignition System or Misfire Fault', system: 'Ignition & Misfire' };
    }
    if (group === 'P04') {
      return { title: 'Powertrain Auxiliary Emissions Control Fault', system: 'Emissions Control' };
    }
    if (group === 'P05') {
      return { title: 'Powertrain Speed, Idle, or Auxiliary Input Fault', system: 'Speed & Auxiliary Inputs' };
    }
    if (group === 'P06') {
      return { title: 'Powertrain Computer / Control Module Circuit Fault', system: 'ECU & Output Circuits' };
    }
    if (group === 'P07' || group === 'P08' || group === 'P09') {
      return { title: 'Powertrain Transmission / Drivetrain Fault', system: 'Transmission' };
    }
    if (normalized[1] === '1' || normalized[1] === '2') {
      return { title: 'Manufacturer-Specific Powertrain Code', system: 'Powertrain (OEM Specific)' };
    }
    return { title: 'Generic Powertrain Diagnostic Trouble Code', system: 'Powertrain' };
  }

  if (prefix === 'C') {
    return { title: 'Chassis / Braking / Steering / Suspension Code', system: 'Chassis' };
  }
  if (prefix === 'B') {
    return { title: 'Body / Cabin / Restraint / Lighting Code', system: 'Body Electronics' };
  }
  if (prefix === 'U') {
    return { title: 'Vehicle Network / Module Communication Code', system: 'Network Communication' };
  }

  return { title: 'Diagnostic Trouble Code Reported by ECU', system: 'Vehicle ECU' };
}

/**
 * Returns an SAE J2012 description for a diagnostic trouble code.
 * Note: A code description identifies the reported circuit/system only and is not a confirmed repair diagnosis.
 */
export function describeDtcCode(code: string): DtcDescription {
  const normalized = code.trim().toUpperCase();
  const exact = EXACT_DTC_DESCRIPTIONS[normalized];
  if (exact) {
    return {
      code: normalized,
      title: exact.title,
      system: exact.system,
      isExactMatch: true,
    };
  }

  const fallback = getSubsystemFallback(normalized);
  return {
    code: normalized,
    title: fallback.title,
    system: fallback.system,
    isExactMatch: false,
  };
}

export const KEY_SENSOR_PIDS = ['0C', '0D', '05', '42', '04', '11', '2F'] as const;

/**
 * Derives a purely factual Vehicle Health Overview from real OBD readings and DTCs.
 * Never fabricates a numeric health score from missing data.
 */
export function computeVehicleHealthOverview(params: {
  isConnected: boolean;
  hasScanned: boolean;
  readings: ObdReading[];
  codes: ObdCode[];
  codeStatus: Record<ObdCode['status'], boolean> | null;
  lastScanAt: string | null;
}): VehicleHealthOverview {
  const { isConnected, hasScanned, readings, codes, codeStatus, lastScanAt } = params;

  const activeSensorCount = KEY_SENSOR_PIDS.filter((pid) =>
    readings.some((r) => r.pid === pid)
  ).length;

  const milReading = readings.find((r) => r.pid === '01');
  const milOn = milReading ? milReading.value >= 1000 : null;

  const storedCount = codes.filter((c) => c.status === 'stored').length;
  const pendingCount = codes.filter((c) => c.status === 'pending').length;
  const permanentCount = codes.filter((c) => c.status === 'permanent').length;

  if (!hasScanned && readings.length === 0 && !isConnected) {
    return {
      statusLevel: 'not_scanned',
      statusLabel: 'Not Scanned',
      statusSummary: 'Connect an OBD-II adapter and scan the vehicle to view live diagnostics.',
      faultCount: null,
      storedCount: 0,
      pendingCount: 0,
      permanentCount: 0,
      milOn: null,
      activeSensorCount: 0,
      totalKeySensors: KEY_SENSOR_PIDS.length,
      lastScanAt: null,
    };
  }

  if (!hasScanned) {
    return {
      statusLevel: 'not_scanned',
      statusLabel: 'Connected · Ready to Scan',
      statusSummary: 'Adapter connected. Tap Scan Vehicle to read ECU parameters and fault codes.',
      faultCount: null,
      storedCount: 0,
      pendingCount: 0,
      permanentCount: 0,
      milOn,
      activeSensorCount,
      totalKeySensors: KEY_SENSOR_PIDS.length,
      lastScanAt,
    };
  }

  const coolant = readings.find((r) => r.pid === '05')?.value;
  const voltage = readings.find((r) => r.pid === '42')?.value;
  const highCoolant = coolant !== undefined && coolant >= 105;
  const lowVoltage = voltage !== undefined && voltage < 11.8;

  const allCodeModesChecked = Boolean(codeStatus && Object.values(codeStatus).every(Boolean));

  if (codes.length > 0 || milOn === true || highCoolant) {
    const reasons: string[] = [];
    if (codes.length > 0) {
      reasons.push(`${codes.length} diagnostic trouble code${codes.length === 1 ? '' : 's'} reported`);
    }
    if (milOn === true) reasons.push('Check Engine indicator (MIL) is ON');
    if (highCoolant) reasons.push(`elevated coolant temp (${coolant}°C)`);
    if (lowVoltage) reasons.push(`low voltage (${voltage}V)`);

    return {
      statusLevel: milOn === true || storedCount > 0 || highCoolant ? 'warning' : 'attention',
      statusLabel: milOn === true || storedCount > 0 || highCoolant ? 'Attention Required' : 'Advisory Notice',
      statusSummary: `ECU reported ${reasons.join(', ')}. Review codes or consult a certified mechanic.`,
      faultCount: codes.length,
      storedCount,
      pendingCount,
      permanentCount,
      milOn,
      activeSensorCount,
      totalKeySensors: KEY_SENSOR_PIDS.length,
      lastScanAt,
    };
  }

  if (lowVoltage) {
    return {
      statusLevel: 'attention',
      statusLabel: 'Low Voltage Notice',
      statusSummary: `Control module/battery voltage read ${voltage}V with no trouble codes reported.`,
      faultCount: 0,
      storedCount: 0,
      pendingCount: 0,
      permanentCount: 0,
      milOn,
      activeSensorCount,
      totalKeySensors: KEY_SENSOR_PIDS.length,
      lastScanAt,
    };
  }

  if (!allCodeModesChecked) {
    return {
      statusLevel: 'partial',
      statusLabel: 'Partial Scan',
      statusSummary:
        'Live readings received, but the ECU did not confirm all fault code modes (stored/pending/permanent).',
      faultCount: codes.length,
      storedCount,
      pendingCount,
      permanentCount,
      milOn,
      activeSensorCount,
      totalKeySensors: KEY_SENSOR_PIDS.length,
      lastScanAt,
    };
  }

  return {
    statusLevel: 'normal',
    statusLabel: 'No Faults Reported',
    statusSummary:
      'No stored, pending, or permanent trouble codes were reported by the ECU during the last scan.',
    faultCount: 0,
    storedCount: 0,
    pendingCount: 0,
    permanentCount: 0,
    milOn,
    activeSensorCount,
    totalKeySensors: KEY_SENSOR_PIDS.length,
    lastScanAt,
  };
}
