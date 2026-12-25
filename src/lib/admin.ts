import { Platform, Share } from 'react-native';

import { supabase } from './supabase';
import type {
  AdminActivityLog,
  AdminMechanicProfile,
  MechanicProfile,
  PaymentRecord,
  Rating,
  ServiceCategory,
  SupportTicket,
  UserRole,
} from './types';

export type AdminRating = Rating & {
  profiles?: { full_name: string | null } | null;
  customer?: { full_name: string | null } | null;
  mechanic?: { full_name: string | null } | null;
};

export async function listServiceCategories(includeInactive = false) {
  let query = supabase.from('service_categories').select('*').order('label');
  if (!includeInactive) query = query.eq('is_active', true);
  const { data, error } = await query;
  return { categories: (data ?? []) as ServiceCategory[], error: error?.message ?? null };
}

export async function updateServiceCategory(
  id: ServiceCategory['id'],
  patch: Pick<ServiceCategory, 'label' | 'description' | 'is_active'>
) {
  const { error } = await supabase
    .from('service_categories')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  return { error: error?.message ?? null };
}

export async function upsertServiceCategory(
  category: Pick<ServiceCategory, 'id' | 'label' | 'description' | 'is_active'>
) {
  const formattedId = category.id.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const { error } = await supabase.from('service_categories').upsert({
    id: formattedId,
    label: category.label.trim(),
    description: category.description.trim(),
    is_active: category.is_active,
    updated_at: new Date().toISOString(),
  });
  return { error: error?.message ?? null, id: formattedId };
}

export async function listAdminSupportTickets() {
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*, profiles:user_id(full_name, phone)')
    .order('created_at', { ascending: false });
  return { tickets: (data ?? []) as SupportTicket[], error: error?.message ?? null };
}

export async function listAdminMechanicProfiles() {
  const [mechanicResult, privateDetailsResult] = await Promise.all([
    supabase
      .from('mechanic_profiles')
      .select('*, profiles:user_id(full_name, phone, avatar_url)')
      .order('created_at', { ascending: false }),
    supabase.from('mechanic_private_details').select('user_id, cnic_number'),
  ]);
  const privateDetails = new Map(
    (privateDetailsResult.data ?? []).map(({ user_id, cnic_number }) => [user_id, cnic_number])
  );
  const mechanics = ((mechanicResult.data ?? []) as MechanicProfile[]).map((mechanic) => ({
    ...mechanic,
    cnic_number: privateDetails.get(mechanic.user_id) ?? null,
  })) as AdminMechanicProfile[];
  const errors = [mechanicResult.error?.message, privateDetailsResult.error?.message]
    .filter((message): message is string => Boolean(message));
  return { mechanics, error: errors.length ? errors.join('\n') : null };
}

export async function updateSupportTicketStatus(
  id: string,
  status: 'open' | 'in_progress' | 'resolved' | 'closed'
) {
  const { error } = await supabase.from('support_tickets').update({ status }).eq('id', id);
  return { error: error?.message ?? null };
}

export async function listAdminRatings() {
  const { data, error } = await supabase
    .from('ratings')
    .select('*, customer:customer_id(full_name), mechanic:mechanic_id(full_name)')
    .order('created_at', { ascending: false });
  
  const formattedRatings = ((data ?? []) as (Rating & {
    customer?: { full_name: string | null } | null;
    mechanic?: { full_name: string | null } | null;
  })[]).map((r) => ({
    ...r,
    profiles: r.customer,
  })) as AdminRating[];

  return { ratings: formattedRatings, error: error?.message ?? null };
}

export async function deleteAdminRating(id: string) {
  const { error } = await supabase.from('ratings').delete().eq('id', id);
  return { error: error?.message ?? null };
}

export async function publishAnnouncement(input: {
  title: string;
  body: string;
  role: UserRole | 'all';
}) {
  let query = supabase.from('profiles').select('id');
  if (input.role !== 'all') query = query.eq('role', input.role);
  const { data: profiles, error: profileError } = await query;
  if (profileError) return { recipientCount: 0, error: profileError.message };
  if (!profiles?.length) return { recipientCount: 0, error: 'No recipients found for this audience.' };

  const notifications = profiles.map(({ id }) => ({
    user_id: id,
    title: input.title.trim(),
    body: input.body.trim(),
  }));
  for (let offset = 0; offset < notifications.length; offset += 500) {
    const { error } = await supabase
      .from('notifications')
      .insert(notifications.slice(offset, offset + 500));
    if (error) return { recipientCount: offset, error: error.message };
  }
  return { recipientCount: notifications.length, error: null };
}

