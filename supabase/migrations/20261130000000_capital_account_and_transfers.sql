-- Capital is the automatic holding account for imported money that has not
-- yet been assigned to a bank, wallet or cash account.
alter table public.transactions
  add column if not exists is_transfer boolean not null default false,
  add column if not exists transfer_group_id uuid;

create index if not exists transactions_transfer_group_idx
  on public.transactions (transfer_group_id)
  where transfer_group_id is not null;

insert into public.accounts (user_id, name, kind, opening_balance, color, icon)
select p.id, 'Capital', 'pocket', 0, '#3ce28b', 'wallet'
from public.profiles p
where not exists (
  select 1 from public.accounts a
  where a.user_id = p.id and lower(a.name) = 'capital'
);

create or replace function public.transfer_between_accounts(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_occurred_on date default current_date,
  p_note text default null
)
returns setof public.transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_from public.accounts%rowtype;
  v_to public.accounts%rowtype;
  v_group_id uuid := gen_random_uuid();
  v_transaction public.transactions%rowtype;
begin
  if v_user_id is null then raise exception 'No hay una sesión activa'; end if;
  if p_from_account_id = p_to_account_id then
    raise exception 'Selecciona dos cuentas distintas';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 999999999999 or trunc(p_amount) <> p_amount then
    raise exception 'El monto del traslado no es válido';
  end if;

  select * into v_from from public.accounts
  where id = p_from_account_id and user_id = v_user_id and is_active;
  if not found then raise exception 'La cuenta de origen no existe'; end if;
  select * into v_to from public.accounts
  where id = p_to_account_id and user_id = v_user_id and is_active;
  if not found then raise exception 'La cuenta de destino no existe'; end if;

  insert into public.transactions (
    user_id, account_id, category_id, kind, amount, occurred_on,
    description, note, is_transfer, transfer_group_id
  ) values (
    v_user_id, v_from.id, null, 'expense', p_amount, coalesce(p_occurred_on, current_date),
    'Traslado a ' || v_to.name, nullif(trim(p_note), ''), true, v_group_id
  ) returning * into v_transaction;
  return next v_transaction;

  insert into public.transactions (
    user_id, account_id, category_id, kind, amount, occurred_on,
    description, note, is_transfer, transfer_group_id
  ) values (
    v_user_id, v_to.id, null, 'income', p_amount, coalesce(p_occurred_on, current_date),
    'Traslado desde ' || v_from.name, nullif(trim(p_note), ''), true, v_group_id
  ) returning * into v_transaction;
  return next v_transaction;
end;
$$;

revoke all on function public.transfer_between_accounts(uuid, uuid, numeric, date, text) from public, anon;
grant execute on function public.transfer_between_accounts(uuid, uuid, numeric, date, text) to authenticated;
