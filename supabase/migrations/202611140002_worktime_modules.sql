-- Database storage and row access for the remaining shared WorkTime modules.
-- Apply after 202611140001_integrity_and_self_service.sql.

alter table public.employees
  add column if not exists age smallint check (age is null or age between 18 and 80),
  add column if not exists work_start time,
  add column if not exists work_end time,
  add column if not exists shift_name text,
  add column if not exists work_mode text not null default 'สำนักงาน';

create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  employee_id uuid not null,
  request_type text not null check (request_type in (
    'ot', 'expense_transport', 'expense_meal', 'expense_entertain', 'expense_event',
    'expense_other', 'time_adjust', 'shift_change', 'offday_change', 'document', 'special_earning'
  )),
  fields jsonb not null default '{}'::jsonb check (jsonb_typeof(fields) = 'object'),
  details text not null default '',
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(user_id) on delete set null,
  reviewed_at timestamptz,
  review_reason text,
  result_attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(result_attachments) = 'array'),
  document_completed_at timestamptz,
  document_completed_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (company_id, employee_id) references public.employees(company_id, id) on delete restrict,
  check (jsonb_array_length(attachments) <= 4),
  check (jsonb_array_length(result_attachments) <= 4),
  check (pg_column_size(attachments) <= 3145728),
  check (pg_column_size(result_attachments) <= 3145728)
);
create index if not exists approval_requests_company_status_idx
  on public.approval_requests(company_id, status, created_at desc);
create index if not exists approval_requests_employee_created_idx
  on public.approval_requests(employee_id, created_at desc);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  title text not null check (length(title) between 1 and 200),
  content text not null check (length(content) between 1 and 12000),
  image_url text,
  related_start date,
  related_end date,
  related_start_time time,
  related_end_time time,
  display_start timestamptz not null,
  display_end timestamptz not null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  created_by uuid references public.profiles(user_id) on delete set null,
  updated_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (display_end > display_start),
  check (related_end is null or related_start is null or related_end >= related_start),
  check (related_end_time is null or related_start_time is null or related_end_time > related_start_time),
  check (jsonb_array_length(attachments) <= 3),
  check (pg_column_size(attachments) <= 3145728)
);
create index if not exists announcements_company_display_idx
  on public.announcements(company_id, status, display_start, display_end);

create table if not exists public.payroll_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  employee_id uuid not null,
  pay_period date not null,
  version integer not null check (version > 0),
  base_salary numeric(12,2) not null check (base_salary >= 0),
  special_earnings jsonb not null default '[]'::jsonb check (jsonb_typeof(special_earnings) = 'array'),
  gross_income numeric(12,2) not null check (gross_income >= 0),
  prepared_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  unique (employee_id, pay_period, version),
  foreign key (company_id, employee_id) references public.employees(company_id, id) on delete restrict,
  check (jsonb_array_length(special_earnings) <= 100),
  check (pg_column_size(special_earnings) <= 3145728)
);
create index if not exists payroll_records_company_period_idx
  on public.payroll_records(company_id, pay_period desc);
create index if not exists payroll_records_employee_period_idx
  on public.payroll_records(employee_id, pay_period desc);

create table if not exists public.company_settings (
  company_id uuid primary key references public.companies(id) on delete restrict,
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  annual_leave_quota numeric(5,2) not null default 6 check (annual_leave_quota between 0 and 365),
  updated_at timestamptz not null default now()
);

alter table public.approval_requests enable row level security;
alter table public.announcements enable row level security;
alter table public.payroll_records enable row level security;
alter table public.company_settings enable row level security;

create policy "employees and HR can read scoped approval requests"
  on public.approval_requests for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (exists (
      select 1 from public.employees e
      where e.id = approval_requests.employee_id and e.user_id = (select auth.uid())
    ) or public.is_company_hr(company_id))
  );
create policy "employees can submit their own pending approval requests"
  on public.approval_requests for insert to authenticated
  with check (
    company_id = (select public.current_company_id())
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and review_reason is null
    and result_attachments = '[]'::jsonb
    and document_completed_at is null
    and document_completed_by is null
    and exists (
      select 1 from public.employees e
      where e.id = approval_requests.employee_id
        and e.user_id = (select auth.uid())
        and e.status = 'active'
    )
  );
create policy "HR can review company approval requests"
  on public.approval_requests for update to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));

create policy "members can read published announcements and HR can read drafts"
  on public.announcements for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (status = 'published' or public.is_company_hr(company_id))
  );
create policy "HR can manage company announcements"
  on public.announcements for all to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));

