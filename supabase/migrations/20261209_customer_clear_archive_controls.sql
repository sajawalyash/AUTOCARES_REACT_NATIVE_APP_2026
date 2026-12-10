-- Migration: 20261209_customer_clear_archive_controls.sql
-- Adds safe customer archive/hide and soft-delete flags to public.service_requests
-- so customers can clear Active Requests and History entries without cancelling
-- ongoing mechanic assignments or deleting financial payment/rating records.
-- Safe to re-run in the Supabase SQL Editor.

do $$ begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'service_requests'
  ) then
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'service_requests'
        and column_name = 'customer_hidden_from_active'
    ) then
      alter table public.service_requests
        add column customer_hidden_from_active boolean not null default false;
    end if;

    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'service_requests'
        and column_name = 'customer_deleted_from_history'
    ) then
      alter table public.service_requests
        add column customer_deleted_from_history boolean not null default false;
    end if;
  end if;
end $$;

create index if not exists idx_service_requests_customer_visibility
  on public.service_requests (
    customer_id,
    customer_hidden_from_active,
    customer_deleted_from_history,
    created_at desc
  );

-- Ensure customers can delete only their own notifications (idempotent)
drop policy if exists "notifications_own" on public.notifications;
create policy "notifications_own" on public.notifications for all using (
  auth.uid() = user_id or public.is_admin()
) with check (auth.uid() = user_id or public.is_admin());

-- Ensure customers can update their own service_requests archive/history visibility flags (idempotent)
drop policy if exists "requests_update" on public.service_requests;
create policy "requests_update" on public.service_requests for update using (
  auth.uid() = customer_id
  or auth.uid() = mechanic_id
  or public.is_admin()
  or (
    status::text = 'pending'
    and exists (
      select 1 from public.mechanic_profiles mp
      where mp.user_id = auth.uid() and mp.verification_status::text = 'approved'
    )
  )
);
