-- ZAYRO Fase A: paywall, webhook Kiwify e vínculo pós-compra.
--
-- Desenho:
-- - billing_events: log de todos os webhooks recebidos, com chave de
--   idempotência única (order_id + webhook_event_type, conforme docs Kiwify).
-- - billing_entitlements: direito de acesso do comprador, identificado pelo
--   e-mail da compra. O webhook grava aqui mesmo se o comprador ainda não
--   tiver conta/barbearia. Quando ele se cadastra com o MESMO e-mail e cria
--   a barbearia, claim_billing_entitlement() vincula e espelha em
--   subscriptions.
-- - subscriptions ganha provider_subscription_id / provider_customer_email /
--   cancel_at_period_end para o espelho do gateway.
-- - zayro_shop_access(shop_id): decisão do paywall no banco, espelho de
--   src/lib/billing.ts (ACCESS_RULES). Admin global nunca é bloqueado.
--
-- Nada é apagado; tudo é idempotente (if not exists / drop policy if exists):
-- rodar esta migration duas vezes não quebra nem duplica dados.
--
-- Reconciliada em 2026-12-30 com o schema REAL de produção (inspeção no
-- painel): subscriptions e shop_members usam shop_id; plans usa active
-- (sem coluna de limite de membros); preços de venda confirmados por
-- Gustavo: 49,90/99,90/179,90, limites 1/5/15 profissionais. Em produção
-- plans ainda está 39,90/79,90/129,90 — o update abaixo corrige.
-- subscriptions já tem provider, provider_customer_id,
-- provider_subscription_id, current_period_start/end, cancel_at_period_end,
-- trial_ends_at e updated_at — os "add column if not exists" abaixo são
-- no-op para essas e só criam provider_customer_email.
--
-- Por que billing_events nova em vez de reutilizar payment_events:
-- payment_events é o log do webhook antigo (provider, provider_event_id,
-- event_type, payload, processed_at) e já tem 1 linha. Ela não tem status
-- de processamento (received/processed/failed/pending_link), error,
-- customer_email nem chave de idempotência order_id+evento; estendê-la
-- exigiria alterar constraints desconhecidas e misturar dois contratos.
-- billing_events nasce com o contrato novo e payment_events fica intacta
-- como histórico. Nada é perdido.

-- ---------------------------------------------------------------------------
-- subscriptions: colunas do gateway
-- ---------------------------------------------------------------------------
alter table public.subscriptions
  add column if not exists provider_subscription_id text,
  add column if not exists provider_customer_email text,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists current_period_start timestamptz,
  add column if not exists updated_at timestamptz not null default now();

-- Sem predicado parcial: NULLs não colidem em índice único no Postgres, e o
-- upsert do webhook (PostgREST) consegue usar este índice como alvo.
create unique index if not exists subscriptions_provider_sub_uidx
  on public.subscriptions (provider, provider_subscription_id);

create index if not exists subscriptions_shop_status_idx
  on public.subscriptions (shop_id, status);

-- Membros da barbearia podem LER a própria assinatura (paywall no cliente).
-- Escrita continua só do admin global (policies existentes) e do service_role.
grant select on public.subscriptions to authenticated;
drop policy if exists "Members can view own subscriptions" on public.subscriptions;
create policy "Members can view own subscriptions"
on public.subscriptions for select to authenticated
using (private.is_shop_member(shop_id));

