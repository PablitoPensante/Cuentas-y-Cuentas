-- Extend existing personal goals into generic plans and add an auditable shared-expense ledger.
-- This migration preserves all existing financial_goals and goal_entries rows.

alter type public.goal_kind add value if not exists 'purchase_installments';
alter type public.goal_kind add value if not exists 'loan_receivable';
alter type public.goal_kind add value if not exists 'debt_payable';
alter type public.goal_kind add value if not exists 'custom';

do $$
begin
  create type public.financial_plan_status as enum ('active', 'paused', 'completed', 'cancelled');
exception when duplicate_object then null;
end;
$$;

create table if not exists public.financial_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  linked_profile_id uuid references public.profiles(id) on delete set null,
  name text not null check (char_length(name) between 1 and 100),
  email text check (email is null or char_length(email) between 3 and 320),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists financial_contacts_owner_idx
  on public.financial_contacts (owner_user_id, name);
create unique index if not exists financial_contacts_owner_profile_uidx
  on public.financial_contacts (owner_user_id, linked_profile_id)
  where linked_profile_id is not null;

alter table public.financial_goals
  add column if not exists counterparty_contact_id uuid references public.financial_contacts(id) on delete set null,
  add column if not exists principal_amount numeric(14,2),
  add column if not exists due_date date,
  add column if not exists status public.financial_plan_status not null default 'active',
  add column if not exists metadata jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.financial_goals'::regclass
      and conname = 'financial_goals_principal_amount_check'
  ) then
    alter table public.financial_goals
      add constraint financial_goals_principal_amount_check
      check (principal_amount is null or principal_amount >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.financial_goals'::regclass
      and conname = 'financial_goals_metadata_check'
  ) then
    alter table public.financial_goals
      add constraint financial_goals_metadata_check
      check (jsonb_typeof(metadata) = 'object');
  end if;
end;
$$;

alter table public.financial_contacts enable row level security;
drop policy if exists "users manage own financial contacts" on public.financial_contacts;
create policy "users manage own financial contacts"
  on public.financial_contacts
  for all to authenticated
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);

drop policy if exists "users manage own financial goals" on public.financial_goals;
create policy "users manage own financial goals"
  on public.financial_goals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      counterparty_contact_id is null
      or exists (
        select 1 from public.financial_contacts c
        where c.id = counterparty_contact_id
          and c.owner_user_id = (select auth.uid())
      )
    )
  );

revoke all on public.profiles from anon;
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
revoke all on public.financial_contacts from anon;
grant select, insert, update, delete on public.financial_contacts to authenticated;

create table if not exists public.shared_expense_groups (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(name) between 1 and 100),
  description text check (description is null or char_length(description) <= 500),
  currency text not null default 'COP' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shared_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.shared_expense_groups(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  contact_id uuid references public.financial_contacts(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 100),
  role text not null default 'member' check (role in ('admin', 'member')),
  status text not null default 'active' check (status in ('invited', 'active', 'left')),
  created_at timestamptz not null default now(),
  check (profile_id is not null or contact_id is not null)
);

create unique index if not exists shared_group_members_profile_uidx
  on public.shared_group_members (group_id, profile_id)
  where profile_id is not null;
create unique index if not exists shared_group_members_contact_uidx
  on public.shared_group_members (group_id, contact_id)
  where contact_id is not null;
create index if not exists shared_group_members_group_idx
  on public.shared_group_members (group_id, status);

create table if not exists public.shared_expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.shared_expense_groups(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(title) between 1 and 140),
  description text check (description is null or char_length(description) <= 500),
  amount numeric(14,2) not null check (amount > 0),
  occurred_on date not null default current_date,
  split_method text not null default 'equal' check (split_method in ('equal', 'percentage', 'shares', 'fixed')),
  status text not null default 'open' check (status in ('open', 'settled', 'void')),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shared_expenses_group_date_idx
  on public.shared_expenses (group_id, occurred_on desc);

create table if not exists public.shared_expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.shared_expenses(id) on delete cascade,
  member_id uuid not null references public.shared_group_members(id) on delete restrict,
  allocation_value numeric(14,4) not null default 1 check (allocation_value >= 0),
  amount_due numeric(14,2) not null default 0 check (amount_due >= 0),
  calculated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (expense_id, member_id)
);

