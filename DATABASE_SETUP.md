# WorkTime database starter

This repository contains the original static demo plus a separate Supabase-connected interface. The original demo's browser storage is not connected to the database. The migrations do not create a hosted project or import demo/employee data.

## Development project status

- Organization: `Vandee Online` (Free plan)
- Project: `vandee-worktime-dev`
- Project ref: `anfomjmnpnmghfvthbup`
- Region: Southeast Asia (Singapore)
- Project URL: `https://anfomjmnpnmghfvthbup.supabase.co`
- Initial schema and RLS policies: applied successfully
- Follow-up integrity migration: `supabase/migrations/202611140001_integrity_and_self_service.sql` (created in this review; hosted application status not verified)
- Shared modules schema: `supabase/migrations/202611140002_worktime_modules.sql` (approval requests, announcements, payroll records, company settings, and employee editing)
- Team leave calendar RPC: `supabase/migrations/202611140003_team_leave_calendar.sql` (created in this review; hosted application status not verified)
- Employee profile fields and own salary access: `supabase/migrations/202611150001_employee_profile.sql` (hosted application status not verified)
- Profile change requests: `supabase/migrations/202611200001_profile_change_requests.sql` (adds this request type to the approval workflow; hosted application status not verified)
- Offsite work and distinct overtime approvals: `supabase/migrations/202611230001_outside_work_approval_types.sql` (adds OT on workdays, OT on holidays, holiday work, offsite approval, and offsite time certification; hosted application status not verified)
- Demo parity feature foundation: `supabase/migrations/202611240001_demo_parity_features.sql` (adds half-day leave and attachments, annual leave entitlements, announcement read receipts, HR-only disciplinary records with audit events, department coverage validation, and audited HR clock/correction RPCs; created locally and not applied to the hosted database)
- Browser connection: `supabase-config.js` uses the project URL and publishable key
- Seed data: one Vandee Online company row, 8 departments, and 2 standard shifts
- Attendance and employee rows: still empty; no real employee data was entered

Before using the hosted development project, apply the migrations in order in its SQL Editor, including the demo parity migration. Creating files in this repository does not change the hosted database by itself.

## Why Supabase

The website is currently static and deployed through Vercel. Supabase provides PostgreSQL, user authentication, and a data API that can be connected to a static frontend. The schema uses Row Level Security (RLS) so access rules live in the database as well as in the UI. Never put a Supabase `service_role` or secret key in browser code.

## What this first schema covers

- Vandee Online company record and departments
- Supabase-authenticated user profiles with employee, manager, HR, and admin roles
- Employee directory, with compensation in an HR-only table
- Shift definitions and employee shift assignments
- Attendance records and a database clock-in/clock-out RPC that uses server time
- Leave requests and HR review access
- An audit-event table for future trusted server-side writes

The connected Supabase interface supports email/password sign-in, employee clock-in/out, leave requests and cancellation, HR attendance/leave review, general approvals, announcements, payroll, company settings, shift definitions and assignments, employee create/edit, HR reports with date filters and CSV export. The department leave calendar requires migration 003 and reveals no leave reasons to coworkers. A profile change request form is now present in the connected employee profile, with HR review through the shared approvals page; it requires migration `202611200001_profile_change_requests.sql`. The local interface now shares the demo-style sidebar and includes monthly dashboards, attendance review, announcement acknowledgement, half-day leave, entitlement screens, monthly shift assignment, and discipline/attendance audit workflows. Features added by `202611240001_demo_parity_features.sql` remain unavailable on the hosted database until that migration is applied. The demo and real modes still have differences in data rules and some detail workflows; do not use demo modules for company records.

## Re-create in another development project

