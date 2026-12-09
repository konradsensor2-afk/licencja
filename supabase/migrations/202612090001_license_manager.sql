create extension if not exists pgcrypto;
create schema if not exists licencje;
create table if not exists licencje.programs (
 id uuid primary key default gen_random_uuid(), name text not null, product_code text unique not null,
 description text, installer_path text, device_limit integer not null default 1 check(device_limit > 0),
 created_at timestamptz not null default now()
);
create table if not exists licencje.cd_keys (
 id uuid primary key default gen_random_uuid(), program_id uuid not null references licencje.programs(id) on delete cascade,
 key_hash text unique not null, status text not null default 'active' check(status in ('active','revoked')),
 expires_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists licencje.licenses (
 id uuid primary key default gen_random_uuid(), cd_key_id uuid not null references licencje.cd_keys(id),
 status text not null default 'active' check(status in ('active','expired','revoked')),
 starts_at timestamptz not null default now(), expires_at timestamptz
);
create table if not exists licencje.devices (
 id uuid primary key default gen_random_uuid(), license_id uuid not null references licencje.licenses(id) on delete cascade,
 device_hash text not null, first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
 unique(license_id,device_hash)
);
create table if not exists licencje.subscriptions (
 id uuid primary key default gen_random_uuid(), license_id uuid not null references licencje.licenses(id),
 stripe_customer_id text, stripe_subscription_id text unique, status text not null default 'incomplete',
 current_period_end timestamptz
);
create table if not exists licencje.payments (
 id uuid primary key default gen_random_uuid(), subscription_id uuid references licencje.subscriptions(id),
 stripe_payment_intent_id text unique, amount_cents integer not null default 0, currency text not null default 'pln',
 status text not null, created_at timestamptz not null default now()
);
create table if not exists licencje.activation_logs (
 id uuid primary key default gen_random_uuid(), license_id uuid references licencje.licenses(id),
 device_hash text, outcome text not null, details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
alter table licencje.programs enable row level security;
alter table licencje.cd_keys enable row level security;
alter table licencje.licenses enable row level security;
alter table licencje.devices enable row level security;
alter table licencje.subscriptions enable row level security;
alter table licencje.payments enable row level security;
alter table licencje.activation_logs enable row level security;
-- No client policies by default: access is performed through trusted Edge Functions using service role.
