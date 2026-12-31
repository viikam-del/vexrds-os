# Attendance, Leave & Field Checkpoint Tracking — Design Spec

**Date:** 2026-12-31
**Status:** Final Draft (Ready for User Approval)
**Module:** `src/modules/attendance/`
**Database Migration:** `supabase/migrations/0019_attendance_and_geo.sql`

---

## 1. Intent & Why

VEXRDS OS is meant to be the single source of truth for an industrial printing machinery and consumables team (~10 employees across operations, sales, field engineering, and management, architected for multi-tenant SaaS via `company_id`). Today, the team uses **PagarBook** separately for daily attendance, home-radius rules, leave/holiday approvals, missed-punch overrides, and field travel summaries.

Replacing PagarBook inside VEXRDS OS removes a disconnected tool and unlocks deeper operational context that PagarBook cannot provide: because VEXRDS OS already owns canonical `customers`, `customer_locations`, `service_visits`, `calendar_events`, and `employee_unavailability`, every check-in, stop, and approved leave connects directly to scheduling, dispatch, and live management visibility.

## 2. Goals, Non-Goals & Anti-Goals

### Goals (v1 — Lean PagarBook Replacement)
1. **Daily Attendance (Office & Field):** One check-in / check-out pair per day inside the existing Next.js PWA with **live camera selfie capture** (no gallery upload), timestamp, and GPS coordinates.
2. **Inverse Home Geofence (Home Exclusion Zone):** Admin configures each employee's home address, coordinates, and exclusion radius (company default + per-employee override). **Check-in is hard-blocked inside** the employee's home exclusion radius and accepted outside it. **Check-out inside the home exclusion radius is allowed with a flagged warning** (`checkout_inside_home_radius`) so late-returning field staff still close their day cleanly while flagging it for admin review. Optional office allowed-radius modes (`office_and_home`, `office_only`) support office-only staff.
3. **Admin Attendance Controls:** Daily muster roll and monthly grid with manual overrides (`present`, `half_day`, `absent`, `paid_leave`, `unpaid_leave`, `holiday`, `week_off`) plus independent `is_late` and `is_field_duty` flags when someone misses a punch or needs correction, with required reason and immutable audit logging.
4. **Leave & Holiday Management:** Company holiday calendar (`public`, `optional`, `company`), calendar-year (Jan–Dec) leave balances (allowing negative balances with clear warnings), employee leave/holiday requests routed through `approval_requests`, and atomic syncing of approved leaves into `employee_unavailability` so Calendar conflict detection and Dispatch Board block automatically.
5. **Active Field Checkpoint Tracking & Route Summary:** Employees tap **Check In → Start Travel → Check in at Stop → Leave Stop → Check Out** (integrated with Engineer `My Day` and a general mobile Attendance screen for sales/ops). System computes a daily `Start → Customer A (duration) → Customer B (duration) → Unknown stop (> threshold) → End` timeline matched against geocoded `customer_locations`, overlaid with scheduled `calendar_events` and `service_visits`.
6. **Monthly CA/Payroll Export:** Permission-gated CSV export of monthly attendance register suitable for external payroll processing / CA review.
7. **Future-Ready Seams:** Schema reserves `verification_status` / `verification_score` on checkpoints (for future AI face matching) and `source` (`pwa_manual`, `visit_sync`, `native_bg`) on GPS checkpoints (so a thin native background-tracking companion can feed the same table later with zero rewrite).

### Non-Goals (Explicitly Deferred)
- Continuous passive background GPS tracking when the phone screen is locked or browser is closed (requires a native mobile companion app; PWA cannot do this reliably on iOS Safari or Android Chrome).
- True offline selfie + GPS blob queueing via IndexedDB (v1 uses **retry-safe online idempotent submission** via `client_sync_id`; dead-zone punches use regularization requests).
- Automated AI face matching / anti-spoofing liveness detection against reference photos.
- Full statutory payroll, salary/CTC computation, PF/ESI/TDS filings, tax declarations, or payslip PDFs.
- Fuel / travel km expense reimbursement claims (deferred beyond v1).
- Split-shift / multiple check-in-out intervals per day (v1 is strictly one `check_in`/`check_out` pair per day).
- Automated comp-off accrual or employee opt-in workflows for optional holidays.
- Interactive Google Maps polyline UI, Google Places autocomplete, or PostgreSQL PostGIS spatial indexes (zero mandatory paid map API keys in v1).

### Anti-Goals (Would Make This a Failure Even If It Technically Works)
- Exposing employee home addresses, home coordinates, or attendance selfies to unauthorized coworkers — **only Management / Admin** (holders of `attendance.view_pii`) and the employee themselves may view home PII or selfies.
- Blocking legitimate employees from closing their day or starting work silently without a clear message and regularization request path.
- Breaking existing Calendar, Dispatch, or `My Day` workflows, or creating a second competing leave/unavailability table out of sync with `employee_unavailability` (or letting standard employees bypass `leave_requests` by inserting `type = 'leave'` directly into `employee_unavailability`).
- Using gallery uploads (`<input type="file">`) for selfies, defeating live attendance proof.

## 3. Constraints & Codebase Facts

