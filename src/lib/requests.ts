import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { supabase } from './supabase';
import type { MechanicLocation, ProblemType, RequestStatus, ServiceRequest } from './types';
import { FIXED_DIAGNOSIS_FEE } from './types';
import { createNotification } from './notifications';
import { dispatchMechanicNotification, dispatchUserPushNotification } from './push-notifications';
import { distanceKm } from './geo';
import { getAddressFromCoords } from './location';

const REQUEST_META_MARKER = '[AC_META]';

type EmbeddedRequestMeta = {
  n?: string | null;
  p?: string | null;
  a?: string | null;
  av?: string | null;
  vt?: string | null;
  vm?: string | null;
  vmo?: string | null;
  vy?: number | null;
  vr?: string | null;
};

function isMissingRequestContactColumnError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === 'PGRST204') &&
    (msg.includes('customer_phone') ||
      msg.includes('customer_name') ||
      msg.includes('customer_address'))
  );
}

function encodeDescriptionWithMeta(
  description: string | undefined,
  meta: EmbeddedRequestMeta
): string | undefined {
  const cleanDesc = description?.trim() ?? '';
  const compactMeta: EmbeddedRequestMeta = {};
  if (meta.n) compactMeta.n = meta.n;
  if (meta.p) compactMeta.p = meta.p;
  if (meta.a) compactMeta.a = meta.a;
  if (meta.av && meta.av.length <= 450) compactMeta.av = meta.av;
  if (meta.vt) compactMeta.vt = meta.vt;
  if (meta.vm) compactMeta.vm = meta.vm;
  if (meta.vmo) compactMeta.vmo = meta.vmo;
  if (meta.vy != null) compactMeta.vy = meta.vy;
  if (meta.vr) compactMeta.vr = meta.vr;

  if (Object.keys(compactMeta).length === 0) {
    return cleanDesc || undefined;
  }

  const trailer = `${REQUEST_META_MARKER}${JSON.stringify(compactMeta)}`;
  return cleanDesc ? `${cleanDesc}\n${trailer}` : trailer;
}

function extractDescriptionAndMeta(rawDescription: string | null): {
  description: string | null;
  meta: EmbeddedRequestMeta | null;
} {
  if (!rawDescription) return { description: null, meta: null };
  const idx = rawDescription.lastIndexOf(REQUEST_META_MARKER);
  if (idx === -1) return { description: rawDescription, meta: null };

  const jsonPart = rawDescription.slice(idx + REQUEST_META_MARKER.length).trim();
  const visiblePart = rawDescription.slice(0, idx).trim();

  try {
    const parsed = JSON.parse(jsonPart) as EmbeddedRequestMeta;
    return {
      description: visiblePart || null,
      meta: parsed && typeof parsed === 'object' ? parsed : null,
    };
  } catch {
    return { description: rawDescription, meta: null };
  }
}

function withResolvedCustomerPhone(request: ServiceRequest): ServiceRequest {
  const { description, meta } = extractDescriptionAndMeta(request.description);
  const resolvedPhone =
    request.customer_phone?.trim() ||
    request.profiles?.phone?.trim() ||
    meta?.p?.trim() ||
    null;
  const resolvedName =
    request.customer_name?.trim() ||
    request.profiles?.full_name?.trim() ||
    meta?.n?.trim() ||
    null;
  const resolvedAddress =
    request.customer_address?.trim() || meta?.a?.trim() || null;
  const resolvedAvatar =
    request.profiles?.avatar_url?.trim() || meta?.av?.trim() || null;

  const resolvedVehicles =
    request.vehicles ??
    (meta?.vt || meta?.vm || meta?.vmo
      ? {
          vehicle_type: (meta.vt as ServiceRequest['vehicles'] extends infer V
            ? V extends { vehicle_type: infer VT }
              ? VT
              : never
            : never) ?? null,
          make: meta.vm ?? '',
          model: meta.vmo ?? '',
          year: meta.vy ?? null,
          registration_number: meta.vr ?? null,
        }
      : undefined);

  return {
    ...request,
    description,
    customer_name: resolvedName,
    customer_phone: resolvedPhone,
    customer_address: resolvedAddress,
    profiles:
      resolvedName || resolvedPhone || resolvedAvatar || request.profiles
        ? {
            full_name: resolvedName,
            phone: resolvedPhone,
            avatar_url: resolvedAvatar,
          }
        : undefined,
    vehicles: resolvedVehicles,
  };
}

