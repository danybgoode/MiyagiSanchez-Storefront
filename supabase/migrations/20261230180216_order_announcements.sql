-- One row per sale that has been announced (buyer + seller messages, winning offer closed, referral reward).
--
-- The primary key IS the once-only rule: a provider retries its notice, and the reconcile job can race a late one,
-- so whoever inserts first announces and everyone else finds the row. This used to ride on inserting a copy of the
-- order into `marketplace_orders`, and that insert always failed (a Medusa id in a uuid column), so every
-- Mercado Pago marketplace sale looked "already announced" and nobody was told.
create table if not exists public.order_announcements (
  medusa_order_id text primary key,
  provider text not null check (provider in ('stripe', 'mercadopago')),
  via text not null check (via in ('webhook', 'reconcile')),
  created_at timestamptz not null default now()
);

alter table public.order_announcements enable row level security;
revoke all on public.order_announcements from public, anon, authenticated;
grant select, insert on public.order_announcements to service_role;