create index if not exists shared_expense_splits_member_idx
  on public.shared_expense_splits (member_id);

create table if not exists public.shared_expense_payments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.shared_expenses(id) on delete cascade,
  member_id uuid not null references public.shared_group_members(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  paid_on date not null default current_date,
  note text check (note is null or char_length(note) <= 300),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists shared_expense_payments_expense_idx
  on public.shared_expense_payments (expense_id, paid_on);

create table if not exists public.shared_settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.shared_expense_groups(id) on delete cascade,
  expense_id uuid references public.shared_expenses(id) on delete set null,
  from_member_id uuid not null references public.shared_group_members(id) on delete restrict,
  to_member_id uuid not null references public.shared_group_members(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  settled_on date not null default current_date,
  note text check (note is null or char_length(note) <= 300),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (from_member_id <> to_member_id)
);

create index if not exists shared_settlements_group_date_idx
  on public.shared_settlements (group_id, settled_on desc);

create table if not exists public.shared_expense_receipts (
  expense_id uuid not null references public.shared_expenses(id) on delete cascade,
  receipt_id uuid not null references public.transaction_receipts(id) on delete cascade,
  linked_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (expense_id, receipt_id),
  unique (receipt_id)
);

drop trigger if exists financial_contacts_set_updated_at on public.financial_contacts;
create trigger financial_contacts_set_updated_at
before update on public.financial_contacts
for each row execute function public.set_updated_at();

drop trigger if exists shared_groups_set_updated_at on public.shared_expense_groups;
create trigger shared_groups_set_updated_at
before update on public.shared_expense_groups
for each row execute function public.set_updated_at();

drop trigger if exists shared_expenses_set_updated_at on public.shared_expenses;
create trigger shared_expenses_set_updated_at
before update on public.shared_expenses
for each row execute function public.set_updated_at();

create or replace function public.protect_shared_group_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.created_by <> old.created_by then
    raise exception 'No se puede cambiar el creador del grupo';
  end if;
  return new;
end;
$$;

create or replace function public.protect_shared_expense_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.created_by <> old.created_by or new.group_id <> old.group_id then
    raise exception 'No se puede cambiar el creador ni el grupo del gasto';
  end if;
  return new;
end;
$$;

drop trigger if exists shared_groups_protect_identity on public.shared_expense_groups;
create trigger shared_groups_protect_identity
before update on public.shared_expense_groups
for each row execute function public.protect_shared_group_identity();

drop trigger if exists shared_expenses_protect_identity on public.shared_expenses;
create trigger shared_expenses_protect_identity
before update on public.shared_expenses
for each row execute function public.protect_shared_expense_identity();

create or replace function public.is_shared_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shared_expense_groups g
    left join public.shared_group_members m
      on m.group_id = g.id
      and m.profile_id = (select auth.uid())
      and m.status = 'active'
    where g.id = p_group_id
      and (g.created_by = (select auth.uid()) or m.id is not null)
  );
$$;

create or replace function public.is_shared_group_admin(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shared_expense_groups g
    left join public.shared_group_members m
      on m.group_id = g.id
      and m.profile_id = (select auth.uid())
      and m.status = 'active'
      and m.role = 'admin'
    where g.id = p_group_id
      and (g.created_by = (select auth.uid()) or m.id is not null)
  );
$$;

create or replace function public.can_manage_shared_expense(p_expense_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shared_expenses e
    where e.id = p_expense_id
      and (
        e.created_by = (select auth.uid())
        or (select public.is_shared_group_admin(e.group_id))
      )
  );
$$;

revoke all on function public.is_shared_group_member(uuid) from public, anon;
revoke all on function public.is_shared_group_admin(uuid) from public, anon;
revoke all on function public.can_manage_shared_expense(uuid) from public, anon;
revoke all on function public.protect_shared_group_identity() from public, anon;
revoke all on function public.protect_shared_expense_identity() from public, anon;
grant execute on function public.is_shared_group_member(uuid) to authenticated;
grant execute on function public.is_shared_group_admin(uuid) to authenticated;
grant execute on function public.can_manage_shared_expense(uuid) to authenticated;