async function resolveAddressBestEffort(
  lat?: number | null,
  lng?: number | null
): Promise<string | null> {
  if (lat == null || lng == null) return null;
  try {
    return await Promise.race<string | null>([
      getAddressFromCoords(lat, lng),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
  } catch {
    return null;
  }
}

export async function createServiceRequest(input: {
  customer_id: string;
  mechanic_id?: string | null;
  vehicle_id?: string | null;
  problem_type: ProblemType;
  description?: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_address?: string | null;
  customer_lat?: number | null;
  customer_lng?: number | null;
  estimated_arrival_minutes?: number | null;
  is_sos?: boolean;
}) {
  let customerName: string | null = input.customer_name?.trim() || null;
  let resolvedPhone: string | null = input.customer_phone?.trim() || null;
  let avatarUrl: string | null = null;
  let vehicleRow: {
    vehicle_type: string | null;
    make: string;
    model: string;
    year: number | null;
    registration_number: string | null;
  } | null = null;

  try {
    const [profileRes, vehicleRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('full_name, phone, avatar_url')
        .eq('id', input.customer_id)
        .maybeSingle(),
      input.vehicle_id
        ? supabase
            .from('vehicles')
            .select('vehicle_type, make, model, year, registration_number')
            .eq('id', input.vehicle_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (!customerName) {
      customerName = profileRes.data?.full_name?.trim() || null;
    }
    if (!resolvedPhone) {
      resolvedPhone = profileRes.data?.phone?.trim() || null;
    }
    avatarUrl = profileRes.data?.avatar_url?.trim() || null;
    if (vehicleRes.data) {
      vehicleRow = vehicleRes.data;
    }
  } catch {
    // Safe fallback if lookup fails
  }

  const resolvedAddress =
    input.customer_address?.trim() ||
    (await resolveAddressBestEffort(input.customer_lat, input.customer_lng));

  const basePayload = {
    ...input,
    diagnosis_fee: FIXED_DIAGNOSIS_FEE,
    diagnosis_payment_status: 'pending',
    status: 'pending',
    is_sos: input.is_sos ?? false,
  };

  let { data, error } = await supabase
    .from('service_requests')
    .insert({
      ...basePayload,
      customer_name: customerName,
      customer_phone: resolvedPhone,
      customer_address: resolvedAddress,
    })
    .select('*')
    .single();

  if (error && isMissingRequestContactColumnError(error)) {
    const {
      customer_name: _omitName,
      customer_phone: _omitPhone,
      customer_address: _omitAddress,
      ...retryPayload
    } = basePayload;
    const retry = await supabase
      .from('service_requests')
      .insert({
        ...retryPayload,
        description: encodeDescriptionWithMeta(input.description, {
          n: customerName,
          p: resolvedPhone,
          a: resolvedAddress,
          av: avatarUrl,
          vt: vehicleRow?.vehicle_type ?? null,
          vm: vehicleRow?.make ?? null,
          vmo: vehicleRow?.model ?? null,
          vy: vehicleRow?.year ?? null,
          vr: vehicleRow?.registration_number ?? null,
        }),
      })
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (!error && data) {
    const vehicleType = vehicleRow?.vehicle_type ?? null;

    const title = input.is_sos
      ? '🚨 Emergency SOS Assistance Request'
      : '🚗 New Assistance Request!';

    if (data.mechanic_id) {
      let dist: number | null = null;
      try {
        if (data.customer_lat && data.customer_lng) {
          const { data: mechCoords } = await supabase
            .from('mechanic_profiles')
            .select('latitude, longitude')
            .eq('user_id', data.mechanic_id)
            .maybeSingle();
          if (mechCoords?.latitude && mechCoords?.longitude) {
            dist = distanceKm(
              data.customer_lat,
              data.customer_lng,
              mechCoords.latitude,
              mechCoords.longitude
            );
          }
        }
      } catch {
        // Safe fallback
      }

      const distStr =
        dist !== null
          ? dist < 1
            ? ` · ${Math.round(dist * 1000)} m away`
            : ` · ${dist.toFixed(1)} km away`
          : '';

      const body = customerName
        ? `${customerName} needs ${vehicleType || 'vehicle'} assistance${distStr}`
        : input.is_sos
        ? 'An emergency roadside SOS assistance request has been assigned to you. Review immediately.'
        : `A customer nearby needs your help${distStr}. Tap to review.`;

      await createNotification({
        user_id: data.mechanic_id,
        title,
        body,
        data: {
          requestId: data.id,
          customerId: input.customer_id,
          vehicleType,
          problemType: input.problem_type,
          isSos: input.is_sos ?? false,
        },
      });

      dispatchMechanicNotification({
        requestId: data.id,
        mechanicId: data.mechanic_id,
        customerId: input.customer_id,
        customerName,
        vehicleType,
        problemType: input.problem_type,
        distanceKm: dist,
        description: input.description,
        isSos: input.is_sos ?? false,
      }).catch((pushErr) => {
        console.warn('[Requests] Push dispatch failed:', pushErr);
      });
    } else {
      // Broadcast to available approved mechanics (e.g. SOS or unassigned Request Help)
      try {
        const { data: mechanics } = await supabase
          .from('mechanic_profiles')
          .select('user_id, latitude, longitude')
          .eq('verification_status', 'approved')
          .eq('is_available', true)
          .limit(20);

        const list = (mechanics ?? []).filter((m) => m.user_id !== input.customer_id);
        await Promise.allSettled(
          list.map(async (mech) => {
            const dist =
              data.customer_lat != null &&
              data.customer_lng != null &&
              mech.latitude != null &&
              mech.longitude != null
                ? distanceKm(data.customer_lat, data.customer_lng, mech.latitude, mech.longitude)
                : null;
            const distStr =
              dist !== null
                ? dist < 1
                  ? ` · ${Math.round(dist * 1000)} m away`
                  : ` · ${dist.toFixed(1)} km away`
                : '';
            const body = customerName
              ? `${customerName} needs ${vehicleType || 'vehicle'} assistance${distStr}`
              : input.is_sos
              ? `Urgent roadside SOS request nearby${distStr}. Tap to respond.`
              : `A customer nearby needs roadside assistance${distStr}. Tap to review.`;

            await createNotification({
              user_id: mech.user_id,
              title,
              body,
              data: {
                requestId: data.id,
                customerId: input.customer_id,
                vehicleType,
                problemType: input.problem_type,
                isSos: input.is_sos ?? false,
              },
            });

            await dispatchMechanicNotification({
              requestId: data.id,
              mechanicId: mech.user_id,
              customerId: input.customer_id,
              customerName,
              vehicleType,
              problemType: input.problem_type,
              distanceKm: dist,
              description: input.description,
              isSos: input.is_sos ?? false,
            });
          })
        );
      } catch (broadcastErr) {
        console.warn('[Requests] Broadcast mechanic alert failed:', broadcastErr);
      }
    }
  }

  return {
    request: data ? withResolvedCustomerPhone(data as ServiceRequest) : null,
    error: error?.message ?? null,
  };
}

export const ACTIVE_REQUEST_STATUSES: readonly RequestStatus[] = [
  'pending',
  'accepted',
  'rejected',
  'on_the_way',
  'en_route',
  'arrived',
  'in_progress',
];

type VisibilityField = 'customer_hidden_from_active' | 'customer_deleted_from_history';

function visibilityStorageKey(customerId: string, field: VisibilityField): string {
  return `autocares:${field}:${customerId}`;
}

async function readStoredIds(key: string): Promise<Set<string>> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem(key)
          : null
        : await AsyncStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

async function addStoredIds(key: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const existing = await readStoredIds(key);
    for (const id of ids) existing.add(id);
    const payload = JSON.stringify(Array.from(existing));
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, payload);
      }
      return;
    }
    await AsyncStorage.setItem(key, payload);
  } catch {
    // ignore storage errors
  }
}

function isMissingVisibilityColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('customer_hidden_from_active') ||
    msg.includes('customer_deleted_from_history')
  );
}

