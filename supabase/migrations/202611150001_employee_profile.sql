-- Self profile fields and least-privilege access for the connected profile page.
-- Apply after 202611140002_worktime_modules.sql.

alter table public.employees
  add column if not exists phone text,
  add column if not exists emergency_phone text;

create policy "employees can read their own compensation"
  on public.employee_compensation for select to authenticated
  using (exists (
    select 1 from public.employees e
    where e.id = employee_compensation.employee_id
      and e.user_id = (select auth.uid())
  ));
