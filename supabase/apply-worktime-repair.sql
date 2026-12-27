-- One-time repair for the existing WorkTime project. Review before running.
-- The transaction rolls back on error. No employee data is changed.
begin;

-- pre-repair-snapshot.sql
-- Metadata only. This is not a backup of employee or payroll data.
create schema if not exists worktime_maintenance;
revoke all on schema worktime_maintenance from public, anon, authenticated;
create table if not exists worktime_maintenance.pre_repair_policies as
  select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
  from pg_policies where schemaname='public';
alter table worktime_maintenance.pre_repair_policies enable row level security;
revoke all on worktime_maintenance.pre_repair_policies from public, anon, authenticated;
create table if not exists worktime_maintenance.pre_repair_function_acl as
  select p.oid::regprocedure::text as signature, p.proacl::text as acl
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('log_disciplinary_change','rls_auto_enable');
alter table worktime_maintenance.pre_repair_function_acl enable row level security;
revoke all on worktime_maintenance.pre_repair_function_acl from public, anon, authenticated;


-- migrations/202611250001_hr_rosters_and_documents.sql
-- HR document fields and the application of approved shift changes.
alter table public.disciplinary_records
  add column if not exists form_data jsonb not null default '{}'::jsonb;

create or replace function public.apply_worktime_shift_approval()
returns trigger
language plpgsql
as $$
declare
  v_start date;
  v_shift uuid;
  v_current public.employee_shifts%rowtype;
  v_end date;
begin
  if new.status <> 'approved' or old.status = 'approved' or new.request_type <> 'shift_change' then
    return new;
  end if;
  if coalesce(new.fields->>'effectiveMonth','') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
     or coalesce(new.fields->>'requestedShift','') !~ '^[0-9a-fA-F-]{36}$' then
    raise exception 'Shift approval requires a valid month and shift selection';
  end if;
  v_start := ((new.fields->>'effectiveMonth') || '-01')::date;
  v_shift := (new.fields->>'requestedShift')::uuid;
  if not exists(select 1 from public.shifts where id=v_shift and company_id=new.company_id and active) then
    raise exception 'Selected shift is unavailable';
  end if;
  perform 1 from public.employees where id=new.employee_id and company_id=new.company_id for update;
  select * into v_current from public.employee_shifts
    where employee_id=new.employee_id and company_id=new.company_id
      and effective_from<=v_start and (effective_to is null or effective_to>=v_start)
    order by effective_from desc limit 1;
  if found then
    if v_current.effective_from=v_start then
      update public.employee_shifts set shift_id=v_shift where id=v_current.id;
      return new;
    end if;
    v_end := v_current.effective_to;
    update public.employee_shifts set effective_to=v_start-1 where id=v_current.id;
  else
    select min(effective_from)-1 into v_end from public.employee_shifts
      where employee_id=new.employee_id and company_id=new.company_id and effective_from>v_start;
  end if;
  insert into public.employee_shifts(company_id,employee_id,shift_id,effective_from,effective_to)
    values(new.company_id,new.employee_id,v_shift,v_start,v_end);
  return new;
end;
$$;

drop trigger if exists worktime_apply_shift_approval on public.approval_requests;
create trigger worktime_apply_shift_approval
  after update of status on public.approval_requests
  for each row execute function public.apply_worktime_shift_approval();


-- migrations/202611260001_payroll_adjustment_items.sql
-- Payroll item settings are stored per employee. Issued slips retain a snapshot.
alter table public.employee_compensation
  add column if not exists payroll_adjustments jsonb not null default '[]'::jsonb
  check (jsonb_typeof(payroll_adjustments) = 'array');

alter table public.payroll_records
  add column if not exists adjustments jsonb not null default '[]'::jsonb
  check (jsonb_typeof(adjustments) = 'array');


-- migrations/202612260001_security_hardening.sql
-- Review and apply only after reconciling the hosted migration ledger.
-- No data is deleted. This migration has not been run against the hosted project.
create policy "active account required for profile reads"
  on public.profiles as restrictive for select to authenticated
  using ((select public.current_company_id()) is not null);
create policy "active account required for employee reads"
  on public.employees as restrictive for select to authenticated
  using ((select public.current_company_id()) is not null);
