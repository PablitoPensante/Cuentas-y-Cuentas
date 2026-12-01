-- Savings plans become real pocket accounts. Every contribution and withdrawal
-- is recorded atomically both in the account ledger and the goal history.
alter table public.financial_goals
  add column if not exists linked_account_id uuid references public.accounts(id) on delete restrict;

create unique index if not exists financial_goals_linked_account_unique
  on public.financial_goals (linked_account_id)
  where linked_account_id is not null;

do $$
declare
  goal record;
  pocket_id uuid;
  saved_total numeric;
  pocket_name text;
begin
  for goal in
    select id, user_id, name, color
    from public.financial_goals
    where kind = 'savings' and linked_account_id is null
  loop
    select greatest(coalesce(sum(amount), 0), 0)
      into saved_total
    from public.goal_entries
    where goal_id = goal.id;

    pocket_name := left(goal.name, 60);
    if exists (
      select 1 from public.accounts
      where user_id = goal.user_id and lower(name) = lower(pocket_name)
    ) then
      pocket_name := left(goal.name, 50) || ' · ' || left(goal.id::text, 8);
    end if;

    insert into public.accounts (
      user_id, name, kind, opening_balance, color, icon, is_active
    ) values (
      goal.user_id, pocket_name, 'pocket', saved_total, goal.color, 'wallet', true
    ) returning id into pocket_id;

    update public.financial_goals
    set linked_account_id = pocket_id
    where id = goal.id;
  end loop;
end;
$$;

create or replace function public.create_savings_plan_with_pocket(
  p_name text,
  p_target_amount numeric,
  p_planned_amount numeric default 0,
  p_color text default '#3ce28b',
  p_counterparty_contact_id uuid default null,
  p_principal_amount numeric default null,
  p_due_date date default null,
  p_status text default 'active'
)
returns public.financial_goals
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  pocket_id uuid;
  pocket_name text;
  created_goal public.financial_goals%rowtype;
begin
  if v_user_id is null then raise exception 'No hay una sesión activa'; end if;
  if nullif(trim(p_name), '') is null or char_length(trim(p_name)) > 80 then
    raise exception 'El nombre del ahorro no es válido';
  end if;
  if p_target_amount is null or p_target_amount <= 0 or trunc(p_target_amount) <> p_target_amount then
    raise exception 'La meta del ahorro no es válida';
  end if;
  if p_planned_amount is null or p_planned_amount < 0 or trunc(p_planned_amount) <> p_planned_amount then
    raise exception 'El aporte sugerido no es válido';
  end if;
  if p_status not in ('active', 'paused', 'completed', 'cancelled') then
    raise exception 'El estado del ahorro no es válido';
  end if;
  if p_principal_amount is not null and (p_principal_amount < 0 or trunc(p_principal_amount) <> p_principal_amount) then
    raise exception 'El valor principal no es válido';
  end if;
  if p_counterparty_contact_id is not null and not exists (
    select 1 from public.financial_contacts
    where id = p_counterparty_contact_id and owner_user_id = v_user_id
  ) then
    raise exception 'La contraparte seleccionada no es válida';
  end if;

  pocket_name := left(trim(p_name), 60);
  if exists (
    select 1 from public.accounts
    where accounts.user_id = v_user_id
      and lower(accounts.name) = lower(pocket_name)
  ) then
    raise exception 'Ya existe una cuenta o bolsillo con ese nombre';
  end if;

  insert into public.accounts (user_id, name, kind, opening_balance, color, icon, is_active)
  values (v_user_id, pocket_name, 'pocket', 0, coalesce(nullif(p_color, ''), '#3ce28b'), 'wallet', true)
  returning id into pocket_id;

  insert into public.financial_goals (
    user_id, name, kind, target_amount, planned_amount, color,
    is_active, status, linked_account_id, counterparty_contact_id,
    principal_amount, due_date
  ) values (
    v_user_id, trim(p_name), 'savings', p_target_amount, p_planned_amount,
    coalesce(nullif(p_color, ''), '#3ce28b'), true,
    p_status::public.financial_plan_status, pocket_id,
    p_counterparty_contact_id, p_principal_amount, p_due_date
  ) returning * into created_goal;

  return created_goal;
