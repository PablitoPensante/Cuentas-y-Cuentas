create extension if not exists pgcrypto;
create type public.transaction_kind as enum ('income', 'expense');
create type public.account_kind as enum ('bank', 'cash', 'pocket');
create type public.app_role as enum ('owner', 'member');
create type public.goal_kind as enum ('installment', 'savings');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null,
  role public.app_role not null default 'member',
  created_at timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, 'Usuario'), '@', 1)),
    coalesce((new.raw_app_meta_data ->> 'role')::public.app_role, 'member')
  );
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create function public.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'owner'
  );
$$;

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind public.account_kind not null default 'bank',
  opening_balance numeric(14,2) not null default 0,
  color text not null default '#0f6a52',
  icon text not null default 'wallet',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind public.transaction_kind not null,
  color text not null default '#87918d',
  icon text not null default 'expense',
  created_at timestamptz not null default now(),
  unique (user_id, kind, name)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete restrict,
  category_id uuid references public.categories(id) on delete set null,
  kind public.transaction_kind not null,
  amount numeric(14,2) not null check (amount > 0),
  occurred_on date not null default current_date,
  description text not null check (char_length(description) between 1 and 160),
  note text check (note is null or char_length(note) <= 500),
  source_import_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source_import_id)
);

create table public.excel_models (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  sheet_name text not null check (char_length(sheet_name) between 1 and 80),
  header_row integer not null default 1 check (header_row between 1 and 100),
  headers jsonb not null check (jsonb_typeof(headers) = 'array'),
  mapping jsonb not null check (jsonb_typeof(mapping) = 'object'),
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.financial_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind public.goal_kind not null,
  target_amount numeric(14,2) not null check (target_amount > 0),
  planned_amount numeric(14,2) not null default 0 check (planned_amount >= 0),
  color text not null default '#3ce28b',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, kind, name)
);

create table public.goal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null references public.financial_goals(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  occurred_on date not null default current_date,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);

create index transactions_user_date_idx on public.transactions (user_id, occurred_on desc);
create index transactions_account_idx on public.transactions (account_id);
create index transactions_category_idx on public.transactions (category_id);
create index goal_entries_goal_date_idx on public.goal_entries (goal_id, occurred_on desc);

create function public.set_updated_at()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger transactions_set_updated_at before update on public.transactions
for each row execute function public.set_updated_at();

alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.profiles enable row level security;
alter table public.excel_models enable row level security;
alter table public.financial_goals enable row level security;
alter table public.goal_entries enable row level security;

create policy "users read own profile" on public.profiles
for select to authenticated using ((select auth.uid()) = id);

create policy "users manage own accounts" on public.accounts
for all to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "users manage own categories" on public.categories
for all to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "users manage own transactions" on public.transactions
for all to authenticated using (
  (select auth.uid()) = user_id
  and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid()))
) with check (
  (select auth.uid()) = user_id
  and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid()))
  and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = (select auth.uid()) and c.kind = kind))
);

create policy "authenticated users read active excel model" on public.excel_models
for select to authenticated using (is_active = true);

create policy "owner manages excel models" on public.excel_models
for all to authenticated using ((select public.is_owner()))
with check ((select public.is_owner()));

create policy "users manage own financial goals" on public.financial_goals
for all to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "users manage own goal entries" on public.goal_entries
for all to authenticated using (
  (select auth.uid()) = user_id
  and exists (select 1 from public.financial_goals g where g.id = goal_id and g.user_id = (select auth.uid()))
) with check (
  (select auth.uid()) = user_id
  and exists (select 1 from public.financial_goals g where g.id = goal_id and g.user_id = (select auth.uid()))
);

revoke all on public.accounts, public.categories, public.transactions, public.profiles, public.excel_models, public.financial_goals, public.goal_entries from anon;
grant select, insert, update, delete on public.accounts, public.categories, public.transactions, public.financial_goals, public.goal_entries to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.excel_models to authenticated;
