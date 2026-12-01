-- Each profile controls the display priority of its own accounts.
alter table public.accounts
  add column if not exists sort_order integer;

with ranked as (
  select id, row_number() over (partition by user_id order by created_at, id)::integer - 1 as position
  from public.accounts
)
update public.accounts as account
set sort_order = ranked.position
from ranked
where account.id = ranked.id and account.sort_order is null;

alter table public.accounts
  alter column sort_order set default 0,
  alter column sort_order set not null;

create or replace function public.assign_account_sort_order()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sort_order is null or new.sort_order = 0 then
    select coalesce(max(sort_order), -1) + 1
      into new.sort_order
    from public.accounts
    where user_id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists accounts_assign_sort_order on public.accounts;
create trigger accounts_assign_sort_order
before insert on public.accounts
for each row execute function public.assign_account_sort_order();

create or replace function public.reorder_accounts(p_account_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  expected_count integer;
  supplied_count integer;
begin
  if v_user_id is null then raise exception 'No hay una sesión activa'; end if;
  if p_account_ids is null then raise exception 'El orden de cuentas no es válido'; end if;

  select count(*) into expected_count
  from public.accounts
  where user_id = v_user_id and is_active;

  select count(distinct value) into supplied_count
  from unnest(p_account_ids) as value;

  if supplied_count <> expected_count
    or exists (
      select 1 from unnest(p_account_ids) as supplied(id)
      where not exists (
        select 1 from public.accounts
        where accounts.id = supplied.id
          and accounts.user_id = v_user_id
          and accounts.is_active
      )
    ) then
    raise exception 'El orden debe incluir exactamente tus cuentas activas';
  end if;

  update public.accounts as account
  set sort_order = ordered.position
  from (
    select id, ordinality::integer - 1 as position
    from unnest(p_account_ids) with ordinality as supplied(id, ordinality)
  ) as ordered
  where account.id = ordered.id and account.user_id = v_user_id;
end;
$$;

revoke all on function public.reorder_accounts(uuid[]) from public, anon;
grant execute on function public.reorder_accounts(uuid[]) to authenticated;
