-- Correct the authorization helper name used by the first group-deletion
-- migration. Kept as a separate migration because production already received
-- the previous function definition.
create or replace function public.delete_shared_expense_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_group_id is null or not (select public.is_shared_group_admin(p_group_id)) then
    raise exception 'No puedes borrar este grupo';
  end if;

  delete from public.shared_settlements where group_id = p_group_id;

  delete from public.shared_expense_receipts receipt
  using public.shared_expenses expense
  where receipt.expense_id = expense.id and expense.group_id = p_group_id;

  delete from public.shared_expense_payments payment
  using public.shared_expenses expense
  where payment.expense_id = expense.id and expense.group_id = p_group_id;

  delete from public.shared_expense_splits split
  using public.shared_expenses expense
  where split.expense_id = expense.id and expense.group_id = p_group_id;

  delete from public.shared_expenses where group_id = p_group_id;
  delete from public.shared_group_members where group_id = p_group_id;
  delete from public.shared_expense_groups where id = p_group_id;
end;
$$;

revoke all on function public.delete_shared_expense_group(uuid) from public, anon;
grant execute on function public.delete_shared_expense_group(uuid) to authenticated;
