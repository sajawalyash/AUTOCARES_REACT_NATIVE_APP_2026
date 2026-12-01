-- Migration: 20261201_obd_scan_history.sql
-- Stores OBD-II vehicle diagnostic scan history for authenticated AutoCares users.
-- Safe to re-run in the Supabase SQL Editor.

create table if not exists public.obd_scan_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  adapter_name text,
  scanned_at timestamptz not null default now(),
  trouble_codes jsonb not null default '[]'::jsonb,
  readings jsonb not null default '[]'::jsonb,
  diagnostic_summary text not null,
  overall_status text,
  mil_on boolean,
  created_at timestamptz not null default now()
);

create index if not exists idx_obd_scan_history_user_time
  on public.obd_scan_history (user_id, scanned_at desc);

create index if not exists idx_obd_scan_history_vehicle_time
  on public.obd_scan_history (vehicle_id, scanned_at desc);

alter table public.obd_scan_history enable row level security;

drop policy if exists "obd_scan_history_select_own" on public.obd_scan_history;
create policy "obd_scan_history_select_own"
  on public.obd_scan_history
  for select
  using (auth.uid() = user_id);

drop policy if exists "obd_scan_history_insert_own" on public.obd_scan_history;
create policy "obd_scan_history_insert_own"
  on public.obd_scan_history
  for insert
  with check (
    auth.uid() = user_id
    and (
      vehicle_id is null
      or exists (
        select 1
        from public.vehicles v
        where v.id = vehicle_id and v.customer_id = auth.uid()
      )
    )
  );

drop policy if exists "obd_scan_history_delete_own" on public.obd_scan_history;
create policy "obd_scan_history_delete_own"
  on public.obd_scan_history
  for delete
  using (auth.uid() = user_id);
