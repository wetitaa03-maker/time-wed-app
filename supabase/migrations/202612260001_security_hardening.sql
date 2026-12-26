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
