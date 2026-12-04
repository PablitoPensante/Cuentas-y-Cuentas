-- History of removed (deactivated) accounts and a way to restore them.
-- Removing an account stays a soft delete: is_active = false keeps its movements.

alter table public.accounts
  add column if not exists deactivated_at timestamptz;

-- Keep deactivated_at consistent with is_active no matter who updates the row.
-- Accounts deactivated before this migration keep deactivated_at = null.
create or replace function public.track_account_deactivation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_active is distinct from old.is_active then
    if new.is_active then
      new.deactivated_at := null;
    else
      new.deactivated_at := coalesce(new.deactivated_at, now());
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists accounts_track_deactivation on public.accounts;
create trigger accounts_track_deactivation
before update of is_active on public.accounts
for each row execute function public.track_account_deactivation();

create index if not exists accounts_user_archived_idx
  on public.accounts (user_id, deactivated_at desc)
  where not is_active;

-- Restores one of the caller's removed accounts at the end of the display order.
-- Runs as the caller (security invoker), so the existing RLS policy
-- "users manage own accounts" is what authorizes the update.
create or replace function public.restore_account(p_account_id uuid)
returns setof public.accounts
language plpgsql
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_next_order integer;
begin
  if v_user_id is null then raise exception 'No hay una sesión activa'; end if;

  -- Serialize concurrent restores/reorders for the same user.
  perform 1 from public.accounts
  where user_id = v_user_id and is_active
  for update;

  select coalesce(max(sort_order), -1) + 1
    into v_next_order
  from public.accounts
  where user_id = v_user_id and is_active;

  return query
  update public.accounts
     set is_active = true,
         deactivated_at = null,
         sort_order = v_next_order
   where id = p_account_id
     and user_id = v_user_id
     and not is_active
  returning *;

  if not found then
    raise exception 'La cuenta no existe o ya está activa';
  end if;
end;
$$;

revoke all on function public.restore_account(uuid) from public, anon;
grant execute on function public.restore_account(uuid) to authenticated;
