-- Additive migration: subscription billing fields on public.licenses
-- Supports perpetual ($300), monthly ($19/mo), and annual ($149/yr) plans
-- with 3 Mac activations and a 7-day grace window for failed payments / offline re-check.

alter table public.licenses
  add column if not exists plan_type text not null default 'perpetual',
  add column if not exists stripe_subscription_id text,
  add column if not exists subscription_status text,
  add column if not exists current_period_end timestamptz,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists grace_until timestamptz;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'licenses_plan_type_check'
       and conrelid = 'public.licenses'::regclass
  ) then
    alter table public.licenses
      add constraint licenses_plan_type_check
      check (plan_type in ('perpetual', 'subscription_monthly', 'subscription_annual'));
  end if;
end;
$$;

create unique index if not exists idx_licenses_stripe_subscription_id_unique
  on public.licenses (stripe_subscription_id)
  where stripe_subscription_id is not null;

create index if not exists idx_licenses_plan_type_status
  on public.licenses (plan_type, status);
