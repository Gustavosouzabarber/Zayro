-- Add covering indexes for foreign keys identified by the Supabase performance advisor.
create index if not exists appointments_shop_client_fk_idx on public.appointments (shop_id, client_id);
create index if not exists appointments_shop_service_fk_idx on public.appointments (shop_id, service_id);
create index if not exists cash_entries_created_by_fk_idx on public.cash_entries (created_by);
create index if not exists commissions_appointment_fk_idx on public.commissions (appointment_id);
create index if not exists commissions_barber_fk_idx on public.commissions (barber_id);
create index if not exists commissions_shop_barber_fk_idx on public.commissions (shop_id, barber_id);
create index if not exists platform_admins_created_by_fk_idx on public.platform_admins (created_by);
create index if not exists stock_movements_shop_item_fk_idx on public.stock_movements (shop_id, item_id);
create index if not exists stock_movements_created_by_fk_idx on public.stock_movements (created_by);
create index if not exists stock_movements_item_fk_idx on public.stock_movements (item_id);
