-- Return only the leave calendar fields visible to the signed-in user's role.
-- Employees can see their department schedule without gaining access to coworkers' reasons.
create or replace function public.employee_leave_calendar()
returns table (
  leave_id uuid,
  employee_id uuid,
  employee_name text,
  department_id uuid,
  leave_type text,
  start_date date,
  end_date date,
  status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_company_id uuid := (select public.current_company_id());
  v_employee_id uuid := (select e.id from public.employees e where e.user_id = (select auth.uid()));
  v_department_id uuid := (select e.department_id from public.employees e where e.id = v_employee_id);
  v_is_hr boolean := coalesce((select public.is_company_hr(v_company_id)), false);
begin
  if v_company_id is null or (not v_is_hr and v_employee_id is null) then
    raise exception 'An active company employee account is required';
  end if;

  return query
  select l.id, e.id, e.full_name, e.department_id, l.leave_type, l.start_date, l.end_date, l.status
  from public.leave_requests l
  join public.employees e on e.id = l.employee_id and e.company_id = l.company_id
  where l.company_id = v_company_id
    and (v_is_hr or (e.department_id = v_department_id and e.status = 'active'))
  order by l.start_date, e.full_name;
end;
$$;

revoke all on function public.employee_leave_calendar() from public, anon;
grant execute on function public.employee_leave_calendar() to authenticated;