- **Stack:** Next.js 16.5.1 App Router, React 19, TypeScript, Tailwind CSS v4, Zod v4, Supabase PostgreSQL + Auth + Storage + Realtime, Vitest.
- **PWA today:** `public/sw.js` is a 13-line pass-through service worker for installability; no native wrapper (Capacitor/Expo) and no maps SDK in `package.json`.
- **Sequential migrations:** `0001`–`0018` are shipped and immutable. Schema changes go in `supabase/migrations/0019_attendance_and_geo.sql`.
- **Tenant & Auth invariants:** All server code derives identity via `getCurrentAuthContext()` / `requirePermission()` in `src/core/auth/context.ts`. Every business table has `company_id` with RLS `TO authenticated` using `(select auth.uid())` / `private.current_company_id()` / `private.current_employee_id()` / `private.has_permission(...)`. `audit_logs` remains append-only.
- **React 19 ESLint rule:** Avoid synchronous `setState` inside `useEffect`.
- **Existing storage RLS (`0004_rls_and_storage.sql`):** Existing buckets (`company-attachments`, `knowledge-base`, `avatars`) allow any authenticated user in the same `company_id` to read all objects. **Attendance selfies must NOT use those buckets.**
- **Existing `approval_requests` (`0003`, `0004`, `0013`, `0014`):** Currently enforces `request_type IN ('conflict_override', 'assignment_approval', 'record_change', 'admin_action')`, gates `UPDATE` and `guard_approval_request_update()` and `list_company_approver_ids()` on `admin.approve`, and prevents non-approvers from self-approving.
- **Existing `employee_unavailability` (`0004`):** Currently allows self-insert/edit/delete including `type = 'leave'`, and requires `admin.edit` (which `head_engineer` lacks) to manage others' rows. Migration `0019` addresses both.
- **Existing `customer_locations` (`0004`, `0005`):** Currently requires `customers.edit` to update; `field_engineer` does not have `customers.edit`. Migration `0019` adds a narrow geo-only RPC so engineers can pin unpinned sites safely.
- **Existing geo state:** `customer_locations`, `employees`, and `companies.address` currently store text addresses only — zero `lat`/`lng` columns exist yet.
- **Existing timezone:** `companies.timezone` defaults to `'Asia/Kolkata'`. All day bucketing (`attendance_date DATE`) uses the company's timezone, not UTC.

## 4. Approaches Considered

| Approach | Summary | Tradeoffs | Decision |
|---|---|---|---|
| **A. Dedicated `attendance` module + lightweight Haversine geo math** | New `src/modules/attendance/` module mirroring `src/modules/crm/`, `0019_attendance_and_geo.sql`, privacy-isolated `employee_attendance_profiles`, private `attendance-selfies` bucket, pure TS Haversine matching for route summary. | Cleanest privacy boundary, zero paid vendor keys, minimal complexity for ~10 employees & hundreds of customers, clean seams for Maps / AI face match / native tracker later. No drawn map polyline or automatic reverse-geocoding in v1. | **Selected** |
| **B. Bolt onto `employees`, `calendar`, and `service`** | Store home coords on `employees`, punches on `calendar_events`/`service_visits`, reuse `employee_unavailability` for attendance states. | Fewer new files initially, but leaks home addresses via `employees`, misuses time-block table as a daily muster roll, and lacks a visit anchor for sales/ops staff. | Rejected |
| **C. Approach A + PostGIS + Google Maps SDK from day one** | Same module/tables plus PostGIS `GEOGRAPHY` columns, interactive map polyline, Places autocomplete, server-side reverse geocoding. | Nicest map UX immediately, but adds Google Cloud billing/API key dependency, heavier mobile bundle, and PostGIS overhead unnecessary at ~10-user scale. | Deferred (can layer on top of A later) |

A separate HR microservice or syncing back to PagarBook was also dropped because it defeats the single-source-of-truth goal.

## 5. Architecture & Data Model (`0019_attendance_and_geo.sql`)

### 5.1 Permissions & Navigation
Add `"attendance"` to `APP_MODULES` in `src/core/auth/permissions.ts` and seed permissions in `public.permissions`:
- `attendance.view_own` — View own attendance history, route summary, leave balances, and holidays.
- `attendance.punch` — Check in/out and log field checkpoints.
- `attendance.view_team` — View attendance status and field route summaries (**no** home addresses, home coordinates, or selfies) for **direct reports** (`employees.reporting_manager_id = current_employee_id()`).
- `attendance.view_all` — View company-wide attendance muster roll and field route summaries (**no** home PII or selfies unless also holding `attendance.view_pii`).
- `attendance.view_pii` — View employee home addresses, home coordinates, and signed selfie URLs (strictly Admin / Management).
- `attendance.manage` — Configure policies, employee home coordinates/exclusion radii, holidays, leave balances, rollout date, and manual attendance overrides.
- `attendance.approve` — Approve/reject leave requests and attendance regularization requests (scoped to direct reports when held with `view_team` only, or company-wide when held with `view_all` / `admin.approve`).
- `attendance.export` — Export monthly attendance CSV for payroll/CA.

