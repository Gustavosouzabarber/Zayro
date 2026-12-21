-- ZAYRO: allow platform administrators to manage subscriptions
grant select, insert, update, delete on public.subscriptions to authenticated;

drop policy if exists "Platform admins insert subscriptions" on public.subscriptions;
drop policy if exists "Platform admins update subscriptions" on public.subscriptions;
drop policy if exists "Platform admins delete subscriptions" on public.subscriptions;

create policy "Platform admins insert subscriptions"
on public.subscriptions for insert to authenticated
with check ((select private.is_platform_admin()));

create policy "Platform admins update subscriptions"
on public.subscriptions for update to authenticated
using ((select private.is_platform_admin()))
with check ((select private.is_platform_admin()));

create policy "Platform admins delete subscriptions"
on public.subscriptions for delete to authenticated
using ((select private.is_platform_admin()));