1. Create a **development** Supabase project for Vandee Online. Keep the existing demo site separate.
2. In the Supabase SQL Editor, run `supabase/migrations/202611130001_worktime_core.sql`.
3. Run `supabase/migrations/202611140001_integrity_and_self_service.sql` after the core migration.
4. Run `supabase/migrations/202611140002_worktime_modules.sql` after the integrity migration.
5. Run `supabase/migrations/202611140003_team_leave_calendar.sql` after the shared modules migration.
6. Run `supabase/migrations/202611150001_employee_profile.sql` to add contact fields and allow employees to read only their own compensation row.
7. Run `supabase/migrations/202611200001_profile_change_requests.sql` to enable profile change requests in the shared approval table.
8. Run `supabase/migrations/202611230001_outside_work_approval_types.sql` to enable the distinct overtime and offsite work request types.
9. Run `supabase/migrations/202611240001_demo_parity_features.sql` to enable the added leave, announcement, discipline, coverage, and audited attendance features.
10. Confirm all migrations succeeded and inspect **Database → Policies**. RLS is enabled on every public table.
11. Create the company row, departments, and standard shifts with `supabase/seed.sql`. Example company row:

   ```sql
   insert into public.companies (name, legal_name)
   values ('Vandee Online', 'บริษัท วันดี ออนไลน์ จำกัด')
   returning id;
   ```

12. Create a test account through Supabase Auth. Link its Auth user to a `profiles` row and an `employees` row using the SQL Editor while signed in as the database owner. The database enforces that both rows belong to the same company. Set its role to `hr` only for a trusted test account.
13. Verify access with separate employee and HR accounts before entering real employee data.

Do not expose the database owner key or service-role key in the website. A publishable/anon key can be used by a browser only when RLS is enabled and policies have been reviewed.

## Connect the first HR and employee accounts

The project has no employee or profile rows yet. Create an Auth user in **Authentication → Users → Add user**. Then, in **SQL Editor**, replace the UUID placeholders below and run the statements as the database owner. Create an HR account only for a trusted test user. Repeat with `employee` for ordinary staff.

```sql
-- Find the seeded company and department IDs first.
select id, name from public.companies;
select id, name from public.departments order by name;

-- Replace these example UUIDs with the Auth user ID, company ID, and HR department ID.
insert into public.profiles (user_id, company_id, full_name, app_role)
values ('AUTH_USER_UUID'::uuid, 'COMPANY_UUID'::uuid, 'ชื่อผู้ทดสอบ', 'hr');

insert into public.employees (company_id, department_id, user_id, employee_code, full_name, position)
values ('COMPANY_UUID'::uuid, 'HR_DEPARTMENT_UUID'::uuid, 'AUTH_USER_UUID'::uuid,
        'TEST-HR-01', 'ชื่อผู้ทดสอบ', 'HR');
```

The test user can then sign in at the WorkTime site using the email and password set in Supabase Auth.

## Remaining parity work

1. Apply migrations 001–003 to the hosted development database and create the first test accounts above. Application status has not been checked remotely.
2. Add the remaining demo features listed above to the Supabase UI in small modules. Local UI changes must be reviewed in the development project before deployment.
3. Add audited server functions for HR attendance corrections and quick-punch.
4. Validate RLS, cross-role access, clock-in races, backups, and restore before a staff pilot.

The connected “โปรไฟล์ของฉัน” page reads the signed-in user's profile, auth email, employee row, compensation row, and own leave requests. Phone and emergency phone require migration 004 above. Per-type leave entitlements and an absence calculation policy do not exist in the current schema; add an HR-maintained entitlement source by employee and leave type, plus an approved absence policy/calendar source, before showing total/used/remaining balances. Until then the page reports these as unavailable and does not infer absences from missing punches.

## Important limits

- This is a schema foundation, not a production-ready deployment.
- No production project or real employee data has been set up. Accounts must be created and linked to profiles and employees before sign-in works.
- Demo data is stored in the browser and does not synchronize with Supabase. The two modes must be treated as separate data sets until parity work and hosted migrations are complete.
- Review privacy notice, access policy, retention period, backup policy, and PDPA responsibilities with the company before using employee data.
