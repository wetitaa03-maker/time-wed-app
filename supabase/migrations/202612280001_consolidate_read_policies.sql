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
