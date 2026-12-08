-- WorkTime core schema for Supabase/PostgreSQL.
-- Apply this migration to a NEW development project first. Do not paste production data here.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text not null,
  time_zone text not null default 'Asia/Bangkok',
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  full_name text not null,
  app_role text not null default 'employee'
    check (app_role in ('employee', 'manager', 'hr', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, name)
);

create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  department_id uuid,
  user_id uuid unique references public.profiles(user_id) on delete set null,
  employee_code text not null,
  full_name text not null,
  nickname text,
  position text,
  employee_type text not null default 'permanent'
    check (employee_type in ('permanent', 'part_time', 'intern', 'contractor')),
  start_date date,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, employee_code),
  constraint employees_department_company_fk
    foreign key (company_id, department_id)
    references public.departments(company_id, id)
);

-- Keep compensation data separate so employees cannot read it through their own profile.
create table if not exists public.employee_compensation (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  monthly_salary numeric(12,2) check (monthly_salary is null or monthly_salary >= 0),
  currency_code text not null default 'THB' check (currency_code = 'THB'),
  updated_at timestamptz not null default now()
);

create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  name text not null,
  work_start time not null,
  work_end time not null,
  late_grace_minutes integer not null default 0 check (late_grace_minutes between 0 and 240),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, name)
);

create table if not exists public.employee_shifts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  employee_id uuid not null,
  shift_id uuid not null,
  effective_from date not null,
  effective_to date,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from),
  foreign key (company_id, employee_id) references public.employees(company_id, id) on delete cascade,
  foreign key (company_id, shift_id) references public.shifts(company_id, id) on delete restrict
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  employee_id uuid not null,
  work_date date not null,
  clock_in_at timestamptz not null,
  clock_out_at timestamptz,
  source text not null default 'web' check (source in ('web', 'hr_entry', 'import')),
  created_at timestamptz not null default now(),
  check (clock_out_at is null or clock_out_at >= clock_in_at),
  unique (employee_id, work_date),
  foreign key (company_id, employee_id) references public.employees(company_id, id) on delete restrict
);

create index if not exists attendance_company_work_date_idx
  on public.attendance(company_id, work_date desc);
create index if not exists attendance_employee_work_date_idx
  on public.attendance(employee_id, work_date desc);

create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  employee_id uuid not null,
  leave_type text not null,
  start_date date not null,
  end_date date not null,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references public.profiles(user_id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  foreign key (company_id, employee_id) references public.employees(company_id, id) on delete restrict
);

create index if not exists leave_requests_company_status_idx
  on public.leave_requests(company_id, status, start_date);
create index if not exists leave_requests_employee_created_idx
  on public.leave_requests(employee_id, created_at desc);

-- Audit events intentionally store action metadata, not full employee/financial row contents.
create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists audit_events_company_occurred_idx
  on public.audit_events(company_id, occurred_at desc);

create or replace function public.current_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.company_id
  from public.profiles as p
  where p.user_id = (select auth.uid()) and p.active = true
  limit 1
$$;

create or replace function public.is_company_hr(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as p
    where p.user_id = (select auth.uid())
      and p.company_id = target_company_id
      and p.active = true
      and p.app_role in ('hr', 'admin')
  )
$$;

revoke all on function public.current_company_id() from public, anon;
revoke all on function public.is_company_hr(uuid) from public, anon;
grant execute on function public.current_company_id() to authenticated;
grant execute on function public.is_company_hr(uuid) to authenticated;

alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.departments enable row level security;
alter table public.employees enable row level security;
alter table public.employee_compensation enable row level security;
alter table public.shifts enable row level security;
alter table public.employee_shifts enable row level security;
alter table public.attendance enable row level security;
alter table public.leave_requests enable row level security;
alter table public.audit_events enable row level security;

create policy "company members can read their company"
  on public.companies for select to authenticated
  using (id = (select public.current_company_id()));

create policy "users can read their own profile or HR can read company profiles"
  on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or public.is_company_hr(company_id));