create policy "employees can read their own payroll records and HR can read company payroll"
  on public.payroll_records for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (exists (
      select 1 from public.employees e
      where e.id = payroll_records.employee_id and e.user_id = (select auth.uid())
    ) or public.is_company_hr(company_id))
  );
create policy "HR can manage company payroll records"
  on public.payroll_records for all to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));

create policy "members can read company settings"
  on public.company_settings for select to authenticated
  using (company_id = (select public.current_company_id()));
create policy "HR can manage company settings"
  on public.company_settings for all to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));

grant select, insert, update on public.approval_requests to authenticated;
grant select, insert, update, delete on public.announcements to authenticated;
grant select, insert, update, delete on public.payroll_records to authenticated;
grant select, insert, update, delete on public.company_settings to authenticated;

create or replace function public.hr_save_employee(
  p_employee_id uuid,
  p_department_id uuid,
  p_employee_code text,
  p_full_name text,
  p_nickname text,
  p_age smallint,
  p_position text,
  p_employee_type text,
  p_start_date date,
  p_status text,
  p_monthly_salary numeric,
  p_work_start time,
  p_work_end time,
  p_shift_name text,
  p_work_mode text
)
returns public.employees
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid := (select public.current_company_id());
  v_employee public.employees%rowtype;
begin
  if v_company_id is null or not public.is_company_hr(v_company_id) then
    raise exception 'HR access is required';
  end if;
  if nullif(trim(p_employee_code), '') is null or nullif(trim(p_full_name), '') is null then
    raise exception 'Employee code and full name are required';
  end if;
  if p_monthly_salary is not null and p_monthly_salary < 0 then
    raise exception 'Monthly salary cannot be negative';
  end if;

  if p_employee_id is null then
    insert into public.employees(company_id, department_id, employee_code, full_name, nickname,
      age, position, employee_type, start_date, status, work_start, work_end, shift_name, work_mode)
    values (v_company_id, p_department_id, trim(p_employee_code), trim(p_full_name), nullif(trim(p_nickname), ''),
      p_age, nullif(trim(p_position), ''), coalesce(p_employee_type, 'permanent'), p_start_date,
      coalesce(p_status, 'active'), p_work_start, p_work_end, nullif(trim(p_shift_name), ''),
      coalesce(nullif(trim(p_work_mode), ''), 'สำนักงาน'))
    returning * into v_employee;
  else
    update public.employees e
       set department_id = p_department_id,
           employee_code = trim(p_employee_code),
           full_name = trim(p_full_name),
           nickname = nullif(trim(p_nickname), ''),
           age = p_age,
           position = nullif(trim(p_position), ''),
           employee_type = coalesce(p_employee_type, 'permanent'),
           start_date = p_start_date,
           status = coalesce(p_status, 'active'),
           work_start = p_work_start,
           work_end = p_work_end,
           shift_name = nullif(trim(p_shift_name), ''),
           work_mode = coalesce(nullif(trim(p_work_mode), ''), 'สำนักงาน')
     where e.id = p_employee_id and e.company_id = v_company_id
     returning e.* into v_employee;
    if not found then raise exception 'Employee not found in this company'; end if;
  end if;

  insert into public.employee_compensation(employee_id, monthly_salary, currency_code)
  values (v_employee.id, p_monthly_salary, 'THB')
  on conflict (employee_id) do update set monthly_salary = excluded.monthly_salary, updated_at = now();

  insert into public.audit_events(company_id, actor_user_id, entity_type, entity_id, action, metadata)
  values (v_company_id, (select auth.uid()), 'employee', v_employee.id,
    case when p_employee_id is null then 'employee_create' else 'employee_update' end,
    jsonb_build_object('employee_code', v_employee.employee_code, 'status', v_employee.status));

  return v_employee;
end;
$$;

revoke all on function public.hr_save_employee(uuid, uuid, text, text, text, smallint, text, text, date, text, numeric, time, time, text, text) from public, anon;
grant execute on function public.hr_save_employee(uuid, uuid, text, text, text, smallint, text, text, date, text, numeric, time, time, text, text) to authenticated;

drop trigger if exists approval_requests_set_updated_at on public.approval_requests;
create trigger approval_requests_set_updated_at
  before update on public.approval_requests
  for each row execute function public.set_updated_at();
drop trigger if exists announcements_set_updated_at on public.announcements;
create trigger announcements_set_updated_at
  before update on public.announcements
  for each row execute function public.set_updated_at();
drop trigger if exists company_settings_set_updated_at on public.company_settings;
create trigger company_settings_set_updated_at
  before update on public.company_settings
  for each row execute function public.set_updated_at();