Default role seeding (applied idempotently for existing companies and inside `private.bootstrap_company_defaults`):
- `management_admin`: **all** `attendance.*` permissions (including `view_all`, `view_pii`, `manage`, `approve`, `export`).
- `head_engineer`: `view_own`, `punch`, `view_team`, `approve` (can view attendance status & routes and approve leave/regularizations for their direct reports; **cannot** view home addresses, home coords, or selfies, and cannot view sales/ops/admin).
- `field_engineer`, `sales_rep`, `operations_coordinator`: `view_own`, `punch`.

Sidebar entries in `src/components/layout/nav-config.ts`:
- **Attendance** (`/attendance`) — personal Check In / Out, active checkpoints, My History, My Leave Requests & Holidays (all staff).
- **Attendance Admin** (`/admin/attendance`) — live Today board, Daily/Monthly Muster Roll, Route Summaries, Leave & Regularization queue, Holidays, Policies & Home Geofence Setup, CSV Export (visible to holders of `attendance.view_team`, `attendance.view_all`, `attendance.approve`, or `attendance.manage`, with tabs gated individually by permission).

### 5.2 Database Schema Changes

1. **Extend `public.customer_locations`** (nullable columns, zero breaking changes):
   - `lat DOUBLE PRECISION CHECK (lat IS NULL OR lat BETWEEN -90 AND 90)`
   - `lng DOUBLE PRECISION CHECK (lng IS NULL OR lng BETWEEN -180 AND 180)`
   - `geofence_radius_m INTEGER NOT NULL DEFAULT 150 CHECK (geofence_radius_m BETWEEN 20 AND 5000)`
   - `geo_source TEXT CHECK (geo_source IS NULL OR geo_source IN ('manual', 'gps_capture', 'map_link', 'geocoded'))`
   - `geo_updated_at TIMESTAMPTZ`
   - Partial index on `(company_id) WHERE deleted_at IS NULL AND lat IS NOT NULL AND lng IS NOT NULL`.
   - **Narrow geo-only RPC:** `public.pin_customer_location_coords(p_location_id UUID, p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION, p_geo_source TEXT)` (`SECURITY DEFINER`, `SET search_path = ''`): verifies same `company_id`, `customers.view`, and `attendance.punch`, and updates **only** `lat`, `lng`, `geo_source`, `geo_updated_at` **only when `lat IS NULL AND lng IS NULL`**. Updating existing pins still requires `customers.edit`.

2. **`public.attendance_policies`** (one row per `company_id`, `UNIQUE (company_id)`):
   - `rollout_date DATE NOT NULL DEFAULT CURRENT_DATE` (days prior to `max(rollout_date, employee.joining_date)` never count as `absent` in rollups/CSV)
   - `office_name TEXT`, `office_address TEXT`
   - `office_lat DOUBLE PRECISION`, `office_lng DOUBLE PRECISION`
   - `office_radius_m INTEGER NOT NULL DEFAULT 200 CHECK (office_radius_m BETWEEN 20 AND 5000)`
   - `default_home_exclusion_radius_m INTEGER NOT NULL DEFAULT 300 CHECK (default_home_exclusion_radius_m BETWEEN 50 AND 10000)`
   - `default_attendance_mode TEXT NOT NULL DEFAULT 'home_exclusion_only' CHECK (default_attendance_mode IN ('home_exclusion_only', 'office_and_home', 'office_only', 'unrestricted'))`
   - `shift_grace_minutes INTEGER NOT NULL DEFAULT 15 CHECK (shift_grace_minutes BETWEEN 0 AND 180)`
   - `half_day_threshold_minutes INTEGER NOT NULL DEFAULT 240 CHECK (half_day_threshold_minutes BETWEEN 60 AND 720)`
   - `full_day_threshold_minutes INTEGER NOT NULL DEFAULT 420 CHECK (full_day_threshold_minutes BETWEEN 120 AND 960)`
   - `unknown_stop_threshold_minutes INTEGER NOT NULL DEFAULT 15 CHECK (unknown_stop_threshold_minutes BETWEEN 5 AND 240)`
   - `max_gps_accuracy_m INTEGER NOT NULL DEFAULT 250 CHECK (max_gps_accuracy_m BETWEEN 20 AND 2000)`
   - `require_selfie_on_punch BOOLEAN NOT NULL DEFAULT true`
   - `default_annual_leave_quota JSONB NOT NULL DEFAULT '{"casual": 12, "sick": 6, "earned": 12}'::jsonb`
   - `updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL`, `created_at`, `updated_at`.
   - **RLS:** `SELECT` allowed for all active company employees (non-PII operational defaults); writes restricted to `attendance.manage`.

