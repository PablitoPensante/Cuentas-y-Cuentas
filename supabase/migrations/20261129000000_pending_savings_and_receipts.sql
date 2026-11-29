-- Scope: apply only the audited savings-adjustment and private-receipt migrations to an existing database.

-- Safe migration for databases created before savings adjustments existed.
alter table public.goal_entries
  drop constraint if exists goal_entries_amount_check;
alter table public.goal_entries
  add constraint goal_entries_amount_check check (amount <> 0);

drop policy if exists "users manage own goal entries" on public.goal_entries;
drop policy if exists "users read own goal entries" on public.goal_entries;
drop policy if exists "users add own positive goal entries" on public.goal_entries;

create policy "users read own goal entries" on public.goal_entries
for select to authenticated using (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.financial_goals g
    where g.id = goal_id and g.user_id = (select auth.uid())
  )
);

create policy "users add own positive goal entries" on public.goal_entries
for insert to authenticated with check (
  (select auth.uid()) = user_id
  and amount > 0
  and exists (
    select 1 from public.financial_goals g
    where g.id = goal_id and g.user_id = (select auth.uid())
  )
);

revoke update, delete on public.goal_entries from authenticated;
grant select, insert on public.goal_entries to authenticated;

create or replace function public.set_savings_goal_total(
  p_goal_id uuid,
  p_total numeric,
  p_occurred_on date default current_date
)
returns setof public.goal_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_current numeric(20,2);
  v_difference numeric(20,2);
  v_entry public.goal_entries%rowtype;
begin
  if v_user_id is null then
    raise exception 'No hay una sesión activa';
  end if;
  if p_total is null or p_total < 0 or p_total > 999999999999 or trunc(p_total) <> p_total then
    raise exception 'El total ahorrado debe ser un entero entre 0 y 999999999999';
  end if;

  perform 1
  from public.financial_goals
  where id = p_goal_id
    and user_id = v_user_id
    and kind = 'savings'
  for update;
  if not found then
    raise exception 'La meta de ahorro no existe o no pertenece al usuario';
  end if;

  select coalesce(sum(amount), 0)
  into v_current
  from public.goal_entries
  where goal_id = p_goal_id and user_id = v_user_id;

  v_difference := p_total - v_current;
  if v_difference = 0 then
    return;
  end if;
  if abs(v_difference) > 999999999999.99 then
    raise exception 'La diferencia supera el límite numérico permitido';
  end if;

  insert into public.goal_entries (user_id, goal_id, amount, occurred_on, note)
  values (
    v_user_id,
    p_goal_id,
    v_difference,
    coalesce(p_occurred_on, current_date),
    'Ajuste automático de ahorro: total anterior ' || v_current || ', nuevo total ' || p_total
  )
  returning * into v_entry;

  return next v_entry;
end;
$$;

revoke all on function public.set_savings_goal_total(uuid, numeric, date) from public, anon;
grant execute on function public.set_savings_goal_total(uuid, numeric, date) to authenticated;

-- Safe, idempotent migration for private transaction receipt storage.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'transaction-receipts',
  'transaction-receipts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.transaction_receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  storage_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 255),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880),
  created_at timestamptz not null default now()
);

create index if not exists transaction_receipts_user_idx
  on public.transaction_receipts (user_id);
create index if not exists transaction_receipts_transaction_idx
  on public.transaction_receipts (transaction_id);

alter table public.transaction_receipts enable row level security;

drop policy if exists "users read own transaction receipts" on public.transaction_receipts;
drop policy if exists "users create own transaction receipts" on public.transaction_receipts;
drop policy if exists "users delete own transaction receipts" on public.transaction_receipts;

create policy "users read own transaction receipts"
  on public.transaction_receipts
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "users create own transaction receipts"
  on public.transaction_receipts
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (storage.foldername(storage_path))[1] = (select auth.uid()::text)
    and (storage.foldername(storage_path))[2] = transaction_id::text
    and exists (
      select 1 from public.transactions t
      where t.id = transaction_id
        and t.user_id = (select auth.uid())
    )
  );

create policy "users delete own transaction receipts"
  on public.transaction_receipts
  for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users read own transaction receipt objects" on storage.objects;
drop policy if exists "users upload own transaction receipt objects" on storage.objects;
drop policy if exists "users delete own transaction receipt objects" on storage.objects;

create policy "users read own transaction receipt objects"
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'transaction-receipts'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy "users upload own transaction receipt objects"
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'transaction-receipts'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy "users delete own transaction receipt objects"
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'transaction-receipts'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

revoke all on public.transaction_receipts from anon;
grant select, insert, delete on public.transaction_receipts to authenticated;
