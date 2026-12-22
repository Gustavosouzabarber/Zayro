-- Add Kiwify as an allowed subscription provider.
alter table public.subscriptions
  drop constraint if exists subscriptions_provider_check;

alter table public.subscriptions
  add constraint subscriptions_provider_check
  check (
    provider is null
    or provider = any (
      array['mercado_pago', 'stripe', 'pagarme', 'kiwify', 'manual']::text[]
    )
  );