3. **`public.employee_attendance_profiles`** (privacy-isolated from `public.employees`; `PRIMARY KEY (employee_id)`):
   - `company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE`
   - `employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE`
   - `joining_date DATE` (nullable; falls back to `attendance_policies.rollout_date`)
   - `home_address TEXT`
   - `home_lat DOUBLE PRECISION`, `home_lng DOUBLE PRECISION`
   - `home_exclusion_radius_m INTEGER` (nullable; falls back to `attendance_policies.default_home_exclusion_radius_m`)
   - `attendance_mode TEXT` (nullable; falls back to `attendance_policies.default_attendance_mode`)
   - `reference_selfie_path TEXT` (reserved for future AI face verification)
   - `updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL`, `created_at`, `updated_at`.
   - **Strict PII RLS:** `SELECT` allowed **only** for `employee_id = private.current_employee_id()` OR `private.has_permission('attendance', 'view_pii')` OR `private.has_permission('attendance', 'manage')`. `INSERT`/`UPDATE`/`DELETE` restricted to `private.has_permission('attendance', 'manage')`. (`head_engineer` with `view_team` alone cannot read this table.)

4. **`public.attendance_days`** (one canonical row per employee per company-local date; `UNIQUE (company_id, employee_id, attendance_date)`):
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `company_id`, `employee_id`
   - `attendance_date DATE NOT NULL` (computed in `companies.timezone`)
   - `status TEXT NOT NULL CHECK (status IN ('present', 'half_day', 'absent', 'paid_leave', 'unpaid_leave', 'holiday', 'week_off'))`
   - `computed_status TEXT` (original system-derived status before any manual override)
   - `is_late BOOLEAN NOT NULL DEFAULT false`
   - `is_field_duty BOOLEAN NOT NULL DEFAULT false`
   - `leave_portion TEXT NOT NULL DEFAULT 'none' CHECK (leave_portion IN ('none', 'full', 'first_half', 'second_half'))`
   - `leave_pay_type TEXT CHECK (leave_pay_type IS NULL OR leave_pay_type IN ('paid', 'unpaid'))`
   - `check_in_at TIMESTAMPTZ`, `check_out_at TIMESTAMPTZ`
   - `worked_minutes INTEGER NOT NULL DEFAULT 0 CHECK (worked_minutes >= 0)`
   - `late_minutes INTEGER NOT NULL DEFAULT 0 CHECK (late_minutes >= 0)`
   - `is_flagged BOOLEAN NOT NULL DEFAULT false`
   - `flags TEXT[] NOT NULL DEFAULT '{}'` (e.g., `missing_home_coords`, `low_gps_accuracy`, `checkout_inside_home_radius`, `missing_checkout`, `short_hours`, `punched_on_non_working_day`, `punched_on_leave`, `manual_override`)
   - `is_manual_override BOOLEAN NOT NULL DEFAULT false`
   - `override_reason TEXT`
   - `overridden_by UUID REFERENCES public.employees(id) ON DELETE SET NULL`
   - `overridden_at TIMESTAMPTZ`
   - `source_leave_request_id UUID` (FK added after `leave_requests`)
   - `notes TEXT`
   - `created_at`, `updated_at`.
   - **RLS:** `SELECT` allowed for self, direct reports when holding `attendance.view_team`, or company-wide when holding `attendance.view_all` / `attendance.manage`. Writes happen via Server Actions / `SECURITY DEFINER` RPCs using verified context (`INSERT`/`UPDATE` own only for check-in/out; `attendance.manage` for manual overrides). No hard deletes.

