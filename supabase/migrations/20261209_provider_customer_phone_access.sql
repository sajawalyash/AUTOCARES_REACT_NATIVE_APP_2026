-- Ensure customer name, phone number, profile picture, location, and vehicle details
-- are always accessible to providers (mechanics) on pending and assigned requests.
-- Safe to re-run in the Supabase SQL Editor.

alter table public.service_requests
  add column if not exists customer_name text,
  add column if not exists customer_phone text,
  add column if not exists customer_address text;

-- Backfill customer_name and customer_phone on existing requests from customer profiles
update public.service_requests sr
set
  customer_name = coalesce(nullif(btrim(sr.customer_name), ''), p.full_name),
  customer_phone = coalesce(nullif(btrim(sr.customer_phone), ''), p.phone)
from public.profiles p
where sr.customer_id = p.id
  and (
    sr.customer_name is null
    or btrim(sr.customer_name) = ''
    or sr.customer_phone is null
    or btrim(sr.customer_phone) = ''
  );

-- Auto-populate customer_name and customer_phone from profiles if omitted during insert
create or replace function public.sync_service_request_customer_phone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_phone text;
begin
  select p.full_name, p.phone
  into v_full_name, v_phone
  from public.profiles p
  where p.id = new.customer_id;

  if new.customer_phone is null or btrim(new.customer_phone) = '' then
    new.customer_phone := v_phone;
  end if;
  if new.customer_name is null or btrim(new.customer_name) = '' then
    new.customer_name := v_full_name;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_service_request_customer_phone on public.service_requests;
create trigger trg_sync_service_request_customer_phone
  before insert on public.service_requests
  for each row
  execute function public.sync_service_request_customer_phone();

-- Allow approved/assigned mechanics to view customer profile (name, phone, avatar) & vehicle details
create or replace function public.can_mechanic_view_customer(p_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.service_requests sr
    where sr.customer_id = p_customer_id
      and (
        sr.mechanic_id = auth.uid()
        or (
          sr.status::text = 'pending'
          and (sr.mechanic_id is null or sr.mechanic_id = auth.uid())
          and exists (
            select 1 from public.mechanic_profiles mp
            where mp.user_id = auth.uid()
              and mp.verification_status::text = 'approved'
              and mp.is_available = true
          )
        )
      )
  );
$$;

create or replace function public.can_mechanic_view_vehicle(p_vehicle_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.service_requests sr
    where sr.vehicle_id = p_vehicle_id
      and (
        sr.mechanic_id = auth.uid()
        or (
          sr.status::text = 'pending'
          and (sr.mechanic_id is null or sr.mechanic_id = auth.uid())
          and exists (
            select 1 from public.mechanic_profiles mp
            where mp.user_id = auth.uid()
              and mp.verification_status::text = 'approved'
              and mp.is_available = true
          )
        )
      )
  );
$$;

drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select using (
  auth.uid() = id
  or public.is_admin()
  or role::text = 'mechanic'
  or public.can_mechanic_view_customer(id)
);

drop policy if exists "vehicles_mechanic_select" on public.vehicles;
create policy "vehicles_mechanic_select" on public.vehicles for select using (
  public.can_mechanic_view_vehicle(id)
);
