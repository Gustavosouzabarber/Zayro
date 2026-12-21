-- ZAYRO: weekly business hours and shop timezone
alter table public.barbershops
  add column if not exists timezone text not null default 'America/Sao_Paulo';

create table if not exists public.business_hours (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.barbershops(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  is_closed boolean not null default false,
  opens_at time,
  closes_at time,
  slot_interval_minutes integer not null default 30 check (slot_interval_minutes between 5 and 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_hours_day_unique unique (shop_id, weekday),
  constraint business_hours_valid_range check (
    (is_closed and opens_at is null and closes_at is null) or
    (not is_closed and opens_at is not null and closes_at is not null and closes_at > opens_at)
  )
);

alter table public.business_hours enable row level security;
revoke all on public.business_hours from anon;
revoke all on public.business_hours from authenticated;
grant select, insert, update, delete on public.business_hours to authenticated;
drop policy if exists "Members can manage business hours" on public.business_hours;
create policy "Members can manage business hours" on public.business_hours
for all to authenticated
using (private.is_shop_member(shop_id))
with check (private.is_shop_member(shop_id));
create index if not exists business_hours_shop_weekday_idx
  on public.business_hours(shop_id, weekday);

grant select, update on public.barbershops to authenticated;
drop policy if exists "Owners can update shop settings" on public.barbershops;
create policy "Owners can update shop settings" on public.barbershops
for update to authenticated
using (private.is_shop_owner(id))
with check (private.is_shop_owner(id));
