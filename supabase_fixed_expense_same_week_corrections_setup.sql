-- Allow a fixed expense to be revised during the current week without
-- overwriting the earlier append-only rate row. Completed weeks remain locked.
begin;

alter table public.weekly_fixed_expense_rates
  drop constraint if exists weekly_fixed_expense_rates_expense_week_unique;

create index if not exists weekly_fixed_expense_rates_expense_week_created_idx
  on public.weekly_fixed_expense_rates (
    weekly_fixed_expense_id,
    effective_week_start,
    created_at desc
  );

drop policy if exists "Owners append fixed expense rates"
  on public.weekly_fixed_expense_rates;
create policy "Owners append fixed expense rates"
  on public.weekly_fixed_expense_rates
  for insert to authenticated
  with check (
    company_id = public.current_company_id()
    and created_by = auth.uid()
    and effective_week_start >=
      date_trunc('week', timezone('America/Chicago', now())::date)::date
    and exists (
      select 1
      from public.company_members member
      where member.company_id = weekly_fixed_expense_rates.company_id
        and member.user_id = auth.uid()
        and lower(member.role::text) = 'owner'
    )
    and exists (
      select 1
      from public.weekly_fixed_expenses expense
      where expense.id = weekly_fixed_expense_rates.weekly_fixed_expense_id
        and expense.company_id = weekly_fixed_expense_rates.company_id
    )
  );

commit;
