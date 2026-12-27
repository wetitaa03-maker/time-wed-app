-- Immediate rollback of the four policy changes in 202612260001 only.
-- This restores the prior announcement visibility and suspended-account access risk.
begin;
drop policy if exists "active account required for profile reads" on public.profiles;
drop policy if exists "active account required for employee reads" on public.employees;
drop policy if exists "active account required for compensation reads" on public.employee_compensation;
drop policy if exists "members can read published announcements in display window" on public.announcements;
do $restore$
declare p record; role_list text;
begin
  select * into strict p from worktime_maintenance.pre_repair_policies
    where schemaname='public' and tablename='announcements'
      and policyname='members can read published announcements and HR can read drafts';
  select string_agg(quote_ident(r::text),',') into role_list from unnest(p.roles) r;
  execute format('create policy %I on public.%I as %s for %s to %s%s%s',
    p.policyname,p.tablename,p.permissive,p.cmd,role_list,
    case when p.qual is null then '' else ' using ('||p.qual||')' end,
    case when p.with_check is null then '' else ' with check ('||p.with_check||')' end);
end
$restore$;
commit;