alter table public.shared_expense_groups enable row level security;
alter table public.shared_group_members enable row level security;
alter table public.shared_expenses enable row level security;
alter table public.shared_expense_splits enable row level security;
alter table public.shared_expense_payments enable row level security;
alter table public.shared_settlements enable row level security;
alter table public.shared_expense_receipts enable row level security;

drop policy if exists "members read shared groups" on public.shared_expense_groups;
drop policy if exists "users create shared groups" on public.shared_expense_groups;
drop policy if exists "admins update shared groups" on public.shared_expense_groups;
drop policy if exists "admins delete shared groups" on public.shared_expense_groups;
create policy "members read shared groups" on public.shared_expense_groups
  for select to authenticated using ((select public.is_shared_group_member(id)));
create policy "users create shared groups" on public.shared_expense_groups
  for insert to authenticated with check (created_by = (select auth.uid()));
create policy "admins update shared groups" on public.shared_expense_groups
  for update to authenticated using ((select public.is_shared_group_admin(id)))
  with check ((select public.is_shared_group_admin(id)));
create policy "admins delete shared groups" on public.shared_expense_groups
  for delete to authenticated using ((select public.is_shared_group_admin(id)));

drop policy if exists "members read group members" on public.shared_group_members;
drop policy if exists "admins create group members" on public.shared_group_members;
drop policy if exists "admins update group members" on public.shared_group_members;
drop policy if exists "admins delete group members" on public.shared_group_members;
create policy "members read group members" on public.shared_group_members
  for select to authenticated using ((select public.is_shared_group_member(group_id)));
create policy "admins create group members" on public.shared_group_members
  for insert to authenticated with check (
    (select public.is_shared_group_admin(group_id))
    and (
      contact_id is null
      or exists (
        select 1 from public.financial_contacts c
        where c.id = contact_id and c.owner_user_id = (select auth.uid())
      )
    )
  );
create policy "admins update group members" on public.shared_group_members
  for update to authenticated using ((select public.is_shared_group_admin(group_id)))
  with check (
    (select public.is_shared_group_admin(group_id))
    and (
      contact_id is null
      or exists (
        select 1 from public.financial_contacts c
        where c.id = contact_id and c.owner_user_id = (select auth.uid())
      )
    )
  );
create policy "admins delete group members" on public.shared_group_members
  for delete to authenticated using ((select public.is_shared_group_admin(group_id)));

drop policy if exists "members read shared expenses" on public.shared_expenses;
drop policy if exists "members create shared expenses" on public.shared_expenses;
drop policy if exists "creators manage shared expenses" on public.shared_expenses;
drop policy if exists "creators delete shared expenses" on public.shared_expenses;
create policy "members read shared expenses" on public.shared_expenses
  for select to authenticated using ((select public.is_shared_group_member(group_id)));
create policy "members create shared expenses" on public.shared_expenses
  for insert to authenticated with check (
    created_by = (select auth.uid())
    and (select public.is_shared_group_member(group_id))
  );
create policy "creators manage shared expenses" on public.shared_expenses
  for update to authenticated using ((select public.can_manage_shared_expense(id)))
  with check ((select public.can_manage_shared_expense(id)));
create policy "creators delete shared expenses" on public.shared_expenses
  for delete to authenticated using ((select public.can_manage_shared_expense(id)));

drop policy if exists "members read expense splits" on public.shared_expense_splits;
drop policy if exists "creators manage expense splits" on public.shared_expense_splits;
create policy "members read expense splits" on public.shared_expense_splits
  for select to authenticated using (
    exists (
      select 1 from public.shared_expenses e
      where e.id = expense_id and (select public.is_shared_group_member(e.group_id))
    )
  );
create policy "creators manage expense splits" on public.shared_expense_splits
  for all to authenticated using ((select public.can_manage_shared_expense(expense_id)))
  with check (
    (select public.can_manage_shared_expense(expense_id))
    and exists (
      select 1
      from public.shared_expenses e
      join public.shared_group_members m on m.id = member_id and m.group_id = e.group_id
      where e.id = expense_id
    )
  );