5. **`public.location_checkpoints`** (append-only log of attendance punches & field stops):
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `company_id`, `employee_id`
   - `attendance_day_id UUID REFERENCES public.attendance_days(id) ON DELETE SET NULL`
   - `attendance_date DATE NOT NULL`
   - `checkpoint_type TEXT NOT NULL CHECK (checkpoint_type IN ('check_in', 'travel_start', 'stop_arrive', 'stop_leave', 'check_out', 'manual_ping'))`
   - `source TEXT NOT NULL DEFAULT 'pwa_manual' CHECK (source IN ('pwa_manual', 'visit_sync', 'native_bg'))`
   - `captured_at TIMESTAMPTZ NOT NULL`
   - `server_received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())`
   - `lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90)`
   - `lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180)`
   - `accuracy_m NUMERIC(8,2)`
   - `distance_from_home_m NUMERIC(10,2)` (masked/omitted in server responses unless caller is self or holds `attendance.view_pii` so `view_team` cannot triangulate home location)
   - `distance_from_office_m NUMERIC(10,2)`
   - `matched_customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL`
   - `matched_customer_location_id UUID REFERENCES public.customer_locations(id) ON DELETE SET NULL`
   - `matched_distance_m NUMERIC(10,2)`
   - `service_visit_id UUID REFERENCES public.service_visits(id) ON DELETE SET NULL`
   - `calendar_event_id UUID REFERENCES public.calendar_events(id) ON DELETE SET NULL`
   - `label TEXT` (optional employee label for non-customer stop, e.g. "Hardware supplier")
   - `selfie_storage_path TEXT` (in `attendance-selfies` bucket; omitted from API responses unless self or `attendance.view_pii`)
   - `verification_status TEXT NOT NULL DEFAULT 'not_checked' CHECK (verification_status IN ('not_checked', 'pending', 'verified', 'mismatch', 'failed'))`
   - `verification_score NUMERIC(5,4)` (nullable; reserved for future AI face match)
   - `geofence_result TEXT NOT NULL DEFAULT 'allowed' CHECK (geofence_result IN ('allowed', 'flagged', 'blocked_override'))`
   - `flags TEXT[] NOT NULL DEFAULT '{}'`
   - `client_sync_id TEXT` (unique index on `(company_id, client_sync_id) WHERE client_sync_id IS NOT NULL` — idempotency for retry-safe online submissions)
   - `notes TEXT`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())`.
   - **Append-only RLS:** No `UPDATE` or `DELETE` policies for `authenticated`. `SELECT` self, direct reports (`attendance.view_team`), or company-wide (`attendance.view_all` / `attendance.manage`). `INSERT` self (`employee_id = private.current_employee_id()` + `attendance.punch`). Server projections strip `selfie_storage_path` and `distance_from_home_m` whenever the caller lacks `attendance.view_pii` and is not the employee.

6. **`public.company_holidays`** (`UNIQUE (company_id, holiday_date)`):
   - `id`, `company_id`, `holiday_date DATE NOT NULL`, `name TEXT NOT NULL`, `holiday_type TEXT NOT NULL DEFAULT 'public' CHECK (holiday_type IN ('public', 'optional', 'company'))`, `is_active BOOLEAN NOT NULL DEFAULT true`, `created_by`, `created_at`, `updated_at`.
   - Note: `public` and `company` holidays automatically exclude dates from leave `days_count` and show as `holiday` on unpunched days. `optional` holidays are informational only in v1 (employees submit a leave request if taking them).
   - **RLS:** `SELECT` all active employees in company; `INSERT`/`UPDATE`/`DELETE` restricted to `attendance.manage`.

7. **`public.leave_requests`**:
   - `id`, `company_id`, `employee_id`
   - `leave_type TEXT NOT NULL CHECK (leave_type IN ('casual', 'sick', 'earned', 'unpaid', 'comp_off'))`
   - `start_date DATE NOT NULL`, `end_date DATE NOT NULL`, `CHECK (end_date >= start_date)`
   - `is_half_day BOOLEAN NOT NULL DEFAULT false`
   - `half_day_period TEXT CHECK (half_day_period IS NULL OR half_day_period IN ('first_half', 'second_half'))`
   - `days_count NUMERIC(4,1) NOT NULL CHECK (days_count > 0)` (computed excluding `public`/`company` holidays and disabled working days; `0.5` when `is_half_day = true`)
   - `reason TEXT NOT NULL`
   - `status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'))`
   - `approval_request_id UUID REFERENCES public.approval_requests(id) ON DELETE SET NULL`
   - `unavailability_id UUID REFERENCES public.employee_unavailability(id) ON DELETE SET NULL`
   - `decided_by UUID REFERENCES public.employees(id) ON DELETE SET NULL`
   - `decision_note TEXT`, `decided_at TIMESTAMPTZ`
   - `created_at`, `updated_at`.
   - Trigger prevents non-approvers from self-approving (matching `0014_harden_rls_and_atomic_ops.sql`).

8. **`public.leave_balances`** (`UNIQUE (company_id, employee_id, year, leave_type)`):
   - `id`, `company_id`, `employee_id`, `year SMALLINT NOT NULL` (**calendar year Jan–Dec**), `leave_type TEXT NOT NULL`, `allocated_days NUMERIC(5,1) NOT NULL DEFAULT 0`, `carried_forward_days NUMERIC(5,1) NOT NULL DEFAULT 0`, `used_days NUMERIC(5,1) NOT NULL DEFAULT 0`, `updated_at`.
   - **Negative balances are allowed** (`allocated_days + carried_forward_days - used_days` may drop below `0` — UI displays a clear warning badge to both requester and approver).
   - `comp_off` balances are adjusted manually by `attendance.manage` in v1.

9. **Core table & function updates for clean approvals / unavailability integration:**
   - Widen `public.approval_requests.request_type` CHECK constraint to add `'leave_request'` and `'attendance_regularization'`.
   - Update `guard_approval_request_update()` (`0014`), `approval_requests_update_approver` RLS (`0004`), and `list_company_approver_ids()` (`0013`) so `'leave_request'` and `'attendance_regularization'` recognize `attendance.approve` (in addition to `admin.approve`), while keeping existing approval types gated strictly on `admin.approve`.
   - Tighten `employee_unavailability` write RLS (`0004`) so standard employees can **no longer** self-insert/edit/delete rows where `type = 'leave'` directly (preventing bypass of `leave_requests`). `training` and `blocked` remain self-manageable.
   - Add atomic `SECURITY DEFINER` RPCs in `0019` (matching `0014` conventions):
     - `public.decide_leave_request(p_leave_request_id UUID, p_decision TEXT, p_decision_note TEXT)` — atomically checks `attendance.approve` (scoped to direct reports if `view_team` only, or company-wide with `view_all` / `admin.approve`), forbids self-approval, updates `leave_requests` + `approval_requests`, inserts/removes `employee_unavailability`, updates `leave_balances.used_days`, upserts/clears `attendance_days` (preserving `leave_portion` and `leave_pay_type`), and writes `audit_logs`.
     - `public.decide_attendance_regularization(p_approval_request_id UUID, p_decision TEXT, p_decision_note TEXT)` — atomically checks approver scope, forbids self-approval, updates `approval_requests`, applies the requested `attendance_days` override (marking `is_manual_override = true`, `override_reason`, `overridden_by`, `overridden_at`), and writes `audit_logs`.
   - Mirror the two new `request_type` values in `src/modules/approvals/schemas.ts` and `src/modules/approvals/service.ts` so `/management/approvals` renders entity labels/links and delegates decisions to the RPCs above.

