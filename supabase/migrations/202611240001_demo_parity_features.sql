-- Feature parity foundation for the Supabase interface.
-- Apply only after the core, shared-modules, profile-change, and outside-work migrations.
-- This migration creates structure and policies only; it inserts no employee data.

create unique index if not exists announcements_company_id_id_unique
  on public.announcements(company_id, id);

alter table public.leave_requests
  add column if not exists duration_part text not null default 'full'
    check (duration_part in ('full', 'morning', 'afternoon')),
  add column if not exists attachments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(attachments) = 'array');

alter table public.leave_requests
  drop constraint if exists leave_requests_attachments_count_check,
  add constraint leave_requests_attachments_count_check
    check (jsonb_array_length(attachments) <= 3),
  drop constraint if exists leave_requests_attachments_size_check,
  add constraint leave_requests_attachments_size_check
    check (pg_column_size(attachments) <= 3145728),
  drop constraint if exists leave_requests_duration_part_check,
  add constraint leave_requests_duration_part_check
    check (duration_part = 'full' or start_date = end_date);

create table if not exists public.leave_entitlements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  employee_id uuid not null,
  leave_year integer not null check (leave_year between 2000 and 2200),
  leave_type text not null check (length(trim(leave_type)) between 1 and 80),
  total_days numeric(6,2) not null check (total_days between 0 and 366),
  updated_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, leave_year, leave_type),
  foreign key (company_id, employee_id) references public.employees(company_id, id) on delete cascade
);
create index if not exists leave_entitlements_company_year_idx
  on public.leave_entitlements(company_id, leave_year, employee_id);
alter table public.leave_entitlements enable row level security;
create policy "employees can read own leave entitlements and HR can read company entitlements"
  on public.leave_entitlements for select to authenticated
  using (company_id = (select public.current_company_id()) and (
    exists (select 1 from public.employees e where e.id=leave_entitlements.employee_id and e.user_id=(select auth.uid()))
    or public.is_company_hr(company_id)
  ));
create policy "HR can manage company leave entitlements"
  on public.leave_entitlements for all to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));
grant select, insert, update, delete on public.leave_entitlements to authenticated;
drop trigger if exists leave_entitlements_set_updated_at on public.leave_entitlements;
create trigger leave_entitlements_set_updated_at
  before update on public.leave_entitlements
  for each row execute function public.set_updated_at();

create table if not exists public.announcement_reads (
  company_id uuid not null references public.companies(id) on delete cascade,
  announcement_id uuid not null,
  employee_id uuid not null,
  read_at timestamptz not null default now(),
  primary key (announcement_id, employee_id),
  foreign key (company_id, announcement_id) references public.announcements(company_id, id) on delete cascade,
  foreign key (company_id, employee_id) references public.employees(company_id, id) on delete cascade
);
create index if not exists announcement_reads_company_employee_idx
  on public.announcement_reads(company_id, employee_id, read_at desc);
alter table public.announcement_reads enable row level security;
create policy "employees can read their own announcement receipts and HR can read company receipts"
  on public.announcement_reads for select to authenticated
  using (company_id = (select public.current_company_id()) and (
    exists (select 1 from public.employees e where e.id=announcement_reads.employee_id and e.user_id=(select auth.uid()))
    or public.is_company_hr(company_id)
  ));
create policy "employees can acknowledge visible company announcements"
  on public.announcement_reads for insert to authenticated
  with check (
    company_id = (select public.current_company_id())
    and exists (select 1 from public.employees e where e.id=announcement_reads.employee_id and e.user_id=(select auth.uid()) and e.status='active')
    and exists (select 1 from public.announcements a where a.id=announcement_reads.announcement_id and a.company_id=announcement_reads.company_id and a.status='published' and now() between a.display_start and a.display_end)
  );
grant select, insert on public.announcement_reads to authenticated;

create table if not exists public.disciplinary_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  employee_id uuid not null,
  incident_date date not null,
  record_type text not null check (record_type in ('verbal', 'written', 'final_written', 'suspension', 'other')),
  subject text not null check (length(trim(subject)) between 1 and 200),
  details text not null check (length(trim(details)) between 1 and 12000),
  action_taken text not null default '',
  status text not null default 'draft' check (status in ('draft', 'issued', 'acknowledged', 'closed')),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments)='array'),
  acknowledged_at timestamptz,
  created_by uuid references public.profiles(user_id) on delete set null,
  updated_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (company_id, employee_id) references public.employees(company_id, id) on delete restrict,
  check (jsonb_array_length(attachments) <= 3),
  check (pg_column_size(attachments) <= 3145728)
);
create index if not exists disciplinary_records_company_employee_date_idx
  on public.disciplinary_records(company_id, employee_id, incident_date desc);
alter table public.disciplinary_records enable row level security;
create policy "HR can read company disciplinary records"
  on public.disciplinary_records for select to authenticated
  using (public.is_company_hr(company_id));