drop policy if exists "members read expense payments" on public.shared_expense_payments;
drop policy if exists "participants create expense payments" on public.shared_expense_payments;
drop policy if exists "creators manage expense payments" on public.shared_expense_payments;
create policy "members read expense payments" on public.shared_expense_payments
  for select to authenticated using (
    exists (
      select 1 from public.shared_expenses e
      where e.id = expense_id and (select public.is_shared_group_member(e.group_id))
    )
  );
create policy "participants create expense payments" on public.shared_expense_payments
  for insert to authenticated with check (
    created_by = (select auth.uid())
    and exists (
      select 1
      from public.shared_expenses e
      join public.shared_group_members m on m.id = member_id and m.group_id = e.group_id
      where e.id = expense_id
        and (select public.is_shared_group_member(e.group_id))
        and (
          m.profile_id = (select auth.uid())
          or (select public.can_manage_shared_expense(expense_id))
        )
    )
  );
create policy "creators manage expense payments" on public.shared_expense_payments
  for delete to authenticated using (
    created_by = (select auth.uid())
    or (select public.can_manage_shared_expense(expense_id))
  );

drop policy if exists "members read settlements" on public.shared_settlements;
drop policy if exists "participants create settlements" on public.shared_settlements;
drop policy if exists "creators manage settlements" on public.shared_settlements;
create policy "members read settlements" on public.shared_settlements
  for select to authenticated using ((select public.is_shared_group_member(group_id)));
create policy "participants create settlements" on public.shared_settlements
  for insert to authenticated with check (
    created_by = (select auth.uid())
    and (select public.is_shared_group_member(group_id))
    and exists (
      select 1 from public.shared_group_members m
      where m.id = from_member_id
        and m.group_id = group_id
        and (
          m.profile_id = (select auth.uid())
          or (select public.is_shared_group_admin(group_id))
        )
    )
    and exists (
      select 1 from public.shared_group_members m
      where m.id = to_member_id and m.group_id = group_id
    )
    and (
      expense_id is null
      or exists (
        select 1 from public.shared_expenses e
        where e.id = expense_id and e.group_id = group_id
      )
    )
  );
create policy "creators manage settlements" on public.shared_settlements
  for delete to authenticated using (
    created_by = (select auth.uid())
    or (select public.is_shared_group_admin(group_id))
  );

drop policy if exists "members read expense receipt links" on public.shared_expense_receipts;
drop policy if exists "creators manage expense receipt links" on public.shared_expense_receipts;
create policy "members read expense receipt links" on public.shared_expense_receipts
  for select to authenticated using (
    exists (
      select 1 from public.shared_expenses e
      where e.id = expense_id and (select public.is_shared_group_member(e.group_id))
    )
  );
create policy "creators manage expense receipt links" on public.shared_expense_receipts
  for all to authenticated using ((select public.can_manage_shared_expense(expense_id)))
  with check (
    linked_by = (select auth.uid())
    and (select public.can_manage_shared_expense(expense_id))
    and exists (
      select 1 from public.transaction_receipts r
      where r.id = receipt_id and r.user_id = (select auth.uid())
    )
  );

create or replace function public.create_shared_expense_group(
  p_name text,
  p_description text default null,
  p_currency text default 'COP'
)
returns public.shared_expense_groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_group public.shared_expense_groups%rowtype;
begin
  if v_user_id is null then raise exception 'No hay una sesión activa'; end if;
  if p_name is null or char_length(trim(p_name)) not between 1 and 100 then
    raise exception 'El nombre del grupo no es válido';
  end if;
  if p_currency is null or upper(p_currency) !~ '^[A-Z]{3}$' then
    raise exception 'La moneda no es válida';
  end if;

  select * into v_profile from public.profiles where id = v_user_id;
  if not found then raise exception 'El perfil no existe'; end if;

  insert into public.shared_expense_groups (created_by, name, description, currency)
  values (v_user_id, trim(p_name), nullif(trim(p_description), ''), upper(p_currency))
  returning * into v_group;

  insert into public.shared_group_members (group_id, profile_id, display_name, role, status)
  values (v_group.id, v_user_id, v_profile.display_name, 'admin', 'active');

  return v_group;
