-- All object references in the trigger body are schema-qualified.
alter function public.apply_worktime_shift_approval() set search_path = '';
