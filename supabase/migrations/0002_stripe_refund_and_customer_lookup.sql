-- Additive migration: store Stripe customer & payment_intent IDs on licenses
-- for reliable top-up lookup and charge.refunded reconciliation without relying on charge metadata.

alter table public.licenses
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_payment_intent_id text;

create index if not exists idx_licenses_stripe_customer_id
  on public.licenses (stripe_customer_id)
  where stripe_customer_id is not null;

create index if not exists idx_licenses_stripe_payment_intent_id
  on public.licenses (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

create index if not exists idx_credits_ledger_payment_intent
  on public.credits_ledger ((metadata->>'stripe_payment_intent_id'))
  where kind = 'topup';

create index if not exists idx_credits_ledger_session_id
  on public.credits_ledger ((metadata->>'stripe_session_id'))
  where kind = 'topup';