end;
$$;

create or replace function public.recalculate_shared_expense_splits(p_expense_id uuid)
returns setof public.shared_expense_splits
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expense public.shared_expenses%rowtype;
  v_split public.shared_expense_splits%rowtype;
  v_count integer;
  v_position integer := 0;
  v_total_weight numeric(20,4);
  v_assigned numeric(20,2) := 0;
  v_due numeric(20,2);
begin
  if (select auth.uid()) is null then raise exception 'No hay una sesión activa'; end if;
  if not (select public.can_manage_shared_expense(p_expense_id)) then
    raise exception 'No tienes permiso para recalcular este gasto';
  end if;

  select * into v_expense
  from public.shared_expenses
  where id = p_expense_id
  for update;
  if not found then raise exception 'El gasto compartido no existe'; end if;

  if exists (
    select 1
    from public.shared_expense_splits s
    join public.shared_group_members m on m.id = s.member_id
    where s.expense_id = p_expense_id and m.group_id <> v_expense.group_id
  ) then raise exception 'Un participante no pertenece al grupo del gasto'; end if;

  select count(*), coalesce(sum(allocation_value), 0)
  into v_count, v_total_weight
  from public.shared_expense_splits
  where expense_id = p_expense_id;
  if v_count = 0 then raise exception 'El gasto no tiene participantes'; end if;
  if v_expense.split_method = 'percentage' and v_total_weight <> 100 then
    raise exception 'Los porcentajes deben sumar 100';
  end if;
  if v_expense.split_method = 'shares' and v_total_weight <= 0 then
    raise exception 'Las participaciones deben sumar más de cero';
  end if;
  if v_expense.split_method = 'fixed' and round(v_total_weight, 2) <> v_expense.amount then
    raise exception 'Los valores fijos deben sumar el total del gasto';
  end if;

  for v_split in
    select * from public.shared_expense_splits
    where expense_id = p_expense_id
    order by id
    for update
  loop
    v_position := v_position + 1;
    if v_position = v_count then
      v_due := v_expense.amount - v_assigned;
    elsif v_expense.split_method = 'equal' then
      v_due := round(v_expense.amount / v_count, 2);
    elsif v_expense.split_method = 'percentage' then
      v_due := round(v_expense.amount * v_split.allocation_value / 100, 2);
    elsif v_expense.split_method = 'shares' then
      v_due := round(v_expense.amount * v_split.allocation_value / v_total_weight, 2);
    else
      v_due := round(v_split.allocation_value, 2);
    end if;
    if v_due < 0 then raise exception 'El reparto produjo un valor negativo'; end if;

    update public.shared_expense_splits
    set amount_due = v_due, calculated_at = now()
    where id = v_split.id;
    v_assigned := v_assigned + v_due;
  end loop;

  return query
    select * from public.shared_expense_splits
    where expense_id = p_expense_id
    order by id;
end;
$$;

revoke all on function public.create_shared_expense_group(text, text, text) from public, anon;
revoke all on function public.recalculate_shared_expense_splits(uuid) from public, anon;
grant execute on function public.create_shared_expense_group(text, text, text) to authenticated;
grant execute on function public.recalculate_shared_expense_splits(uuid) to authenticated;

revoke all on public.shared_expense_groups, public.shared_group_members,
  public.shared_expenses, public.shared_expense_splits, public.shared_expense_payments,
  public.shared_settlements, public.shared_expense_receipts from anon;
revoke all on public.shared_expense_groups, public.shared_group_members,
  public.shared_expenses, public.shared_expense_splits, public.shared_expense_payments,
  public.shared_settlements, public.shared_expense_receipts from authenticated;
grant select, insert, update, delete on public.shared_expense_groups,
  public.shared_group_members, public.shared_expenses, public.shared_expense_splits
  to authenticated;
grant select, insert, delete on public.shared_expense_payments,
  public.shared_settlements, public.shared_expense_receipts to authenticated;
