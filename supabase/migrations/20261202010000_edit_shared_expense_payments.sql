drop policy if exists "creators update expense payments" on public.shared_expense_payments;
create policy "creators update expense payments" on public.shared_expense_payments
  for update to authenticated
  using (
    created_by = (select auth.uid())
    or (select public.can_manage_shared_expense(expense_id))
  )
  with check (
    created_by = (select auth.uid())
    or (select public.can_manage_shared_expense(expense_id))
  );

grant update on public.shared_expense_payments to authenticated;