create policy "HR can manage company disciplinary records"
  on public.disciplinary_records for all to authenticated
  using (public.is_company_hr(company_id))
  with check (public.is_company_hr(company_id));
grant select, insert, update, delete on public.disciplinary_records to authenticated;

create or replace function public.log_disciplinary_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.disciplinary_records%rowtype;
  v_action text;
begin
  if tg_op = 'DELETE' then v_row := old; v_action := 'discipline_delete';
  elsif tg_op = 'INSERT' then v_row := new; v_action := 'discipline_create';
  else v_row := new; v_action := 'discipline_update';
  end if;
  insert into public.audit_events(company_id, actor_user_id, entity_type, entity_id, action, metadata)
  values (v_row.company_id, (select auth.uid()), 'disciplinary_record', v_row.id, v_action,
    jsonb_build_object('employee_id',v_row.employee_id,'record_type',v_row.record_type,'status',v_row.status));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists disciplinary_records_audit on public.disciplinary_records;
create trigger disciplinary_records_audit
  after insert or update or delete on public.disciplinary_records
  for each row execute function public.log_disciplinary_change();
drop trigger if exists disciplinary_records_set_updated_at on public.disciplinary_records;
create trigger disciplinary_records_set_updated_at
  before update on public.disciplinary_records
  for each row execute function public.set_updated_at();

create or replace function public.hr_record_attendance(p_employee_id uuid, p_action text)
returns public.attendance
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid := (select public.current_company_id());
  v_employee public.employees%rowtype;
  v_row public.attendance%rowtype;
  v_work_date date;
  v_time_zone text;
begin
  if v_company_id is null or not public.is_company_hr(v_company_id) then raise exception 'HR access is required'; end if;
  if p_action not in ('clock_in','clock_out') then raise exception 'Unsupported attendance action'; end if;
  select * into v_employee from public.employees where id=p_employee_id and company_id=v_company_id and status='active' for update;
  if not found then raise exception 'Active employee not found in this company'; end if;
  select time_zone into v_time_zone from public.companies where id=v_company_id;
  v_work_date := (now() at time zone v_time_zone)::date;
  if p_action='clock_in' then
    if exists(select 1 from public.attendance where employee_id=p_employee_id and clock_out_at is null) then raise exception 'An attendance session is already open'; end if;
    insert into public.attendance(company_id,employee_id,work_date,clock_in_at,source)
    values(v_company_id,p_employee_id,v_work_date,now(),'hr_entry') returning * into v_row;
  else
    update public.attendance set clock_out_at=now()
     where id=(select id from public.attendance where employee_id=p_employee_id and clock_out_at is null order by clock_in_at desc limit 1 for update)
     returning * into v_row;
    if not found then raise exception 'No open attendance session was found'; end if;
  end if;
  insert into public.audit_events(company_id,actor_user_id,entity_type,entity_id,action,metadata)
  values(v_company_id,(select auth.uid()),'attendance',v_row.id,'hr_'||p_action,jsonb_build_object('employee_id',p_employee_id,'work_date',v_row.work_date));
  return v_row;
end;
$$;
revoke all on function public.hr_record_attendance(uuid,text) from public, anon;
grant execute on function public.hr_record_attendance(uuid,text) to authenticated;

create or replace function public.hr_adjust_attendance(p_attendance_id uuid, p_clock_in_at timestamptz, p_clock_out_at timestamptz, p_reason text)
returns public.attendance
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid := (select public.current_company_id());
  v_before public.attendance%rowtype;
  v_after public.attendance%rowtype;
  v_time_zone text;
begin
  if v_company_id is null or not public.is_company_hr(v_company_id) then raise exception 'HR access is required'; end if;
  if p_clock_in_at is null or (p_clock_out_at is not null and p_clock_out_at < p_clock_in_at) then raise exception 'Invalid attendance time range'; end if;
  if nullif(trim(p_reason),'') is null then raise exception 'A correction reason is required'; end if;
  select * into v_before from public.attendance where id=p_attendance_id and company_id=v_company_id for update;
  if not found then raise exception 'Attendance record not found in this company'; end if;
  select time_zone into v_time_zone from public.companies where id=v_company_id;
  if (p_clock_in_at at time zone v_time_zone)::date<>v_before.work_date then raise exception 'Adjusted clock-in must stay on the attendance work date'; end if;
  update public.attendance set clock_in_at=p_clock_in_at,clock_out_at=p_clock_out_at,source='hr_entry'
  where id=p_attendance_id returning * into v_after;
  insert into public.audit_events(company_id,actor_user_id,entity_type,entity_id,action,metadata)
  values(v_company_id,(select auth.uid()),'attendance',v_after.id,'hr_adjust',jsonb_build_object(
    'reason',trim(p_reason),'before',jsonb_build_object('clock_in_at',v_before.clock_in_at,'clock_out_at',v_before.clock_out_at),
    'after',jsonb_build_object('clock_in_at',v_after.clock_in_at,'clock_out_at',v_after.clock_out_at)));
  return v_after;
