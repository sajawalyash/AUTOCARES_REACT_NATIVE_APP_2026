import type { ObdCode, ObdReading } from './obd-protocol';
import { supabase } from './supabase';

export type ObdScanRecord = {
  id: string;
  user_id: string;
  vehicle_id: string | null;
  adapter_name: string | null;
  scanned_at: string;
  trouble_codes: ObdCode[];
  readings: ObdReading[];
  diagnostic_summary: string;
  overall_status: string | null;
  mil_on: boolean | null;
  created_at: string;
};

function isMissingHistoryTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || '').toUpperCase();
  const msg = (error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('obd_scan_history') && (msg.includes('does not exist') || msg.includes('schema cache'))
  );
}

export async function listObdScanHistory(
  userId: string,
  limit = 10
): Promise<{ records: ObdScanRecord[]; error: string | null; tableMissing: boolean }> {
  const { data, error } = await supabase
    .from('obd_scan_history')
    .select('*')
    .eq('user_id', userId)
    .order('scanned_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingHistoryTable(error)) {
      return { records: [], error: null, tableMissing: true };
    }
    return { records: [], error: error.message, tableMissing: false };
  }

  return {
    records: (data ?? []) as ObdScanRecord[],
    error: null,
    tableMissing: false,
  };
}

export async function saveObdScanRecord(input: {
  userId: string;
  vehicleId: string | null;
  adapterName: string | null;
  scannedAt: string;
  troubleCodes: ObdCode[];
  readings: ObdReading[];
  diagnosticSummary: string;
  overallStatus: string;
  milOn: boolean | null;
}): Promise<{ record: ObdScanRecord | null; error: string | null; tableMissing: boolean }> {
  const { data, error } = await supabase
    .from('obd_scan_history')
    .insert({
      user_id: input.userId,
      vehicle_id: input.vehicleId,
      adapter_name: input.adapterName,
      scanned_at: input.scannedAt,
      trouble_codes: input.troubleCodes,
      readings: input.readings,
      diagnostic_summary: input.diagnosticSummary,
      overall_status: input.overallStatus,
      mil_on: input.milOn,
    })
    .select('*')
    .single();

  if (error) {
    if (isMissingHistoryTable(error)) {
      return {
        record: null,
        error: 'Scan history table is not provisioned in Supabase yet. Run the OBD scan history migration SQL to save scans.',
        tableMissing: true,
      };
    }
    return { record: null, error: error.message, tableMissing: false };
  }

  return {
    record: data as ObdScanRecord,
    error: null,
    tableMissing: false,
  };
}