10. **New Private Storage Bucket: `attendance-selfies`**:
    - `public = false`, `file_size_limit = 5242880` (5 MB), `allowed_mime_types = ARRAY['image/jpeg', 'image/webp']`.
    - Path convention: `<company_id>/<employee_id>/<YYYY-MM-DD>/<checkpoint_uuid>.jpg`
    - Strict Storage RLS policies:
      - `INSERT`: `bucket_id = 'attendance-selfies'` AND folder `[1] = current_company_id()` AND folder `[2] = current_employee_id()`.
      - `SELECT`: `bucket_id = 'attendance-selfies'` AND folder `[1] = current_company_id()` AND (`folder[2] = current_employee_id()` OR `has_permission('attendance', 'view_pii')`).
      - No `UPDATE` or `DELETE` policy for `authenticated` (tamper-proof proof records).
    - Server generates short-lived signed URLs (5 min) only after verifying `self` or `attendance.view_pii`.

### 5.3 Inverse Geofence Evaluation Rules (Pure TS Helper: `src/modules/attendance/geofence.ts`)

1. Calculate Haversine distance (`distanceMeters`) between punch `(lat, lng)` and:
   - Employee `home_lat/home_lng` (if configured)
   - Company `office_lat/office_lng` (if configured)
   - All geocoded `customer_locations` in `company_id` (nearest match within `customer_location.geofence_radius_m`)
2. Evaluate by `checkpoint_type` and effective `attendance_mode`:
   - **Intermediate checkpoints (`travel_start`, `stop_arrive`, `stop_leave`, `manual_ping`):** Never geofence-blocked. Record distances and customer match only.
   - **`check_in`:**
     - `home_exclusion_only` (default): if `home_lat/lng` present AND `distance_from_home_m < effective_home_exclusion_radius_m` → **HARD BLOCK** with clear distance message and link to submit an `attendance_regularization` / WFH request. If `home_lat/lng` missing → **ALLOW with flag `missing_home_coords`**.
     - `office_and_home`: must pass home exclusion check **AND** be within `office_radius_m` of office (else hard block).
     - `office_only`: must be within `office_radius_m` of office (else hard block).
     - `unrestricted`: always allowed.
   - **`check_out`:**
     - Inside home exclusion radius (`home_exclusion_only` / `office_and_home`) → **ALLOW with flagged warning** (`flags` includes `checkout_inside_home_radius`, `geofence_result = 'flagged'`, `is_flagged = true`). Surfaces in Admin review so the day closes cleanly without forcing `missing_checkout`.
     - Outside office radius when `office_only` / `office_and_home` → **ALLOW with flagged warning** (`checkout_outside_office_radius`).
3. GPS accuracy check:
   - If `accuracy_m > policy.max_gps_accuracy_m` → add flag `low_gps_accuracy` (for `check_in` inside home radius, keep hard block to prevent noisy-GPS bypass; show "Move to open sky and retry or request manual review").
4. **Server is authoritative:** Server always recomputes `distance_from_home_m`, `distance_from_office_m`, `geofence_result`, and customer match server-side — never trusts client-submitted distances or match IDs.

### 5.4 Daily Route & Stop Summary (`src/modules/attendance/route-summary.ts`)

