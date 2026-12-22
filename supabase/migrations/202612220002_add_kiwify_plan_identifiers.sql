-- Kiwify identifiers are populated only after matching verified provider IDs to each ZAYRO plan.
alter table public.plans
  add column if not exists kiwify_product_id text,
  add column if not exists kiwify_plan_id text;

create unique index if not exists plans_kiwify_product_id_uidx
  on public.plans (kiwify_product_id)
  where kiwify_product_id is not null;

create unique index if not exists plans_kiwify_plan_id_uidx
  on public.plans (kiwify_plan_id)
  where kiwify_plan_id is not null;

comment on column public.plans.kiwify_product_id is
  'Kiwify Product.product_id; populated only after verified mapping.';
comment on column public.plans.kiwify_plan_id is
  'Kiwify Subscription.plan.id; populated only after verified mapping.';