create policy "members can read company departments"
  on public.departments for select to authenticated
  using (company_id = (select public.current_company_id()));
create policy "HR can manage company departments"
  on public.departments for all to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));

create policy "employees can read their own row and HR can read company employees"
  on public.employees for select to authenticated
  using (user_id = (select auth.uid()) or public.is_company_hr(company_id));
create policy "HR can insert company employees"
  on public.employees for insert to authenticated
  with check (public.is_company_hr(company_id));
create policy "HR can update company employees"
  on public.employees for update to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));
create policy "HR can delete company employees"
  on public.employees for delete to authenticated
  using (public.is_company_hr(company_id));

create policy "HR can read compensation"
  on public.employee_compensation for select to authenticated
  using (exists (
    select 1 from public.employees e
    where e.id = employee_compensation.employee_id
      and public.is_company_hr(e.company_id)
  ));
create policy "HR can manage compensation"
  on public.employee_compensation for all to authenticated
  using (exists (
    select 1 from public.employees e
    where e.id = employee_compensation.employee_id
      and public.is_company_hr(e.company_id)
  ))
  with check (exists (
    select 1 from public.employees e
    where e.id = employee_compensation.employee_id
      and public.is_company_hr(e.company_id)
  ));

create policy "members can read company shifts"
  on public.shifts for select to authenticated
  using (company_id = (select public.current_company_id()));
create policy "HR can manage company shifts"
  on public.shifts for all to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));

create policy "employees can read their own shift assignments and HR can read company assignments"
  on public.employee_shifts for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (exists (
      select 1 from public.employees e
      where e.id = employee_shifts.employee_id and e.user_id = (select auth.uid())
    ) or public.is_company_hr(company_id))
  );
create policy "HR can manage company shift assignments"
  on public.employee_shifts for all to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));

create policy "employees can read own attendance and HR can read company attendance"
  on public.attendance for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (exists (
      select 1 from public.employees e
      where e.id = attendance.employee_id and e.user_id = (select auth.uid())
    ) or public.is_company_hr(company_id))
  );
-- No direct INSERT/UPDATE/DELETE policies for attendance. Clock events must use the database RPC below;
-- HR corrections will be added as an audited RPC before the HR UI is connected.

create policy "employees can read own leave and HR can read company leave"
  on public.leave_requests for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (exists (
      select 1 from public.employees e
      where e.id = leave_requests.employee_id and e.user_id = (select auth.uid())
    ) or public.is_company_hr(company_id))
  );
create policy "employees can submit leave requests for themselves"
  on public.leave_requests for insert to authenticated
  with check (
    company_id = (select public.current_company_id())
    and status = 'pending'
    and decided_by is null
    and exists (
      select 1 from public.employees e
      where e.id = leave_requests.employee_id
        and e.user_id = (select auth.uid())
        and e.status = 'active'
    )
  );
create policy "HR can update company leave requests"
  on public.leave_requests for update to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));

create policy "HR can read company audit events"
  on public.audit_events for select to authenticated
  using (public.is_company_hr(company_id));
-- Audit events are written by trusted server functions only; no client write policy is granted.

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
  if action not in ('clock_in', 'clock_out') then
    raise exception 'Unsupported clock action';
  end if;

  select e.* into v_employee
  from public.employees e
  join public.profiles p on p.user_id = e.user_id and p.company_id = e.company_id
  where e.user_id = (select auth.uid())
    and e.status = 'active'
    and p.active = true;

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

revoke all on function public.employee_clock(text) from public, anon;
grant execute on function public.employee_clock(text) to authenticated;

grant select on public.companies, public.profiles, public.departments, public.employees,
  public.shifts, public.employee_shifts, public.attendance, public.leave_requests,
  public.audit_events to authenticated;
grant insert, update, delete on public.departments, public.employees, public.shifts,
  public.employee_shifts to authenticated;
grant select, insert, update, delete on public.employee_compensation to authenticated;
grant insert, update on public.leave_requests to authenticated;
grant usage, select on sequence public.audit_events_id_seq to authenticated;