Pure TypeScript function taking a day's `location_checkpoints` + geocoded `customer_locations` + day's `calendar_events` + `service_visits` + `attendance_policies.unknown_stop_threshold_minutes`:
- Orders checkpoints chronologically by `captured_at`.
- Pairs `stop_arrive` → `stop_leave` (or next checkpoint / `check_out` if `stop_leave` wasn't tapped) to compute stop dwell duration.
- Classifies each segment/stop:
  - **Customer stop** (matched `customer_location_id` → displays Customer name, location name, dwell duration, linked `service_visit` / `calendar_event` if any).
  - **Office stop** (within `office_radius_m`).
  - **Unknown stop** (unmatched coordinates, flagged if duration `>= unknown_stop_threshold_minutes`, showing dwell time, optional employee label, lat/lng coordinates, and a direct "Open in Google Maps" external link).
- Overlays **Planned vs. Actual**: shows scheduled `calendar_events` / `service_visits` for the day that had **no matching stop** ("Scheduled but not visited") and customer stops that had **no scheduled event/visit** ("Unscheduled visit").
- Computes total straight-line displacement (labeled clearly as "approx. straight-line km" so nobody mistakes it for odometer km).

### 5.5 Attendance Day Calculation, Half-Days & Unpunched Day Synthesis
- **One check-in / check-out pair per day:** Attempting a second `check_in` on the same day returns a clear conflict error ("Already checked in today"). Attempting `check_out` without a `check_in` returns a validation error.
- **On `check_in`:**
  - Compute `attendance_date` in `companies.timezone`.
  - If existing day row is `holiday`, `week_off`, or already has `leave_portion = 'full'`, **allow check-in with flag** (`punched_on_non_working_day` or `punched_on_leave`) without silently mutating approved leaves/balances — admin reviews and adjusts if needed.
  - Compare `captured_at` to employee's effective working hours (`employees.working_hours_override ?? companies.working_hours`) + `policy.shift_grace_minutes` to set `is_late` and `late_minutes`.
  - Set `is_field_duty = true` if office coords are configured and check-in is outside `office_radius_m`, OR if employee is `is_field_eligible` and logs a `travel_start` / `stop_arrive` checkpoint during the day. (Default `home_exclusion_only` with no office coords configured sets `status = 'present'` and only flips `is_field_duty = true` once travel/stop checkpoints occur.)
- **On `check_out`:**
  - Compute `worked_minutes = floor((check_out - check_in) / 60s)`.
  - If not manually overridden:
    - `< half_day_threshold_minutes` (default 240 min) → `status = 'half_day'`.
    - `>= half_day_threshold_minutes` and `< full_day_threshold_minutes` (default 420 min) → `status = 'present'` with `flags` adding `'short_hours'` and `is_flagged = true`.
    - `>= full_day_threshold_minutes` → `status = 'present'`.
    - If `leave_portion IN ('first_half', 'second_half')` is already set, preserve `leave_portion` + `leave_pay_type` alongside worked status (so half-day paid/unpaid leave never collides with working `< 240 min`).
- **Unpunched day synthesis (pure TS helper in `src/modules/attendance/calculations.ts`, no cron required):**
  - For dates between `max(policy.rollout_date, profile.joining_date ?? policy.rollout_date)` and **yesterday** (in `companies.timezone`), any date with no `attendance_days` row synthesizes dynamically in the Muster Roll & CSV export as:
    - `holiday` if matching active `company_holidays` (`public` or `company`),
    - `week_off` if day is disabled in employee's effective `working_hours`,
    - `absent` otherwise.
  - Dates before `max(rollout_date, joining_date)` render as `n/a` (not counted as `absent`).
  - Today before shift end renders as `not_punched` (not `absent`); open prior days without `check_out_at` carry the `missing_checkout` badge.
- **Manual override (`attendance.manage`):** sets `status` (plus optional `is_late`, `is_field_duty`, `leave_portion`, `leave_pay_type`), `is_manual_override = true`, `override_reason` (min 5 chars), `overridden_by`, `overridden_at`, preserves `computed_status`, and writes immutable `audit_logs` entry with previous/new values.

### 5.6 UI Surfaces & Live Camera Flow
- **Selfie Capture (`src/components/modules/attendance/selfie-capture.tsx`):**
  - Uses `navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } } })` — NO gallery file picker.
  - Compresses via `<canvas>` to JPEG (~0.75 quality, max 800px edge → typically 40–90 KB).
  - Properly stops all camera tracks on capture/unmount.
  - Handles camera permission denial / insecure context clearly with actionable instructions.
- **Geo Pin Input (`src/components/modules/attendance/geo-pin-input.tsx`):**
  - Reused on `customer_locations` edit form, `employee_attendance_profiles`, and `attendance_policies` (office location).
  - Supports: (a) **Use Current Location**, (b) direct `lat`/`lng` input, (c) **Parse Google Maps URL** helper (extracts `@lat,lng`, `?q=lat,lng`, `ll=lat,lng`, `!3dlat!4dlng` client-side in pure TS — no API key needed).
- **Employee Workspace (`/attendance`):** Mobile-first tabs (`Today`, `History`, `Leaves & Holidays`).
- **Engineer `My Day` Integration (`/service/my-day`):** Subtle Check-In status bar at top + opportunistic non-blocking `visit_sync` checkpoint when tapping `Start Travel` / `Arrived` / `Completed` + "Save site pin?" button when arriving at an unpinned customer site (calls `pin_customer_location_coords`).
- **Admin Workspace (`/admin/attendance`):** Permission-gated tabs:
  - `Today / Live Board` (with selfie thumbnails rendered **only** for `attendance.view_pii` holders)
  - `Muster Roll (Monthly Grid)` (click cell to inspect/override; **Export CSV** for `attendance.export`)
  - `Field Route Summaries` (date + employee picker, planned vs. actual overlay, Google Maps links per stop)
  - `Leave & Regularization Queue` (also mirrored in `/management/approvals`)
  - `Setup` (`attendance.manage` only: policy + `rollout_date`, office coords, holiday CRUD, employee home addresses/coords/joining date/exclusion radius/mode, annual leave balance overrides)

### 5.7 Monthly CSV Export (`GET /api/attendance/export?month=YYYY-MM`)
- Server-verified `attendance.export` permission; neutralizes CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r` prefix escaping).
- One row per active employee with **mutually exclusive primary day buckets plus orthogonal flag columns** so CA totals always add up cleanly:
  - Identity: `Employee Code`, `Name`, `Designation`
  - Mutually exclusive day counts (sum = eligible working calendar days in month): `Full Days Worked` (`status = 'present'`), `Half Days Worked` (`status = 'half_day'` without leave), `Paid Leave Days` (incl. `0.5` for paid half-day leave), `Unpaid Leave Days` (incl. `0.5` for unpaid half-day leave), `Holidays`, `Week Offs`, `Absent`
  - Orthogonal indicators: `Late Days` (`is_late = true`), `Field Duty Days` (`is_field_duty = true`), `Short Hours Days` (`short_hours` flag), `Missing Checkouts`, `Flagged Punches`, `Manual Overrides`, `Total Worked Hours`

## 6. Architect Calls (Confirmed Defaults — Please Double-Check While Reading)

1. **Unconfigured home coordinates:** Employees without `home_lat`/`home_lng` set yet are **allowed** to punch in with a `missing_home_coords` flag so rollout never locks out staff before admin finishes setup.
2. **Solo-admin self-leave:** Normal `approval_requests` forbid self-approval (preserving migration `0014`). A sole Management Admin records their own leave via `attendance.manage` manual day override.
3. **One check-in/out pair per day + online retry-safe punches:** No split shifts or IndexedDB offline selfie queue in v1; `client_sync_id` prevents duplicate rows on weak-signal retries.
4. **Punching on leave/holiday/week-off:** Allowed with a flag (`punched_on_leave` / `punched_on_non_working_day`) rather than silently mutating approved leaves or balances.
5. **Short hours vs. half-day:** `< 240 min` sets `half_day`; `240–419 min` keeps `present` with a `short_hours` flag; `>= 420 min` is clean `present`.
6. **Optional holidays & comp-off:** `optional` holidays are informational only in v1 (not auto-applied to all staff); `comp_off` balances are manual admin adjustments.
7. **Unpunched-day cutoff:** `rollout_date` on `attendance_policies` + `joining_date` on `employee_attendance_profiles` prevent pre-rollout, pre-joining, and in-progress today cells from counting as `absent`.
8. **Direct `employee_unavailability` leave writes blocked:** Standard employees can no longer insert/edit/delete `type = 'leave'` directly in `employee_unavailability` so Calendar and leave balances always stay synchronized.
9. **Narrow geo-only customer pin RPC:** `pin_customer_location_coords` lets field engineers save coordinates on **unpinned** customer sites without granting `customers.edit`.
10. **Working-hours source:** Reuses `employees.working_hours_override ?? companies.working_hours` (already in migration `0002`) rather than adding a duplicate shift table.
11. **Selfie compression:** JPEG compressed client-side to max 800px / 0.75 quality (~40–90 KB) in private bucket `attendance-selfies` (5 MB cap, no overwrite/delete by staff).
12. **Visit sync non-blocking:** `visit_sync` checkpoints from `My Day` are best-effort so poor signal never blocks updating a service ticket.

## 7. Security, Privacy & Testing Notes

- **RLS isolation test matrix (minimum 4 scenarios):**
  - `field_engineer` / `sales_rep` cannot read another employee's `employee_attendance_profiles`, `attendance_days`, `location_checkpoints`, or `attendance-selfies` signed URLs.
  - `head_engineer` (`view_team`, **no** `view_pii`) can view status and route summaries for direct reports, **cannot** read `employee_attendance_profiles`, **cannot** read `attendance-selfies` signed URLs, and **cannot** view sales/ops/admin rows; API responses strip `distance_from_home_m` and `selfie_storage_path`.
  - Standard employees cannot write `attendance_policies`, `company_holidays`, `attendance_days` overrides, or `employee_unavailability` rows with `type = 'leave'`.
  - Non-approver cannot self-approve a `leave_request` or `attendance_regularization`, and `head_engineer` cannot approve requests for non-direct reports.
  - Cross-company isolation (`company_id`) enforced on every new table, RPC, and storage policy.
- **Unit tests (Vitest):**
  - `geofence.test.ts`: Haversine accuracy, `check_in` inverse home hard-block, `check_out` inside home allowed + flagged warning, intermediate checkpoints unblocked, `office_and_home` / `office_only` / `unrestricted`, missing home coords flag, customer-location nearest match, Google Maps URL parser.
  - `route-summary.test.ts`: chronological grouping, dwell-time pairing (with and without `stop_leave`), unknown-stop threshold flagging, planned-vs-actual overlay.
  - `calculations.test.ts`: timezone-safe `attendance_date` (`Asia/Kolkata`), calendar-year (Jan–Dec) leave bucketing, negative balance allowance, `days_count` excluding `public`/`company` holidays & week-offs (not `optional`), `is_late` + `is_field_duty` + `leave_portion` orthogonal flags, `short_hours` vs `half_day`, `rollout_date`/`joining_date` synthesis, CSV formula-injection escaping and mutually exclusive totals.

## 8. Left to the Builder

- Exact Tailwind styling, icons, responsive breakpoints, and component decomposition (following `DESIGN_SYSTEM.md` and existing `src/components/modules/` patterns).
- Exact pagination/loading skeletons and empty states.
- Updating `src/core/db/types.ts` and Zod schemas in `src/modules/attendance/schemas.ts`.
- Updating `src/modules/approvals/` and `src/components/layout/nav-config.ts`.
