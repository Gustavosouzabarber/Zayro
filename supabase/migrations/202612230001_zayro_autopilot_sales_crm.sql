-- ZAYRO AUTOPILOT: CRM, consent-aware lead capture, campaign/content planning and job queue.
create table if not exists public.sales_leads (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(business_name) between 2 and 120),
  contact_name text,
  email text,
  phone text,
  city text,
  source text not null default 'website',
  status text not null default 'new'
    check (status in ('new','qualified','contacted','demo','trial','customer','lost','do_not_contact')),
  preferred_channel text check (preferred_channel is null or preferred_channel in ('email','whatsapp','instagram')),
  marketing_consent boolean not null default false,
  consent_at timestamptz,
  consent_source text,
  utm jsonb not null default '{}'::jsonb,
  notes text,
  last_contact_at timestamptz,
  next_action_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_leads_contact_required check (
    (email is not null and char_length(email) <= 254) or
    (phone is not null and char_length(phone) between 8 and 30)
  )
);

create index if not exists sales_leads_status_created_idx on public.sales_leads(status, created_at desc);
create index if not exists sales_leads_next_action_idx on public.sales_leads(next_action_at) where next_action_at is not null;
create index if not exists sales_leads_email_idx on public.sales_leads(lower(email)) where email is not null;
create index if not exists sales_leads_phone_idx on public.sales_leads(phone) where phone is not null;

create table if not exists public.sales_interactions (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.sales_leads(id) on delete cascade,
  direction text not null check (direction in ('inbound','outbound','system')),
  channel text not null check (channel in ('web','email','whatsapp','instagram','system')),
  event_type text not null default 'message',
  body text,
  provider_message_id text,
  status text not null default 'logged' check (status in ('queued','sent','delivered','read','failed','logged')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists sales_interactions_lead_created_idx on public.sales_interactions(lead_id, created_at desc);
create unique index if not exists sales_interactions_provider_message_uidx on public.sales_interactions(provider_message_id) where provider_message_id is not null;

create table if not exists public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 140),
  channel text not null check (channel in ('instagram','pinterest','email','whatsapp','organic')),
  status text not null default 'draft' check (status in ('draft','scheduled','running','paused','completed')),
  audience jsonb not null default '{}'::jsonb,
  content jsonb not null default '{}'::jsonb,
  scheduled_for timestamptz,
  metrics jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.content_queue (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.marketing_campaigns(id) on delete set null,
  platform text not null check (platform in ('instagram','pinterest','facebook','linkedin')),
  format text not null default 'post',
  caption text not null,
  media_url text,
  publish_at timestamptz,
  status text not null default 'draft' check (status in ('draft','approved','scheduled','published','failed')),
  external_post_id text,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_queue_schedule_idx on public.content_queue(status, publish_at);

create table if not exists public.sales_automation_jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','running','completed','failed','cancelled')),
  idempotency_key text unique,
  run_after timestamptz not null default now(),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  locked_at timestamptz,
  completed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sales_jobs_pending_idx on public.sales_automation_jobs(run_after, created_at) where status = 'pending';

create table if not exists public.sales_lead_rate_limits (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists sales_lead_rate_limits_ip_created_idx on public.sales_lead_rate_limits(ip_hash, created_at desc);

alter table public.sales_leads enable row level security;
alter table public.sales_interactions enable row level security;
alter table public.marketing_campaigns enable row level security;
alter table public.content_queue enable row level security;
alter table public.sales_automation_jobs enable row level security;
alter table public.sales_lead_rate_limits enable row level security;

revoke all on public.sales_leads, public.sales_interactions, public.marketing_campaigns,
  public.content_queue, public.sales_automation_jobs, public.sales_lead_rate_limits
  from anon, authenticated;
grant all on public.sales_leads, public.sales_interactions, public.marketing_campaigns,
  public.content_queue, public.sales_automation_jobs, public.sales_lead_rate_limits
  to service_role;
grant usage, select on sequence public.sales_lead_rate_limits_id_seq to service_role;
