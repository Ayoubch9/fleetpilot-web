-- Effective-dated weekly fixed expense rates.
-- Review and apply to the intended Supabase project before deploying clients.
-- Re-runnable: existing rates are not overwritten or deleted.

create table if not exists public.weekly_fixed_expense_rates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  weekly_fixed_expense_id uuid not null
    references public.weekly_fixed_expenses(id) on delete restrict,
  amount numeric(12,2) not null check (amount >= 0),
  is_active boolean not null default true,
  effective_week_start date not null
    check (extract(isodow from effective_week_start) = 1),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.weekly_fixed_expense_rates
  drop constraint if exists weekly_fixed_expense_rates_expense_week_unique;

create index if not exists weekly_fixed_expense_rates_expense_week_created_idx
  on public.weekly_fixed_expense_rates (
    weekly_fixed_expense_id,
    effective_week_start,
    created_at desc
  );

create index if not exists weekly_fixed_expense_rates_company_week_idx
  on public.weekly_fixed_expense_rates (company_id, effective_week_start desc);

alter table public.weekly_fixed_expense_rates enable row level security;
grant select, insert on public.weekly_fixed_expense_rates to authenticated;

drop policy if exists "Company members read fixed expense rates"
  on public.weekly_fixed_expense_rates;
create policy "Company members read fixed expense rates"
  on public.weekly_fixed_expense_rates
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "Owners append fixed expense rates"
  on public.weekly_fixed_expense_rates;
create policy "Owners append fixed expense rates"
  on public.weekly_fixed_expense_rates
  for insert to authenticated
  with check (
    company_id = public.current_company_id()
    and created_by = auth.uid()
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
    and weekly_fixed_expense_rates.effective_week_start >=
      date_trunc('week', timezone('America/Chicago', now())::date)::date
  );

-- Rate entries are append-only for authenticated clients: there are deliberately
-- no UPDATE or DELETE policies. Corrections are recorded as a new dated rate.

create or replace function public.prevent_undated_fixed_expense_price_edits()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.amount is distinct from old.amount
     or new.is_active is distinct from old.is_active then
    raise exception 'Record a dated rate in weekly_fixed_expense_rates instead of editing the current fixed-expense amount or status.';
  end if;
  return new;
end;
$$;

drop trigger if exists weekly_fixed_expenses_require_dated_rate
  on public.weekly_fixed_expenses;
create trigger weekly_fixed_expenses_require_dated_rate
  before update on public.weekly_fixed_expenses
  for each row execute function public.prevent_undated_fixed_expense_price_edits();

-- Preserve each existing row's currently stored price/state as a baseline before
-- the company's earliest dated operational record, so future rates do not alter
-- any week represented by existing ledger data. Previously overwritten prices
-- cannot be reconstructed from the current table.
insert into public.weekly_fixed_expense_rates (
  company_id,
  weekly_fixed_expense_id,
  amount,
  is_active,
  effective_week_start
)
select
  expense.company_id,
  expense.id,
  expense.amount,
  coalesce(expense.is_active, true),
  (activity.first_activity - (extract(isodow from activity.first_activity)::integer - 1))::date
from public.weekly_fixed_expenses expense
cross join lateral (
  select coalesce(min(ledger_dates.activity_date), current_date)::date as first_activity
  from (
    select pickup_date as activity_date
      from public.loads
      where company_id = expense.company_id and pickup_date is not null
    union all
    select expense_date as activity_date
      from public.expenses
      where company_id = expense.company_id and expense_date is not null
  ) ledger_dates
) activity
where not exists (
  select 1
  from public.weekly_fixed_expense_rates existing
  where existing.weekly_fixed_expense_id = expense.id
    and existing.effective_week_start =
      (activity.first_activity - (extract(isodow from activity.first_activity)::integer - 1))::date
)
on conflict do nothing;

comment on table public.weekly_fixed_expense_rates is
  'Append-only weekly price and active-state history for recurring company fixed expenses; effective dates are Monday week starts.';
