-- Trigger functions are invoked by PostgreSQL triggers, not by client RPCs.
-- Revoking client EXECUTE does not disable existing triggers.
revoke all on function public.log_disciplinary_change() from public, anon, authenticated;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
