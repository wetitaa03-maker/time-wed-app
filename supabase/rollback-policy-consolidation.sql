-- Immediate rollback of 202612280001 only. Review before running if policies changed later.
begin;
do $rollback$
declare p record; role_list text;
begin
  for p in select distinct tablename from worktime_maintenance.policy_backup loop
    execute format('drop policy if exists worktime_select on public.%I',p.tablename);
    execute format('drop policy if exists worktime_insert on public.%I',p.tablename);
    execute format('drop policy if exists worktime_update on public.%I',p.tablename);
    execute format('drop policy if exists worktime_delete on public.%I',p.tablename);
  end loop;
  for p in select * from worktime_maintenance.policy_backup loop
    select string_agg(quote_ident(r::text),',') into role_list from unnest(p.roles) r;
    execute format('create policy %I on public.%I as %s for %s to %s%s%s',
      p.policyname,p.tablename,p.permissive,p.cmd,role_list,
      case when p.qual is null then '' else ' using ('||p.qual||')' end,
      case when p.with_check is null then '' else ' with check ('||p.with_check||')' end);
  end loop;
end
$rollback$;
commit;