-- ---------------------------------------------------------------------------
-- billing_entitlements: compra aguardando/confirmando vínculo com a conta
-- ---------------------------------------------------------------------------
create table if not exists public.billing_entitlements (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'kiwify',
  provider_subscription_id text not null,
  customer_email text not null,
  customer_name text,
  plan_id uuid references public.plans(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending','active','trialing','past_due','cancelled')),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  last_order_id text,
  user_id uuid references auth.users(id) on delete set null,
  shop_id uuid references public.barbershops(id) on delete set null,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billing_entitlements_provider_sub_unique
    unique (provider, provider_subscription_id)
);

create index if not exists billing_entitlements_email_idx
  on public.billing_entitlements (lower(customer_email));
create index if not exists billing_entitlements_shop_idx
  on public.billing_entitlements (shop_id) where shop_id is not null;

alter table public.billing_entitlements enable row level security;
revoke all on public.billing_entitlements from anon, authenticated;
grant all on public.billing_entitlements to service_role;
grant select on public.billing_entitlements to authenticated;
drop policy if exists "Platform admins view entitlements" on public.billing_entitlements;
create policy "Platform admins view entitlements"
on public.billing_entitlements for select to authenticated
using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- billing_events: log + idempotência dos webhooks
-- ---------------------------------------------------------------------------
create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'kiwify',
  idempotency_key text not null unique,
  event_type text,
  order_id text,
  provider_subscription_id text,
  customer_email text,
  status text not null default 'received'
    check (status in ('received','processed','ignored','failed','pending_link')),
  error text,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists billing_events_created_idx
  on public.billing_events (created_at desc);
create index if not exists billing_events_status_idx
  on public.billing_events (status) where status in ('failed','pending_link');

alter table public.billing_events enable row level security;
revoke all on public.billing_events from anon, authenticated;
grant all on public.billing_events to service_role;
grant select on public.billing_events to authenticated;
drop policy if exists "Platform admins view billing events" on public.billing_events;
create policy "Platform admins view billing events"
on public.billing_events for select to authenticated
using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- Planos comerciais — preços/limites de venda confirmados por Gustavo em
-- 2026-12-30: Start 49,90/1 profissional, Pro 99,90/5, Business 179,90/15.
-- Em produção plans ainda está 39,90/79,90/129,90, então além de inserir
-- se faltar, atualiza os existentes para os valores confirmados.
-- Idempotente: rodar de novo reaplica os mesmos valores, sem apagar dados.
-- Colunas reais de plans: code, name, description, price_monthly,
-- max_barbers, features, active, display_order, kiwify_*.
-- ---------------------------------------------------------------------------
insert into public.plans (code, name, description, price_monthly, max_barbers, active, display_order, kiwify_checkout_url)
select 'start', 'Start', 'Plano para quem está começando', 49.90, 1, true, 1, 'https://pay.kiwify.com.br/Vlouteb'
where not exists (select 1 from public.plans where code = 'start');

insert into public.plans (code, name, description, price_monthly, max_barbers, active, display_order, kiwify_checkout_url)
select 'pro', 'Pro', 'Plano para barbearias em crescimento', 99.90, 5, true, 2, 'https://pay.kiwify.com.br/vbjvXPU'
where not exists (select 1 from public.plans where code = 'pro');

insert into public.plans (code, name, description, price_monthly, max_barbers, active, display_order, kiwify_checkout_url)
select 'business', 'Business', 'Plano para redes e operações maiores', 179.90, 15, true, 3, 'https://pay.kiwify.com.br/akNJX6F'
where not exists (select 1 from public.plans where code = 'business');

update public.plans set price_monthly = 49.90, max_barbers = 1, active = true,
  kiwify_checkout_url = 'https://pay.kiwify.com.br/Vlouteb', updated_at = now()
where code = 'start';

update public.plans set price_monthly = 99.90, max_barbers = 5, active = true,
  kiwify_checkout_url = 'https://pay.kiwify.com.br/vbjvXPU', updated_at = now()
where code = 'pro';

update public.plans set price_monthly = 179.90, max_barbers = 15, active = true,
  kiwify_checkout_url = 'https://pay.kiwify.com.br/akNJX6F', updated_at = now()
where code = 'business';

-- ---------------------------------------------------------------------------
-- Vínculo pós-compra: comprador logado reivindica a compra pelo e-mail.
-- Segurança: exige sessão autenticada, e-mail confirmado no Auth igual ao
-- e-mail da compra, e o chamador ser dono/membro da barbearia informada.
-- ---------------------------------------------------------------------------
create or replace function public.claim_billing_entitlement(p_shop_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_entitlement public.billing_entitlements%rowtype;
  v_subscription_id uuid;
begin
  if v_user_id is null then
    return jsonb_build_object('claimed', false, 'reason', 'not_authenticated');
  end if;

  if not private.is_shop_member(p_shop_id) then
    return jsonb_build_object('claimed', false, 'reason', 'not_shop_member');
  end if;

  select lower(email) into v_email
  from auth.users
  where id = v_user_id and email_confirmed_at is not null;

  if v_email is null then
    return jsonb_build_object('claimed', false, 'reason', 'email_not_confirmed');
  end if;

  -- Compra mais recente deste e-mail ainda sem barbearia (ou já desta).
  select * into v_entitlement
  from public.billing_entitlements
  where lower(customer_email) = v_email
    and (shop_id is null or shop_id = p_shop_id)
  order by updated_at desc
  limit 1;

  if not found then
    return jsonb_build_object('claimed', false, 'reason', 'no_purchase_for_email');
  end if;

  update public.billing_entitlements
  set user_id = v_user_id,
      shop_id = p_shop_id,
      linked_at = coalesce(linked_at, now()),
      updated_at = now()
  where id = v_entitlement.id;

  -- Espelha em subscriptions (uma linha por assinatura do gateway).
  insert into public.subscriptions (
    shop_id, plan_id, status, provider, provider_subscription_id,
    provider_customer_email, current_period_end, cancel_at_period_end, updated_at
  ) values (
    p_shop_id, v_entitlement.plan_id, v_entitlement.status, v_entitlement.provider,
    v_entitlement.provider_subscription_id, v_entitlement.customer_email,
    v_entitlement.current_period_end, v_entitlement.cancel_at_period_end, now()
  )
  on conflict (provider, provider_subscription_id)
  do update set
    shop_id = excluded.shop_id,
    plan_id = excluded.plan_id,
    status = excluded.status,
    provider_customer_email = excluded.provider_customer_email,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end,
    updated_at = now()
  returning id into v_subscription_id;

  return jsonb_build_object(
    'claimed', true,
    'status', v_entitlement.status,
    'current_period_end', v_entitlement.current_period_end,
    'subscription_id', v_subscription_id
  );
end;
$$;

revoke all on function public.claim_billing_entitlement(uuid) from public, anon;
grant execute on function public.claim_billing_entitlement(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Paywall no banco — espelho de src/lib/billing.ts (ACCESS_RULES).
-- trialDays = 0 (sem teste grátis por padrão) e pastDueGraceDays = 0.
-- Ao mudar a regra, mude nos dois lugares.
-- ---------------------------------------------------------------------------
create or replace function public.zayro_shop_access(p_shop_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sub record;
  v_reason text := 'no_subscription';
begin
  if auth.uid() is null then
    return jsonb_build_object('allowed', false, 'reason', 'not_authenticated');
  end if;

  if private.is_platform_admin() then
    return jsonb_build_object('allowed', true, 'reason', 'platform_admin');
  end if;

  if not private.is_shop_member(p_shop_id) then
    return jsonb_build_object('allowed', false, 'reason', 'not_shop_member');
  end if;

  for v_sub in
    select s.status, s.current_period_end, p.code as plan_code
    from public.subscriptions s
    left join public.plans p on p.id = s.plan_id
    where s.shop_id = p_shop_id
    order by s.updated_at desc nulls last, s.created_at desc
  loop
    if v_sub.status in ('active', 'trialing')
       and (v_sub.current_period_end is null or v_sub.current_period_end > now()) then
      return jsonb_build_object(
        'allowed', true,
        'reason', case when v_sub.status = 'trialing' then 'trial' else 'active_subscription' end,
        'status', v_sub.status,
        'plan_code', v_sub.plan_code,
        'current_period_end', v_sub.current_period_end
      );
    end if;

    if v_sub.status in ('cancelled', 'canceled')
       and v_sub.current_period_end is not null
       and v_sub.current_period_end > now() then
      return jsonb_build_object(
        'allowed', true,
        'reason', 'paid_period_remaining',
        'status', v_sub.status,
        'plan_code', v_sub.plan_code,
        'current_period_end', v_sub.current_period_end
      );
    end if;

    -- Motivo de bloqueio mais informativo para a tela.
    if v_reason = 'no_subscription' then
      v_reason := case
        when v_sub.status = 'past_due' then 'subscription_past_due'
        when v_sub.status in ('cancelled', 'canceled') then 'subscription_cancelled'
        when v_sub.status in ('active', 'trialing') then 'subscription_expired'
        else 'subscription_incomplete'
      end;
    end if;
  end loop;

  return jsonb_build_object('allowed', false, 'reason', v_reason);
end;
$$;

revoke all on function public.zayro_shop_access(uuid) from public, anon;
grant execute on function public.zayro_shop_access(uuid) to authenticated;