async function applyCustomerVisibilityFlag(params: {
  customerId: string;
  field: VisibilityField;
  requestIds?: string[];
  statuses?: readonly RequestStatus[];
}): Promise<{ error: string | null }> {
  const { customerId, field, requestIds, statuses } = params;
  let query = supabase
    .from('service_requests')
    .update({
      [field]: true,
      updated_at: new Date().toISOString(),
    })
    .eq('customer_id', customerId);

  if (requestIds && requestIds.length > 0) {
    query = query.in('id', requestIds);
  }
  if (statuses && statuses.length > 0) {
    query = query.in('status', [...statuses]);
  }

  const { error } = await query;
  if (!error) {
    return { error: null };
  }

  // If the Supabase SQL migration columns haven't been added to the remote project yet,
  // persist per-customer visibility locally so clear/remove actions still work and survive restarts.
  if (isMissingVisibilityColumnError(error)) {
    let idsToStore = requestIds ?? [];
    if (idsToStore.length === 0) {
      let fetchIdsQuery = supabase
        .from('service_requests')
        .select('id')
        .eq('customer_id', customerId);
      if (statuses && statuses.length > 0) {
        fetchIdsQuery = fetchIdsQuery.in('status', [...statuses]);
      }
      const { data, error: fetchErr } = await fetchIdsQuery;
      if (fetchErr) {
        return { error: fetchErr.message };
      }
      idsToStore = (data ?? []).map((row: { id: string }) => row.id);
    }
    await addStoredIds(visibilityStorageKey(customerId, field), idsToStore);
    return { error: null };
  }

  return { error: error.message ?? 'Database operation failed.' };
}

