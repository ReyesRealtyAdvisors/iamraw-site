-- IAM Raw 1.0.0 Credits Proxy — Supabase Postgres Migration
-- Implements IMRAW_CREDITS_PROXY_DESIGN.md:
--   - public.licenses
--   - public.license_activations
--   - public.credit_accounts (integer micro-credits: 1,000,000 micro-USD = $1.00 USD)
--   - public.credits_ledger (immutable append-only ledger with idempotency_key)
--   - public.settle_ai_charge(...) atomic deduction RPC (prevents overdraft races)
--   - public.apply_credit_ledger_entry(...) atomic idempotent top-up / refund / bonus RPC
--   - Strict RLS enabled on all tables (service-role only)

create extension if not exists pgcrypto;

-- 1. Commercial software licenses (synced from Stripe / LemonSqueezy / studio)
create table if not exists public.licenses (
  id uuid primary key default gen_random_uuid(),
  license_key_hash text unique not null,          -- SHA-256 hex of license key
  provider text not null check (provider in ('lemonsqueezy', 'stripe', 'studio')),
  provider_license_id text unique,
  customer_email text not null,
  status text not null default 'active' check (status in ('active', 'revoked', 'refunded', 'expired')),
  max_activations integer not null default 3 check (max_activations > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_licenses_customer_email
  on public.licenses (lower(customer_email));

-- 2. Activated Mac instances & bearer device tokens (for IAM Raw Credits auth)
create table if not exists public.license_activations (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.licenses(id) on delete cascade,
  instance_name text not null,
  device_token_hash text unique not null,         -- SHA-256 hex of opaque bearer token in macOS Keychain
  activated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists idx_license_activations_license_active
  on public.license_activations (license_id)
  where revoked_at is null;

-- 3. Credit wallet (integer micro-credits: 1,000,000 micro-credits = $1.00 USD)
create table if not exists public.credit_accounts (
  license_id uuid primary key references public.licenses(id) on delete cascade,
  balance_micro_usd bigint not null default 0 check (balance_micro_usd >= 0),
  lifetime_purchased_micro_usd bigint not null default 0 check (lifetime_purchased_micro_usd >= 0),
  lifetime_spent_micro_usd bigint not null default 0 check (lifetime_spent_micro_usd >= 0),
  updated_at timestamptz not null default now()
);

-- 4. Immutable append-only credits ledger (audit trail + idempotency)
create table if not exists public.credits_ledger (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.licenses(id) on delete cascade,
  delta_micro_usd bigint not null,                -- positive = top-up/bonus, negative = AI usage charge/refund
  kind text not null check (kind in ('topup', 'ai_chat', 'ai_image', 'refund', 'promo')),
  idempotency_key text unique not null,           -- prevents double-charge or double-credit on webhook retry
  upstream_model text,
  upstream_cost_micro_usd bigint,                 -- raw upstream cost in micro-USD
  margin_multiplier numeric(4,2),                 -- e.g. 2.50
  prompt_tokens integer,
  completion_tokens integer,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_credits_ledger_license_created
  on public.credits_ledger (license_id, created_at desc);

-- 5. Atomic credit reservation & settlement RPC (prevents race-condition overdrafts)
create or replace function public.settle_ai_charge(
  p_license_id uuid,
  p_idempotency_key text,
  p_charge_micro_usd bigint,
  p_upstream_cost_micro_usd bigint,
  p_margin numeric,
  p_kind text,
  p_model text,
  p_prompt_tokens integer,
  p_completion_tokens integer
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_balance bigint;
begin
  if p_charge_micro_usd <= 0 then
    raise exception 'INVALID_CHARGE_AMOUNT';
  end if;

  -- Idempotent replay check
  if exists (select 1 from public.credits_ledger where idempotency_key = p_idempotency_key) then
    select balance_micro_usd into v_new_balance
      from public.credit_accounts
     where license_id = p_license_id;
    return coalesce(v_new_balance, 0);
  end if;

  update public.credit_accounts
     set balance_micro_usd = balance_micro_usd - p_charge_micro_usd,
         lifetime_spent_micro_usd = lifetime_spent_micro_usd + p_charge_micro_usd,
         updated_at = now()
   where license_id = p_license_id
     and balance_micro_usd >= p_charge_micro_usd
  returning balance_micro_usd into v_new_balance;

  if v_new_balance is null then
    raise exception 'INSUFFICIENT_CREDITS';
  end if;

  insert into public.credits_ledger (
    license_id, delta_micro_usd, kind, idempotency_key,
    upstream_model, upstream_cost_micro_usd, margin_multiplier,
    prompt_tokens, completion_tokens
  ) values (
    p_license_id, -p_charge_micro_usd, p_kind, p_idempotency_key,
    p_model, p_upstream_cost_micro_usd, p_margin,
    p_prompt_tokens, p_completion_tokens
  );

  return v_new_balance;
end;
$$;

-- 6. Atomic idempotent credit top-up / promo / refund clawback RPC
create or replace function public.apply_credit_ledger_entry(
  p_license_id uuid,
  p_idempotency_key text,
  p_delta_micro_usd bigint,
  p_kind text,
  p_metadata jsonb default '{}'::jsonb
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_balance bigint;
  v_applied_delta bigint;
begin
  if p_kind not in ('topup', 'refund', 'promo') then
    raise exception 'INVALID_LEDGER_KIND';
  end if;

  -- Ensure wallet row exists
  insert into public.credit_accounts (license_id, balance_micro_usd)
  values (p_license_id, 0)
  on conflict (license_id) do nothing;

  -- Idempotent replay check (safe for retried Stripe/LemonSqueezy webhooks)
  if exists (select 1 from public.credits_ledger where idempotency_key = p_idempotency_key) then
    select balance_micro_usd into v_new_balance
      from public.credit_accounts
     where license_id = p_license_id;
    return v_new_balance;
  end if;

  if p_delta_micro_usd >= 0 then
    v_applied_delta := p_delta_micro_usd;
    update public.credit_accounts
       set balance_micro_usd = balance_micro_usd + v_applied_delta,
           lifetime_purchased_micro_usd = lifetime_purchased_micro_usd +
             case when p_kind = 'topup' then v_applied_delta else 0 end,
           updated_at = now()
     where license_id = p_license_id
    returning balance_micro_usd into v_new_balance;
  else
    -- Clamp refund clawback so balance never goes negative
    select -least(balance_micro_usd, abs(p_delta_micro_usd))
      into v_applied_delta
      from public.credit_accounts
     where license_id = p_license_id
     for update;

    update public.credit_accounts
       set balance_micro_usd = balance_micro_usd + v_applied_delta,
           updated_at = now()
     where license_id = p_license_id
    returning balance_micro_usd into v_new_balance;
  end if;

  insert into public.credits_ledger (
    license_id, delta_micro_usd, kind, idempotency_key, metadata
  ) values (
    p_license_id, v_applied_delta, p_kind, p_idempotency_key, coalesce(p_metadata, '{}'::jsonb)
  );

  return v_new_balance;
end;
$$;

-- 7. Lock all tables behind RLS; only the Vercel service role key accesses them.
alter table public.licenses enable row level security;
alter table public.license_activations enable row level security;
alter table public.credit_accounts enable row level security;
alter table public.credits_ledger enable row level security;

revoke all on function public.settle_ai_charge(uuid, text, bigint, bigint, numeric, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.apply_credit_ledger_entry(uuid, text, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.settle_ai_charge(uuid, text, bigint, bigint, numeric, text, text, integer, integer) to service_role;
grant execute on function public.apply_credit_ledger_entry(uuid, text, bigint, text, jsonb) to service_role;
