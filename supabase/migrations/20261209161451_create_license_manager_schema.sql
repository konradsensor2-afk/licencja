create schema if not exists licencje;
create table licencje.programs (
 id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique, description text,
 max_devices integer not null default 1 check(max_devices>0), installer_path text, is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table licencje.cd_keys (
 id uuid primary key default gen_random_uuid(), program_id uuid not null references licencje.programs(id) on delete restrict,
 key_hash text not null unique, key_hint text, duration_days integer check(duration_days is null or duration_days>0),
 max_devices_override integer check(max_devices_override is null or max_devices_override>0),
 status text not null default 'available' check(status in ('available','assigned','revoked','expired')),
 assigned_to uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(), expires_at timestamptz
);
create table licencje.licenses (
 id uuid primary key default gen_random_uuid(), program_id uuid not null references licencje.programs(id) on delete restrict,
 user_id uuid references auth.users(id) on delete set null, cd_key_id uuid unique references licencje.cd_keys(id) on delete set null,
 source text not null check(source in ('cd_key','subscription','admin')),
 status text not null default 'pending' check(status in ('pending','active','expired','revoked','suspended')),
 starts_at timestamptz, expires_at timestamptz, max_devices integer not null default 1 check(max_devices>0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table licencje.subscriptions (
 id uuid primary key default gen_random_uuid(), program_id uuid not null references licencje.programs(id) on delete restrict,
 user_id uuid references auth.users(id) on delete set null, license_id uuid references licencje.licenses(id) on delete set null,
 stripe_customer_id text, stripe_subscription_id text unique, stripe_price_id text,
 status text not null default 'incomplete' check(status in ('incomplete','trialing','active','past_due','canceled','unpaid','incomplete_expired','paused')),
 current_period_start timestamptz, current_period_end timestamptz, cancel_at_period_end boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table licencje.devices (
 id uuid primary key default gen_random_uuid(), license_id uuid not null references licencje.licenses(id) on delete cascade,
 device_fingerprint_hash text not null, device_name text, first_activated_at timestamptz not null default now(),
 last_seen_at timestamptz not null default now(), deactivated_at timestamptz, unique(license_id,device_fingerprint_hash)
);
create table licencje.payments (
 id uuid primary key default gen_random_uuid(), subscription_id uuid references licencje.subscriptions(id) on delete set null,
 user_id uuid references auth.users(id) on delete set null, stripe_payment_intent_id text unique, stripe_invoice_id text unique,
 amount_minor bigint check(amount_minor is null or amount_minor>=0), currency text,
 status text not null default 'pending' check(status in ('pending','succeeded','failed','refunded')),
 paid_at timestamptz, created_at timestamptz not null default now()
);
create table licencje.activation_logs (
 id bigint generated always as identity primary key, program_id uuid references licencje.programs(id) on delete set null,
 license_id uuid references licencje.licenses(id) on delete set null, device_fingerprint_hash text,
 event_type text not null, success boolean not null default false, details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index licenses_user_program_idx on licencje.licenses(user_id,program_id);
create index licenses_status_expiry_idx on licencje.licenses(status,expires_at);
create index devices_license_active_idx on licencje.devices(license_id) where deactivated_at is null;
create index subscriptions_status_idx on licencje.subscriptions(status);
create index activation_logs_created_idx on licencje.activation_logs(created_at desc);
alter table licencje.programs enable row level security;
alter table licencje.cd_keys enable row level security;
alter table licencje.licenses enable row level security;
alter table licencje.subscriptions enable row level security;
alter table licencje.devices enable row level security;
alter table licencje.payments enable row level security;
alter table licencje.activation_logs enable row level security;
revoke all on schema licencje from public,anon,authenticated;
revoke all on all tables in schema licencje from public,anon,authenticated;