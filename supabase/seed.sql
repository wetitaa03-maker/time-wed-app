-- Development-only seed for Vandee Online. Contains no employee data.
-- Safe to run more than once in sequence.

with company as (
  insert into public.companies (name, legal_name, time_zone)
  select 'Vandee Online', 'บริษัท วันดี ออนไลน์ จำกัด', 'Asia/Bangkok'
  where not exists (
    select 1 from public.companies where name = 'Vandee Online'
  )
  returning id
), existing_company as (
  select id from company
  union all
  select id from public.companies where name = 'Vandee Online'
  limit 1
)
insert into public.departments (company_id, name)
select c.id, d.name
from existing_company c
cross join (values
  ('กราฟิก'), ('การตลาด'), ('สต็อกสินค้า'), ('แอดมิน'),
  ('HR'), ('ธุรการ'), ('บัญชี'), ('IT')
) as d(name)
on conflict (company_id, name) do nothing;

insert into public.shifts (company_id, name, work_start, work_end, late_grace_minutes)
select c.id, s.name, s.work_start::time, s.work_end::time, 0
from public.companies c
cross join (values
  ('กะปกติ', '09:00', '18:00'),
  ('กะเช้า', '08:00', '17:00')
) as s(name, work_start, work_end)
where c.name = 'Vandee Online'
on conflict (company_id, name) do nothing;