create policy "active account required for compensation reads"
  on public.employee_compensation as restrictive for select to authenticated
  using ((select public.current_company_id()) is not null);

drop policy if exists "members can read published announcements and HR can read drafts" on public.announcements;
create policy "members can read published announcements in display window"
  on public.announcements for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (public.is_company_hr(company_id) or
      (status = 'published' and now() >= display_start and now() < display_end))
  );


-- migrations/202612270001_restrict_trigger_function_execution.sql
-- Trigger functions are invoked by PostgreSQL triggers, not by client RPCs.
-- Revoking client EXECUTE does not disable existing triggers.
revoke all on function public.log_disciplinary_change() from public, anon, authenticated;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;


-- migrations/202612280001_consolidate_read_policies.sql
-- Split the existing authenticated ALL policy into command-specific policies.
-- Preserve the OR of SELECT predicates and the original write checks.
-- Save the original definitions in a non-API schema for rollback.
create schema if not exists worktime_maintenance;
revoke all on schema worktime_maintenance from public, anon, authenticated;
create table if not exists worktime_maintenance.policy_backup (
  tablename text not null, policyname text not null, permissive text not null,
  roles name[] not null, cmd text not null, qual text, with_check text,
  primary key (tablename, policyname)
);
alter table worktime_maintenance.policy_backup enable row level security;
revoke all on worktime_maintenance.policy_backup from public, anon, authenticated;

do $worktime$
declare
  t text;
  p record;
  a record;
  read_predicate text;
  tables text[] := array['announcements','company_settings','departments',
    'disciplinary_records','employee_compensation','employee_shifts',
    'leave_entitlements','payroll_records','shifts'];
begin
  foreach t in array tables loop
    -- Refuse unexpected shapes instead of changing access rules blindly.
    if (select count(*) from pg_policies where schemaname='public' and tablename=t
        and permissive='PERMISSIVE' and roles=array['authenticated']::name[] and cmd='ALL') <> 1
       or exists (select 1 from pg_policies where schemaname='public' and tablename=t
        and permissive='PERMISSIVE' and roles=array['authenticated']::name[]
        and cmd not in ('ALL','SELECT'))
       or exists (select 1 from pg_policies where schemaname='public' and tablename=t
        and policyname in ('worktime_select','worktime_insert','worktime_update','worktime_delete')) then
      raise exception 'Unexpected policy layout on %', t;
    end if;

    insert into worktime_maintenance.policy_backup
      select tablename,policyname,permissive,roles,cmd,qual,with_check from pg_policies
      where schemaname='public' and tablename=t and permissive='PERMISSIVE'
        and roles=array['authenticated']::name[] and cmd in ('ALL','SELECT')
      on conflict (tablename,policyname) do nothing;
    select * into strict a from pg_policies where schemaname='public' and tablename=t
      and permissive='PERMISSIVE' and roles=array['authenticated']::name[] and cmd='ALL';
    select string_agg('('||coalesce(qual,'true')||')',' OR ' order by policyname)
      into read_predicate from pg_policies where schemaname='public' and tablename=t
      and permissive='PERMISSIVE' and roles=array['authenticated']::name[] and cmd in ('ALL','SELECT');
    for p in select policyname from pg_policies where schemaname='public' and tablename=t
      and permissive='PERMISSIVE' and roles=array['authenticated']::name[] and cmd in ('ALL','SELECT') loop
      execute format('drop policy %I on public.%I',p.policyname,t);
    end loop;
    execute format('create policy worktime_select on public.%I for select to authenticated using (%s)',t,read_predicate);
    execute format('create policy worktime_insert on public.%I for insert to authenticated with check (%s)',t,coalesce(a.with_check,a.qual,'true'));
    execute format('create policy worktime_update on public.%I for update to authenticated using (%s) with check (%s)',t,coalesce(a.qual,'true'),coalesce(a.with_check,a.qual,'true'));
    execute format('create policy worktime_delete on public.%I for delete to authenticated using (%s)',t,coalesce(a.qual,'true'));
  end loop;
end
$worktime$;


-- migrations/202612290001_fix_trigger_search_path.sql
-- All object references in the trigger body are schema-qualified.
alter function public.apply_worktime_shift_approval() set search_path = '';


commit;
