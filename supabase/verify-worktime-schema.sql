-- Read-only checks. Run in the Supabase SQL Editor before applying migrations.
with expected(table_name, column_name) as (
  values
    ('disciplinary_records', 'form_data'),
    ('employee_compensation', 'payroll_adjustments'),
    ('payroll_records', 'adjustments')
)
select e.table_name, e.column_name,
       case when c.column_name is null then 'missing' else 'present' end as status,
       c.data_type
from expected e
left join information_schema.columns c
  on c.table_schema = 'public'
 and c.table_name = e.table_name
 and c.column_name = e.column_name
order by e.table_name, e.column_name;

select exists (
  select 1 from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid = t.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'approval_requests'
    and t.tgname = 'worktime_apply_shift_approval'
    and not t.tgisinternal and t.tgenabled <> 'D'
) as shift_approval_trigger_enabled,
to_regclass('supabase_migrations.schema_migrations') is not null as migration_ledger_exists;