export async function listCustomerRequests(customerId: string) {
  const [reqRes, hiddenActiveSet, deletedHistorySet] = await Promise.all([
    supabase
      .from('service_requests')
      .select('*, mechanic:mechanic_id(id, full_name, phone, avatar_url), vehicles:vehicle_id(vehicle_type, make, model, year, registration_number)')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false }),
    readStoredIds(visibilityStorageKey(customerId, 'customer_hidden_from_active')),
    readStoredIds(visibilityStorageKey(customerId, 'customer_deleted_from_history')),
  ]);

  const requests = ((reqRes.data ?? []) as ServiceRequest[]).map((r) =>
    withResolvedCustomerPhone({
      ...r,
      customer_hidden_from_active: Boolean(r.customer_hidden_from_active) || hiddenActiveSet.has(r.id),
      customer_deleted_from_history:
        Boolean(r.customer_deleted_from_history) || deletedHistorySet.has(r.id),
    })
  );

  return { requests, error: reqRes.error?.message ?? null };
}

/**
 * Safely hide a single active request from the customer's dashboard list without cancelling
 * ongoing mechanic work or deleting shared service/payment records.
 */
export async function hideCustomerActiveRequest(requestId: string, customerId: string) {
  return applyCustomerVisibilityFlag({
    customerId,
    field: 'customer_hidden_from_active',
    requestIds: [requestId],
  });
}

/**
 * Safely hide all active requests from the customer's dashboard list without cancelling
 * ongoing mechanic assignments or deleting shared records.
 */
export async function hideAllCustomerActiveRequests(customerId: string, requestIds?: string[]) {
  return applyCustomerVisibilityFlag({
    customerId,
    field: 'customer_hidden_from_active',
    requestIds,
    statuses: ACTIVE_REQUEST_STATUSES,
  });
}

/**
 * Soft-remove an individual request from the customer's history list while preserving
 * mechanic records, ratings, and payment receipts.
 */
