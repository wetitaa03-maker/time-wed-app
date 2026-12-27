-- Payroll item settings are stored per employee. Issued slips retain a snapshot.
alter table public.employee_compensation
  add column if not exists payroll_adjustments jsonb not null default '[]'::jsonb
  check (jsonb_typeof(payroll_adjustments) = 'array');

alter table public.payroll_records
  add column if not exists adjustments jsonb not null default '[]'::jsonb
  check (jsonb_typeof(adjustments) = 'array');
