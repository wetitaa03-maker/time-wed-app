-- Extend the shared approval workflow with distinct overtime and offsite work requests.
-- Apply after 202611200001_profile_change_requests.sql in a development database.

alter table public.approval_requests
  drop constraint if exists approval_requests_request_type_check;

alter table public.approval_requests
  add constraint approval_requests_request_type_check
  check (request_type in (
    'ot', 'ot_workday', 'ot_holiday', 'holiday_work',
    'outside_work', 'time_certification',
    'expense_transport', 'expense_meal', 'expense_entertain', 'expense_event',
    'expense_other', 'time_adjust', 'shift_change', 'offday_change', 'document',
    'special_earning', 'profile_change'
  ));
