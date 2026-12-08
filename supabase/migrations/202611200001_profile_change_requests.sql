-- Add profile change requests to the shared approval workflow.
alter table public.approval_requests
  drop constraint if exists approval_requests_request_type_check;

alter table public.approval_requests
  add constraint approval_requests_request_type_check
  check (request_type in (
    'ot', 'expense_transport', 'expense_meal', 'expense_entertain', 'expense_event',
    'expense_other', 'time_adjust', 'shift_change', 'offday_change', 'document',
    'special_earning', 'profile_change'
  ));
