-- Integrity fixes for the already-applied WorkTime core schema.
-- Apply after 202611130001_worktime_core.sql.

-- An employee's Auth profile must belong to the same company as the employee row.
-- The existing single-column FK remains in place to set user_id to NULL when a
-- profile is deleted; this composite FK additionally enforces tenant alignment.
alter table public.profiles
  add constraint profiles_company_user_unique unique (company_id, user_id);

alter table public.employees
  add constraint employees_company_user_fk
  foreign key (company_id, user_id)
  references public.profiles(company_id, user_id);

-- Keep at most one open attendance session per employee, including concurrent
-- calls that race after the RPC's open-session check.
create unique index attendance_one_open_session_per_employee_idx
  on public.attendance(employee_id)
  where clock_out_at is null;

-- Serialize clock operations for the same employee and explicitly reject NULL.
create or replace function public.employee_clock(action text)
returns public.attendance
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_employee public.employees%rowtype;
  v_row public.attendance%rowtype;
  v_work_date date;
  v_company_time_zone text;
begin
  if action is null or action not in ('clock_in', 'clock_out') then
    raise exception 'Unsupported clock action';
  end if;

  select e.* into v_employee
  from public.employees e
  join public.profiles p on p.user_id = e.user_id and p.company_id = e.company_id
  where e.user_id = (select auth.uid())
    and e.status = 'active'
    and p.active = true
  for update of e;

  if not found then
    raise exception 'No active employee profile is linked to this account';
  end if;

  select c.time_zone into v_company_time_zone
  from public.companies c
  where c.id = v_employee.company_id;
  v_work_date := (now() at time zone v_company_time_zone)::date;

  if action = 'clock_in' then
    if exists (
      select 1 from public.attendance a
      where a.employee_id = v_employee.id and a.clock_out_at is null
    ) then
      raise exception 'An attendance session is already open';
    end if;
    insert into public.attendance(company_id, employee_id, work_date, clock_in_at, source)
    values (v_employee.company_id, v_employee.id, v_work_date, now(), 'web')
    returning * into v_row;
    insert into public.audit_events(company_id, actor_user_id, entity_type, entity_id, action, metadata)
    values (v_employee.company_id, (select auth.uid()), 'attendance', v_row.id, 'clock_in',
      jsonb_build_object('work_date', v_row.work_date));
  else
    update public.attendance a
       set clock_out_at = now()
     where a.id = (
       select open_row.id
       from public.attendance open_row
       where open_row.employee_id = v_employee.id and open_row.clock_out_at is null
       order by open_row.clock_in_at desc
       limit 1
       for update
     )
    returning * into v_row;
    if not found then
      raise exception 'No open attendance session was found';
    end if;
    insert into public.audit_events(company_id, actor_user_id, entity_type, entity_id, action, metadata)
    values (v_employee.company_id, (select auth.uid()), 'attendance', v_row.id, 'clock_out',
      jsonb_build_object('work_date', v_row.work_date));
  end if;

  return v_row;
end;
$$;

-- Employees can cancel their own pending leave via a narrow RPC. No direct
-- UPDATE policy is added, so clients cannot change decision or ownership fields.
create or replace function public.employee_cancel_leave(request_id uuid)
returns public.leave_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.leave_requests%rowtype;
begin
  update public.leave_requests lr
     set status = 'cancelled', updated_at = now()
   where lr.id = request_id
     and lr.status = 'pending'
     and lr.company_id = (select public.current_company_id())
     and exists (
       select 1
       from public.employees e
       join public.profiles p on p.user_id = e.user_id and p.company_id = e.company_id
       where e.id = lr.employee_id
         and e.user_id = (select auth.uid())
         and e.status = 'active'
         and p.active = true
     )
  returning lr.* into v_row;

  if not found then
    raise exception 'Pending leave request not found for the active employee';
  end if;

  return v_row;
end;
$$;

revoke all on function public.employee_cancel_leave(uuid) from public, anon;
grant execute on function public.employee_cancel_leave(uuid) to authenticated;

-- Maintain updated_at consistently for tables that carry that column.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists employees_set_updated_at on public.employees;
create trigger employees_set_updated_at
  before update on public.employees
  for each row execute function public.set_updated_at();

drop trigger if exists employee_compensation_set_updated_at on public.employee_compensation;
create trigger employee_compensation_set_updated_at
  before update on public.employee_compensation
  for each row execute function public.set_updated_at();

drop trigger if exists leave_requests_set_updated_at on public.leave_requests;
create trigger leave_requests_set_updated_at
  before update on public.leave_requests
  for each row execute function public.set_updated_at();

revoke all on function public.set_updated_at() from public, anon, authenticated;
