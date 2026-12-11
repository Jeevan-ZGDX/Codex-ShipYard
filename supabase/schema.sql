-- Supabase PostgreSQL schema matching FastAPI / Alembic models.
-- Financial ledger_events remain append-only; last-write-wins is limited to store/customer metadata.
create extension if not exists pgcrypto;

create table if not exists public.stores (
  id varchar(36) primary key,
  owner_user_id varchar(36) not null,
  name varchar(160) not null,
  preferred_language varchar(2) not null default 'ta' check (preferred_language in ('ta', 'en')),
  created_at timestamptz not null default now()
);
create index if not exists ix_stores_owner_user_id on public.stores(owner_user_id);

create table if not exists public.customers (
  id varchar(36) primary key,
  store_id varchar(36) not null,
  name varchar(120) not null,
  phone varchar(30),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ix_customers_store_id on public.customers(store_id);

create table if not exists public.ledger_events (
  id varchar(36) primary key,
  store_id varchar(36) not null,
  customer_id varchar(36) not null,
  type varchar(16) not null check (type in ('CREDIT', 'PAYMENT')),
  amount_minor bigint not null check (amount_minor > 0),
  note text,
  occurred_at timestamptz not null,
  device_id varchar(36) not null,
  received_at timestamptz not null default now(),
  server_seq integer not null unique
);
create index if not exists ix_ledger_events_store_id on public.ledger_events(store_id);
create index if not exists ix_ledger_events_customer_id on public.ledger_events(customer_id);
create index if not exists ix_ledger_events_server_seq on public.ledger_events(server_seq);

create table if not exists public.sync_cursors (
  id integer primary key default 1,
  next_seq integer not null default 1
);

create table if not exists public.sync_mutations (
  id varchar(36) primary key,
  store_id varchar(36) not null,
  payload_hash varchar(64) not null,
  mutation_type varchar(40) not null,
  created_at timestamptz not null default now(),
  constraint uq_sync_mutation_store_id unique (id, store_id)
);
create index if not exists ix_sync_mutations_store_id on public.sync_mutations(store_id);

create table if not exists public.products (
  id varchar(36) primary key,
  store_id varchar(36) not null,
  name varchar(120) not null,
  tamil_name varchar(120),
  category varchar(80) not null,
  unit varchar(16) not null,
  selling_price_minor bigint not null,
  cost_price_minor bigint not null,
  stock_threshold integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ix_products_store_id on public.products(store_id);

create table if not exists public.stock_movements (
  id varchar(36) primary key,
  store_id varchar(36) not null,
  product_id varchar(36) not null,
  type varchar(16) not null,
  quantity integer not null,
  unit varchar(16) not null,
  note text,
  occurred_at timestamptz not null,
  device_id varchar(36) not null
);
create index if not exists ix_stock_movements_store_id on public.stock_movements(store_id);
create index if not exists ix_stock_movements_product_id on public.stock_movements(product_id);

create table if not exists public.bills (
  id varchar(36) primary key,
  store_id varchar(36) not null,
  customer_id varchar(36),
  lines jsonb not null,
  total_minor bigint not null,
  created_at timestamptz not null,
  device_id varchar(36) not null
);
create index if not exists ix_bills_store_id on public.bills(store_id);

alter table public.stores enable row level security;
alter table public.customers enable row level security;
alter table public.ledger_events enable row level security;
alter table public.sync_cursors enable row level security;
alter table public.sync_mutations enable row level security;
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.bills enable row level security;

create policy "store owners access own stores" on public.stores
  for all using (owner_user_id = auth.uid()::text) with check (owner_user_id = auth.uid()::text);
create policy "store owners access own customers" on public.customers
  for all using (store_id in (select id from public.stores where owner_user_id = auth.uid()::text))
  with check (store_id in (select id from public.stores where owner_user_id = auth.uid()::text));
create policy "store owners access own ledger_events" on public.ledger_events
  for all using (store_id in (select id from public.stores where owner_user_id = auth.uid()::text))
  with check (store_id in (select id from public.stores where owner_user_id = auth.uid()::text));
create policy "store owners access own products" on public.products
  for all using (store_id in (select id from public.stores where owner_user_id = auth.uid()::text))
  with check (store_id in (select id from public.stores where owner_user_id = auth.uid()::text));
create policy "store owners access own stock_movements" on public.stock_movements
  for all using (store_id in (select id from public.stores where owner_user_id = auth.uid()::text))
  with check (store_id in (select id from public.stores where owner_user_id = auth.uid()::text));
create policy "store owners access own bills" on public.bills
  for all using (store_id in (select id from public.stores where owner_user_id = auth.uid()::text))
  with check (store_id in (select id from public.stores where owner_user_id = auth.uid()::text));
