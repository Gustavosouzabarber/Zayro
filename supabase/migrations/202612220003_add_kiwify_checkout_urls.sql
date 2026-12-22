alter table public.plans
  add column if not exists kiwify_checkout_url text;

update public.plans
set kiwify_checkout_url = case code
  when 'start' then 'https://pay.kiwify.com.br/Vlouteb'
  when 'pro' then 'https://pay.kiwify.com.br/vbjvXPU'
  when 'business' then 'https://pay.kiwify.com.br/akNJX6F'
  else kiwify_checkout_url
end,
updated_at = now()
where code in ('start', 'pro', 'business');