end;
$$;

create or replace function public.move_savings_funds(
  p_goal_id uuid,
  p_other_account_id uuid,
  p_amount numeric,
  p_direction text,
  p_occurred_on date default current_date,
  p_note text default null
)
returns public.goal_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  goal public.financial_goals%rowtype;
  pocket public.accounts%rowtype;
  other_account public.accounts%rowtype;
  source_account public.accounts%rowtype;
  destination_account public.accounts%rowtype;
  source_balance numeric;
  transfer_id uuid := gen_random_uuid();
  entry public.goal_entries%rowtype;
  signed_amount numeric;
begin
  if v_user_id is null then raise exception 'No hay una sesión activa'; end if;
  if p_direction not in ('deposit', 'withdraw') then raise exception 'Movimiento de ahorro no válido'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 999999999999 or trunc(p_amount) <> p_amount then
    raise exception 'El monto no es válido';
  end if;

  select * into goal from public.financial_goals
  where id = p_goal_id and financial_goals.user_id = v_user_id
    and kind = 'savings' and is_active
  for update;
  if not found or goal.linked_account_id is null then raise exception 'El bolsillo de ahorro no existe'; end if;

  select * into pocket from public.accounts
  where id = goal.linked_account_id and accounts.user_id = v_user_id and is_active
  for update;
  if not found then raise exception 'El bolsillo de ahorro no está disponible'; end if;

  select * into other_account from public.accounts
  where id = p_other_account_id and accounts.user_id = v_user_id and is_active
  for update;
  if not found then raise exception 'La cuenta seleccionada no está disponible'; end if;
  if other_account.id = pocket.id then raise exception 'Selecciona una cuenta diferente al ahorro'; end if;

  if p_direction = 'deposit' then
    source_account := other_account;
    destination_account := pocket;
    signed_amount := p_amount;
  else
    source_account := pocket;
    destination_account := other_account;
    signed_amount := -p_amount;
  end if;

  select coalesce(sum(case when transactions.kind = 'income' then transactions.amount else -transactions.amount end), 0)
  into source_balance
  from public.transactions
  where transactions.account_id = source_account.id;
  source_balance := source_account.opening_balance + source_balance;
  if source_balance < p_amount then raise exception 'La cuenta de origen no tiene saldo suficiente'; end if;

  insert into public.transactions (
    user_id, account_id, category_id, kind, amount, occurred_on,
    description, note, is_transfer, transfer_group_id
  ) values (
    v_user_id, source_account.id, null, 'expense', p_amount, coalesce(p_occurred_on, current_date),
    'Traslado a ' || destination_account.name, nullif(trim(p_note), ''), true, transfer_id
  );
  insert into public.transactions (
    user_id, account_id, category_id, kind, amount, occurred_on,
    description, note, is_transfer, transfer_group_id
  ) values (
    v_user_id, destination_account.id, null, 'income', p_amount, coalesce(p_occurred_on, current_date),
    'Traslado desde ' || source_account.name, nullif(trim(p_note), ''), true, transfer_id
  );

  insert into public.goal_entries (user_id, goal_id, amount, occurred_on, note)
  values (
    v_user_id, goal.id, signed_amount, coalesce(p_occurred_on, current_date),
    coalesce(nullif(trim(p_note), ''), case when p_direction = 'deposit' then 'Aporte desde ' else 'Retiro hacia ' end || other_account.name)
  ) returning * into entry;
  return entry;
end;
$$;

revoke all on function public.create_savings_plan_with_pocket(text, numeric, numeric, text, uuid, numeric, date, text) from public, anon;
revoke all on function public.move_savings_funds(uuid, uuid, numeric, text, date, text) from public, anon;
grant execute on function public.create_savings_plan_with_pocket(text, numeric, numeric, text, uuid, numeric, date, text) to authenticated;
grant execute on function public.move_savings_funds(uuid, uuid, numeric, text, date, text) to authenticated;
