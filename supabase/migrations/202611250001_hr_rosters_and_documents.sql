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