end;
$$;
revoke all on function public.hr_adjust_attendance(uuid,timestamptz,timestamptz,text) from public, anon;
grant execute on function public.hr_adjust_attendance(uuid,timestamptz,timestamptz,text) to authenticated;

-- All new leave requests go through this RPC so coverage validation cannot be bypassed by the UI.
drop policy if exists "employees can submit leave requests for themselves" on public.leave_requests;
revoke insert on public.leave_requests from authenticated;

create or replace function public.employee_submit_leave(
  p_leave_type text,
  p_start_date date,
  p_end_date date,
  p_duration_part text default 'full',
  p_reason text default null,
  p_attachments jsonb default '[]'::jsonb
)
returns public.leave_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid := (select public.current_company_id());
  v_employee public.employees%rowtype;
  v_settings jsonb := '{}'::jsonb;
  v_work_days jsonb := '[1,2,3,4,5]'::jsonb;
  v_minimum integer := 1;
  v_total integer;
  v_away integer;
  v_date date;
  v_row public.leave_requests%rowtype;
begin
  if v_company_id is null then raise exception 'Active company profile is required'; end if;
  if nullif(trim(p_leave_type),'') is null or p_start_date is null or p_end_date is null or p_end_date<p_start_date or p_end_date-p_start_date>366 then raise exception 'Invalid leave request'; end if;
  if p_start_date < ((now() at time zone coalesce((select c.time_zone from public.companies c where c.id=v_company_id),'Asia/Bangkok'))::date) then raise exception 'Leave cannot start in the past'; end if;
  if p_duration_part is null or p_duration_part not in ('full','morning','afternoon') or (p_duration_part<>'full' and p_start_date<>p_end_date) then raise exception 'Half-day leave must cover one date'; end if;
  if jsonb_typeof(coalesce(p_attachments,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_attachments,'[]'::jsonb))>3 or pg_column_size(coalesce(p_attachments,'[]'::jsonb))>3145728 then raise exception 'Leave attachments exceed the allowed limit'; end if;
  select * into v_employee from public.employees e where e.user_id=(select auth.uid()) and e.company_id=v_company_id and e.status='active' for update;
  if not found then raise exception 'An active employee profile is required'; end if;
  if exists(select 1 from public.leave_requests r where r.employee_id=v_employee.id and r.status in ('pending','approved') and r.start_date<=p_end_date and r.end_date>=p_start_date) then raise exception 'A leave request already overlaps these dates'; end if;

  select settings into v_settings from public.company_settings where company_id=v_company_id;
  v_work_days := coalesce(v_settings->'work_days',v_work_days);
  if jsonb_typeof(v_work_days)<>'array' then v_work_days := '[1,2,3,4,5]'::jsonb;
  elsif jsonb_array_length(v_work_days)=0 then v_work_days := '[1,2,3,4,5]'::jsonb;
  end if;
  if v_employee.department_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(v_company_id::text||':'||v_employee.department_id::text,0));
    v_minimum := greatest(1,coalesce(nullif((v_settings->'minimum_coverage')->>(v_employee.department_id::text),'')::integer,1));
    select count(*) into v_total from public.employees e where e.company_id=v_company_id and e.department_id=v_employee.department_id and e.status='active';
    for v_date in select generate_series(p_start_date::timestamp,p_end_date::timestamp,interval '1 day')::date loop
      if exists(select 1 from jsonb_array_elements_text(v_work_days) as d(value) where d.value::integer=extract(isodow from v_date)::integer) then
        select count(distinct r.employee_id) into v_away
        from public.leave_requests r join public.employees e on e.id=r.employee_id
        where r.company_id=v_company_id and e.department_id=v_employee.department_id and e.status='active'
          and r.status in ('pending','approved') and r.start_date<=v_date and r.end_date>=v_date;
        if v_total-v_away-1<v_minimum then raise exception 'Department coverage would fall below the required minimum on %',v_date; end if;
      end if;
    end loop;
  end if;

  insert into public.leave_requests(company_id,employee_id,leave_type,start_date,end_date,duration_part,reason,attachments,status)
  values(v_company_id,v_employee.id,trim(p_leave_type),p_start_date,p_end_date,p_duration_part,nullif(trim(p_reason),''),coalesce(p_attachments,'[]'::jsonb),'pending')
  returning * into v_row;
  insert into public.audit_events(company_id,actor_user_id,entity_type,entity_id,action,metadata)
  values(v_company_id,(select auth.uid()),'leave_request',v_row.id,'leave_submit',jsonb_build_object('leave_type',v_row.leave_type,'start_date',v_row.start_date,'end_date',v_row.end_date,'duration_part',v_row.duration_part));
  return v_row;
end;
$$;
revoke all on function public.employee_submit_leave(text,date,date,text,text,jsonb) from public, anon;
grant execute on function public.employee_submit_leave(text,date,date,text,text,jsonb) to authenticated;