export async function removeCustomerHistoryRequest(requestId: string, customerId: string) {
  return applyCustomerVisibilityFlag({
    customerId,
    field: 'customer_deleted_from_history',
    requestIds: [requestId],
  });
}

/**
 * Soft-remove all completed requests from the customer's history list while preserving
 * financial/payment records and mechanic records.
 */
export async function clearCustomerCompletedHistory(customerId: string) {
  return applyCustomerVisibilityFlag({
    customerId,
    field: 'customer_deleted_from_history',
    statuses: ['completed'],
  });
}

/**
 * Soft-remove all request history entries belonging to the logged-in customer while preserving
 * financial/payment records and mechanic records.
 */
export async function clearAllCustomerHistory(customerId: string) {
  return applyCustomerVisibilityFlag({
    customerId,
    field: 'customer_deleted_from_history',
  });
}

export async function listPendingRequests() {
  const { data, error } = await supabase
    .from('service_requests')
    .select(
      '*, profiles:customer_id(full_name, phone, avatar_url), mechanic:mechanic_id(full_name, phone), vehicles:vehicle_id(vehicle_type, make, model, year, registration_number)'
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  return {
    requests: ((data ?? []) as ServiceRequest[]).map(withResolvedCustomerPhone),
    error: error?.message ?? null,
  };
}

export async function listPendingRequestsForMechanic(mechanicId?: string) {
  let query = supabase
    .from('service_requests')
    .select(
      '*, profiles:customer_id(full_name, phone, avatar_url), mechanic:mechanic_id(full_name, phone), vehicles:vehicle_id(vehicle_type, make, model, year, registration_number)'
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (mechanicId) {
    query = query.or(`mechanic_id.eq.${mechanicId},mechanic_id.is.null`);
  }

  const { data, error } = await query;
  return {
    requests: ((data ?? []) as ServiceRequest[]).map(withResolvedCustomerPhone),
    error: error?.message ?? null,
  };
}

export async function listMechanicJobs(mechanicId: string) {
  const { data, error } = await supabase
    .from('service_requests')
    .select(
      '*, profiles:customer_id(full_name, phone, avatar_url), vehicles:vehicle_id(vehicle_type, make, model, year, registration_number)'
    )
    .eq('mechanic_id', mechanicId)
    .order('created_at', { ascending: false });
  return {
    requests: ((data ?? []) as ServiceRequest[]).map(withResolvedCustomerPhone),
    error: error?.message ?? null,
  };
}

export async function listAllRequests() {
  const { data, error } = await supabase
    .from('service_requests')
    .select(
      '*, profiles:customer_id(full_name, phone, avatar_url), vehicles:vehicle_id(vehicle_type, make, model, year, registration_number)'
    )
    .order('created_at', { ascending: false });
  return {
    requests: ((data ?? []) as ServiceRequest[]).map(withResolvedCustomerPhone),
    error: error?.message ?? null,
  };
}

export async function getRequest(id: string) {
  const { data, error } = await supabase
    .from('service_requests')
    .select(
      '*, profiles:customer_id(id, full_name, phone, avatar_url), mechanic:mechanic_id(id, full_name, phone, avatar_url), vehicles:vehicle_id(vehicle_type, make, model, year, registration_number)'
    )
    .eq('id', id)
    .maybeSingle();

  if (data && data.mechanic_id) {
    const { data: mp } = await supabase
      .from('mechanic_profiles')
      .select('workshop_name, mechanic_type, latitude, longitude')
      .eq('user_id', data.mechanic_id)
      .maybeSingle();
    if (mp && data.mechanic) {
      data.mechanic.workshop_name = mp.workshop_name;
      data.mechanic.mechanic_type = mp.mechanic_type;
      data.mechanic.latitude = mp.latitude;
      data.mechanic.longitude = mp.longitude;
    }
  }

  return {
    request: data ? withResolvedCustomerPhone(data as ServiceRequest) : null,
    error: error?.message ?? null,
  };
}

export async function acceptRequest(requestId: string, mechanicId: string, etaMinutes: number) {
  const { data: current, error: fetchError } = await supabase
    .from('service_requests')
    .select('*')
    .eq('id', requestId)
    .single();

  if (fetchError || !current) {
    return { request: null, error: fetchError?.message ?? 'Request not found' };
  }
  if (current.status !== 'pending') {
    return { request: null, error: 'This request is no longer available or was already accepted.' };
  }

  const { data, error } = await supabase
    .from('service_requests')
    .update({
      mechanic_id: mechanicId,
      status: 'accepted',
      estimated_arrival_minutes: etaMinutes,
      updated_at: new Date().toISOString(),
    })
    .eq('id', requestId)
    .eq('status', 'pending')
    .select('*')
    .maybeSingle();

  if (error || !data) {
    return { request: null, error: error?.message ?? 'Could not accept request. Another technician may have accepted it.' };
  }

  const { data: mechProf } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', mechanicId)
    .maybeSingle();
  const mechanicName = mechProf?.full_name ?? 'An AutoCares mechanic';

  const acceptTitle = 'Mechanic Accepted Your Request!';
  const acceptBody = `${mechanicName} has accepted your roadside assistance request (ETA: ~${etaMinutes} mins). Tap to view mechanic details and live coordination.`;

  await createNotification({
    user_id: data.customer_id,
    title: acceptTitle,
    body: acceptBody,
    data: {
      requestId: data.id,
      mechanicId,
    },
  });

  dispatchUserPushNotification({
    recipientId: data.customer_id,
    requestId: data.id,
    mechanicId,
    customerId: data.customer_id,
    title: acceptTitle,
    body: acceptBody,
    data: { requestId: data.id, mechanicId, event: 'request_accepted' },
  }).catch((pushErr) => {
    console.warn('[Requests] Customer accept push dispatch failed:', pushErr);
  });

  return { request: data as ServiceRequest, error: null };
}

export async function rejectRequest(requestId: string) {
  const { data, error } = await supabase
    .from('service_requests')
    .update({
      status: 'rejected',
      updated_at: new Date().toISOString(),
    })
    .eq('id', requestId)
    .eq('status', 'pending')
    .select('*')
    .maybeSingle();

  if (!error && data) {
    const rejectTitle = 'Mechanic Unavailable';
    const rejectBody =
      'The selected mechanic was unable to accept your request at this time. Tap to find and contact another available mechanic.';
    await createNotification({
      user_id: data.customer_id,
      title: rejectTitle,
      body: rejectBody,
      data: { requestId: data.id },
    });

    dispatchUserPushNotification({
      recipientId: data.customer_id,
      requestId: data.id,
      customerId: data.customer_id,
      title: rejectTitle,
      body: rejectBody,
      data: { requestId: data.id, event: 'request_rejected' },
    }).catch((pushErr) => {
      console.warn('[Requests] Customer reject push dispatch failed:', pushErr);
    });
  }

  return {
    request: data ? withResolvedCustomerPhone(data as ServiceRequest) : null,
    error: error?.message ?? null,
  };
}

export async function updateRequestStatus(
  requestId: string,
  status: RequestStatus,
  patch: Partial<
    Pick<
      ServiceRequest,
      | 'diagnosis'
      | 'work_performed'
      | 'final_cost'
      | 'repair_charges'
      | 'diagnosis_payment_status'
      | 'repair_payment_status'
      | 'dispute_flag'
    >
  > = {}
) {
  const updates: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
    ...patch,
  };
  if (status === 'completed') {
    updates.completed_at = new Date().toISOString();
  }

  let { data, error } = await supabase
    .from('service_requests')
    .update(updates)
    .eq('id', requestId)
    .select('*')
    .single();

  // Graceful fallback if database enum doesn't have on_the_way or arrived yet
  if (error && error.message.includes('enum request_status')) {
    if (status === 'on_the_way') {
      updates.status = 'en_route';
      const retry = await supabase
        .from('service_requests')
        .update(updates)
        .eq('id', requestId)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    } else if (status === 'arrived') {
      updates.status = 'in_progress';
      const retry = await supabase
        .from('service_requests')
        .update(updates)
        .eq('id', requestId)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }
  }

  if (!error && data) {
    let notifTitle = 'Request updated';
    let notifBody = `Your request is now ${status.replace('_', ' ')}.`;

    if (status === 'on_the_way' || status === 'en_route') {
      notifTitle = 'Mechanic On The Way 🚗';
      notifBody = 'The mechanic is travelling to your vehicle location. You can view real-time coordination on your dashboard.';
    } else if (status === 'arrived') {
      notifTitle = 'Mechanic Has Arrived 📍';
      notifBody = 'The mechanic has reached your vehicle location. Look out for the technician.';
    } else if (status === 'in_progress') {
      notifTitle = 'Service In Progress 🔧';
      notifBody = 'The technician has started inspection and repair work on your vehicle.';
    } else if (status === 'completed') {
      notifTitle = 'Service Completed! 🎉';
      notifBody = 'Your roadside assistance service has been completed. Please review your billing receipt.';
    } else if (status === 'cancelled') {
      notifTitle = 'Request Cancelled';
      notifBody = 'Your roadside assistance request has been cancelled.';
      if (data.mechanic_id) {
        const mechCancelBody = 'The customer has cancelled their assistance request.';
        await createNotification({
          user_id: data.mechanic_id,
          title: 'Request Cancelled',
          body: mechCancelBody,
          data: { requestId: data.id },
        });
        dispatchUserPushNotification({
          recipientId: data.mechanic_id,
          requestId: data.id,
          mechanicId: data.mechanic_id,
          customerId: data.customer_id,
          title: 'Request Cancelled',
          body: mechCancelBody,
          data: { requestId: data.id, status, event: 'request_cancelled' },
        }).catch((pushErr) => {
          console.warn('[Requests] Mechanic cancel push dispatch failed:', pushErr);
        });
      }
    }

    await createNotification({
      user_id: data.customer_id,
      title: notifTitle,
      body: notifBody,
      data: { requestId: data.id },
    });

    dispatchUserPushNotification({
      recipientId: data.customer_id,
      requestId: data.id,
      customerId: data.customer_id,
      title: notifTitle,
      body: notifBody,
      data: { requestId: data.id, status, event: 'status_update' },
    }).catch((pushErr) => {
      console.warn('[Requests] Customer status push dispatch failed:', pushErr);
    });

    if (status === 'completed' && data.mechanic_id) {
      const { data: mp } = await supabase
        .from('mechanic_profiles')
        .select('completed_jobs')
        .eq('user_id', data.mechanic_id)
        .single();
      if (mp) {
        await supabase
          .from('mechanic_profiles')
          .update({ completed_jobs: (mp.completed_jobs ?? 0) + 1 })
          .eq('user_id', data.mechanic_id);
      }
    }
  }

  return {
    request: data ? withResolvedCustomerPhone(data as ServiceRequest) : null,
    error: error?.message ?? null,
  };
}

export async function setRequestDisputeFlag(requestId: string, disputeFlag: boolean) {
  const { error } = await supabase
    .from('service_requests')
    .update({ dispute_flag: disputeFlag, updated_at: new Date().toISOString() })
    .eq('id', requestId);
  return { error: error?.message ?? null };
}

export async function cancelRequest(requestId: string) {
  return updateRequestStatus(requestId, 'cancelled');
}

export async function upsertMechanicLocation(input: {
  request_id: string;
  mechanic_id: string;
  latitude: number;
  longitude: number;
}) {
  const { data, error } = await supabase
    .from('mechanic_locations')
    .insert(input)
    .select('*')
    .single();
  return { location: data as MechanicLocation | null, error: error?.message ?? null };
}

export async function getLatestMechanicLocation(requestId: string) {
  const { data, error } = await supabase
    .from('mechanic_locations')
    .select('*')
    .eq('request_id', requestId)
    .order('recorded_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return { location: data as MechanicLocation | null, error: error?.message ?? null };
}
