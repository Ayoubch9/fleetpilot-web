-- Associate each recurring fixed expense with the truck whose lease/cost it is.
-- Existing rows remain unassigned until a company owner assigns them in Settings.
-- This is additive and does not change weekly prices or rate history.

alter table public.weekly_fixed_expenses
  add column if not exists truck_id uuid
  references public.trucks(id) on delete set null;

create index if not exists weekly_fixed_expenses_company_truck_idx
  on public.weekly_fixed_expenses (company_id, truck_id);

create or replace function public.validate_weekly_fixed_expense_truck_company()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.truck_id is not null and not exists (
    select 1
    from public.trucks truck
    where truck.id = new.truck_id
      and truck.company_id = new.company_id
  ) then
    raise exception 'A fixed expense can only be assigned to a truck in the same company.';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_weekly_fixed_expense_truck_company() from public;
revoke all on function public.validate_weekly_fixed_expense_truck_company() from anon;
revoke all on function public.validate_weekly_fixed_expense_truck_company() from authenticated;

drop trigger if exists weekly_fixed_expenses_validate_truck_company
  on public.weekly_fixed_expenses;
create trigger weekly_fixed_expenses_validate_truck_company
  before insert or update of truck_id, company_id
  on public.weekly_fixed_expenses
  for each row execute function public.validate_weekly_fixed_expense_truck_company();

comment on column public.weekly_fixed_expenses.truck_id is
  'Truck associated with this recurring fixed expense; null means it remains company-level/unassigned.';