export async function recordAdminActivity(input: {
  actor_id: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  details?: Record<string, unknown>;
}) {
  try {
    const { error } = await supabase.from('admin_activity_logs').insert({
      ...input,
      entity_id: input.entity_id ?? null,
      details: input.details ?? {},
    });
    return { error: error?.message ?? null };
  } catch (err: any) {
    return { error: err?.message ?? 'Unknown activity log error' };
  }
}

export async function listAdminActivity(limit = 200) {
  const { data, error } = await supabase
    .from('admin_activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  return { activities: (data ?? []) as AdminActivityLog[], error: error?.message ?? null };
}

export async function listAdminAnnouncements(limit = 15) {
  const { data, error } = await supabase
    .from('admin_activity_logs')
    .select('*')
    .eq('entity_type', 'announcement')
    .order('created_at', { ascending: false })
    .limit(limit);
  return { announcements: (data ?? []) as AdminActivityLog[], error: error?.message ?? null };
}

export async function listAdminPayments(limit = 500) {
  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  return { payments: (data ?? []) as PaymentRecord[], error: error?.message ?? null };
}

export async function getAdminTabBadgeCounts() {
  try {
    const [pendingRes, requestsRes, ticketsRes] = await Promise.all([
      supabase
        .from('mechanic_profiles')
        .select('user_id', { count: 'exact', head: true })
        .eq('verification_status', 'pending'),
      supabase
        .from('service_requests')
        .select('id, dispute_flag, is_sos, status')
        .or('dispute_flag.eq.true,is_sos.eq.true'),
      supabase
        .from('support_tickets')
        .select('id', { count: 'exact', head: true })
        .in('status', ['open', 'in_progress']),
    ]);

    const activeAlerts = (requestsRes.data ?? []).filter(
      (r) =>
        r.dispute_flag ||
        (r.is_sos && !['completed', 'cancelled', 'rejected'].includes(r.status))
    ).length;

    return {
      pendingMechanics: pendingRes.count ?? 0,
      activeAlerts,
      openTickets: ticketsRes.count ?? 0,
    };
  } catch {
    return { pendingMechanics: 0, activeAlerts: 0, openTickets: 0 };
  }
}

export async function getAdminToolsSummary() {
  const [categoriesRes, ticketsRes, ratingsRes, activityRes, pendingMechRes, profilesRes] =
    await Promise.all([
      supabase.from('service_categories').select('id, is_active'),
      supabase.from('support_tickets').select('id, status'),
      supabase.from('ratings').select('id, stars'),
      supabase.from('admin_activity_logs').select('id', { count: 'exact', head: true }),
      supabase
        .from('mechanic_profiles')
        .select('user_id', { count: 'exact', head: true })
        .eq('verification_status', 'pending'),
      supabase.from('profiles').select('id, role'),
    ]);

  const activeCategoriesCount = (categoriesRes.data ?? []).filter((c) => c.is_active).length;
  const totalCategoriesCount = (categoriesRes.data ?? []).length;
  const openTicketsCount = (ticketsRes.data ?? []).filter(
    (t) => t.status === 'open' || t.status === 'in_progress'
  ).length;
  const totalTicketsCount = (ticketsRes.data ?? []).length;
  const ratings = ratingsRes.data ?? [];
  const totalRatingsCount = ratings.length;
  const avgRating =
    totalRatingsCount > 0
      ? Number((ratings.reduce((sum, r) => sum + Number(r.stars || 0), 0) / totalRatingsCount).toFixed(1))
      : 0;
  const totalUsersCount = (profilesRes.data ?? []).filter((p) => p.role !== 'admin').length;

  return {
    activeCategoriesCount,
    totalCategoriesCount,
    openTicketsCount,
    totalTicketsCount,
    totalRatingsCount,
    avgRating,
    activityCount: activityRes.count ?? 0,
    pendingMechanicsCount: pendingMechRes.count ?? 0,
    totalUsersCount,
  };
}

export function formatCnic(raw: string | null | undefined): string {
  if (!raw) return 'Not provided';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 13) {
    return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
  }
  return raw;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const diffSec = Math.floor((Date.now() - then) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function csvEscape(value: unknown): string {
  const str = value == null ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): Promise<{ ok: boolean; message: string }> {
  try {
    const csv = [
      headers.map(csvEscape).join(','),
      ...rows.map((row) => row.map(csvEscape).join(',')),
    ].join('\n');

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return { ok: true, message: `Downloaded ${filename} (${rows.length} rows).` };
    }

    await Share.share({
      title: filename,
      message: csv,
    });
    return { ok: true, message: `Prepared ${rows.length} rows for sharing.` };
  } catch (err: any) {
    return { ok: false, message: err?.message ?? 'Could not export CSV.' };
  }
}
