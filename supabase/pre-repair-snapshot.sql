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
