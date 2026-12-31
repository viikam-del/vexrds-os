# Attendance, Leave & Field Checkpoint Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a lean PagarBook replacement inside VEXRDS OS with daily selfie+GPS attendance, inverse home geofence enforcement, admin muster roll & manual overrides, calendar-year leave/holiday management synced with `employee_unavailability`, active field checkpoint route summaries, and CA-ready monthly CSV exports.

**Architecture:** Dedicated `src/modules/attendance/` module mirroring `src/modules/crm/`, backed by sequential migration `supabase/migrations/0019_attendance_and_geo.sql` with strict tenant + PII RLS isolation (`attendance.view_pii` strictly Admin/Management) and a private append-only `attendance-selfies` storage bucket. All geofence math, day bucketing, unpunched-day synthesis, route matching, and CSV formatting live in pure TypeScript helpers with Vitest unit tests under `src/__tests__/`.

**Tech Stack:** Next.js 16.5.1 (App Router), React 19, TypeScript, Tailwind CSS v4, Zod v4, Supabase (PostgreSQL + RLS + Storage + Realtime), Vitest.

**Spec:** [2026-12-31-attendance-and-field-tracking-design.md](file:///d:/AG/VEXRDS%20OS/docs/superpowers/specs/2026-12-31-attendance-and-field-tracking-design.md)

## Global Constraints

- Shipped migrations `0001`–`0018` are immutable; all schema changes go in `supabase/migrations/0019_attendance_and_geo.sql`.
- All tenant queries scope explicitly by `company_id`, keep RLS enabled `TO authenticated` using `(select auth.uid())` / `private.current_company_id()` / `private.current_employee_id()` / `private.has_permission(...)`, and keep `audit_logs` append-only.
- Home addresses, home coordinates, `distance_from_home_m`, and selfie paths/signed URLs are strictly restricted to the employee themselves and `attendance.view_pii` holders (default: `management_admin` only). `head_engineer` gets `attendance.view_team` (direct reports only, zero PII/selfies).
- `check_in` inside home exclusion radius is **hard-blocked** (`home_exclusion_only` / `office_and_home`); `check_out` inside home exclusion radius is **allowed with a flagged warning** (`checkout_inside_home_radius`). Intermediate checkpoints are never geofence-blocked.
- Leave year is calendar year (`Jan–Dec`), negative paid leave balances are **allowed** with UI warnings, and `public`/`company` holidays (not `optional`) exclude dates from `days_count`.
- Strictly one `check_in` / `check_out` pair per day, retry-safe online idempotency via `client_sync_id` (no IndexedDB offline selfie queue in v1).
- Selfies must use live `getUserMedia` camera capture (no `<input type="file">`), compressed to JPEG max 800px / 0.75 quality, stored in private bucket `attendance-selfies` (5 MB cap, no `UPDATE`/`DELETE` policies for `authenticated`).
- Avoid synchronous `setState` inside `useEffect` (React 19 ESLint rule `react-hooks/set-state-in-effect`).
- All Vitest suites live under `src/__tests__/**/*.test.ts` per `vitest.config.mts`.
- On Windows PowerShell 5.1, chain shell commands with `; if ($LASTEXITCODE -eq 0) { ... }`. Run `npm run check` (`typecheck && lint && test`).

## Review Focus

1. **IST midnight rollover bug:** A punch at `2026-12-31T19:00:00Z` is `2027-01-01 00:30 IST` in `Asia/Kolkata` — `attendance_date` and `leave_balances.year` must resolve to `2027-01-01` / `2027`, never `2026-12-31`. (Pinned in Task 3.)
2. **Noisy GPS spoof near home:** An employee 80m from home reporting `accuracy_m = 600` during `check_in` must still be hard-blocked with the `low_gps_accuracy` hint, never waved through because of poor accuracy. (Pinned in Task 2.)
3. **PII triangulation via `view_team`:** `head_engineer` calling the route/attendance service for a direct report must never receive `selfie_storage_path`, `home_lat`/`home_lng`, or `distance_from_home_m` even on raw checkpoint payloads. (Pinned in Task 5.)
4. **CSV formula injection & double-counted half-days:** Employee names/reasons starting with `=`, `+`, `-`, `@`, `\t`, `\r` must be escaped, and a day with `0.5` paid leave + `0.5` worked must sum to `1.0` eligible day across primary buckets in the CA export. (Pinned in Task 3.)
5. **Unclosed `stop_arrive` checkpoint:** If a field engineer taps `stop_arrive` at Customer A and later taps `check_out` (skipping `stop_leave`), dwell duration must pair against `check_out` instead of dropping the stop or showing `0 min`. (Pinned in Task 4.)

---

## File Structure Map

- **Database & Core:**
  - Create: `supabase/migrations/0019_attendance_and_geo.sql`
  - Modify: `src/core/auth/permissions.ts` (`APP_MODULES` + `"attendance"`)
  - Modify: `src/core/db/types.ts` (new attendance/leave/geo row interfaces)
- **Attendance Module (`src/modules/attendance/`):**
  - Create: `geofence.ts` (pure Haversine, inverse geofence evaluator, customer matcher, Google Maps URL parser)
  - Create: `calculations.ts` (pure timezone bucketing, leave day counter, late/short-hours/half-day rules, unpunched-day synthesis, CSV builder & formula escaping)
  - Create: `route-summary.ts` (pure chronological stop pairing, customer/office/unknown classification, planned-vs-actual overlay, straight-line km)
  - Create: `schemas.ts` (Zod schemas)
  - Create: `service.ts` (server queries/mutations, PII stripping, signed URL helper, RPC wrappers, audit logs, notifications)
  - Create: `actions.ts` (`"use server"` actions returning `ActionResult<T>`)
- **API & Existing Module Integration:**
  - Create: `src/app/api/attendance/export/route.ts`
  - Create: `src/app/api/attendance/selfie-url/route.ts`
  - Modify: `src/modules/approvals/schemas.ts`, `src/modules/approvals/service.ts`
  - Modify: `src/modules/customers/schemas.ts`, `src/modules/customers/service.ts` (optional `lat`/`lng`/`geofence_radius_m`/`geo_source` on `customer_locations`)
- **UI Components & Routes:**
  - Create: `src/components/modules/attendance/selfie-capture.tsx`
  - Create: `src/components/modules/attendance/geo-pin-input.tsx`
  - Create: `src/components/modules/attendance/employee-attendance-client.tsx`
  - Create: `src/components/modules/attendance/admin-attendance-client.tsx`
  - Create: `src/components/modules/attendance/muster-roll-grid.tsx`
  - Create: `src/components/modules/attendance/route-summary-panel.tsx`
  - Create: `src/components/modules/attendance/attendance-setup-panel.tsx`
  - Create: `src/app/(workspace)/attendance/page.tsx`
  - Create: `src/app/(workspace)/admin/attendance/page.tsx`
  - Modify: `src/components/layout/nav-config.ts`
  - Modify: `src/components/modules/customers/customer-360-client.tsx`
  - Modify: `src/app/(workspace)/service/my-day/page.tsx`, `src/components/modules/service/engineer-workspace-client.tsx`
- **Unit Tests (`src/__tests__/`):**
  - Create: `attendance-permissions.test.ts`
  - Create: `attendance-geofence.test.ts`
  - Create: `attendance-calculations.test.ts`
  - Create: `attendance-route-summary.test.ts`
  - Create: `attendance-schemas.test.ts`

---

### Task 1: Database Migration `0019_attendance_and_geo.sql`, Types & Permissions

**Files:**
- Create: `supabase/migrations/0019_attendance_and_geo.sql`
- Modify: `src/core/auth/permissions.ts:3-12`
- Modify: `src/core/db/types.ts` (append attendance interfaces + extend `CustomerLocationRow` with optional geo fields)
- Test: `src/__tests__/attendance-permissions.test.ts`

**Interfaces:**
- Produces: SQL tables `attendance_policies`, `employee_attendance_profiles`, `attendance_days`, `location_checkpoints`, `company_holidays`, `leave_requests`, `leave_balances`; extended `customer_locations` columns; RPCs `pin_customer_location_coords(uuid, double precision, double precision, text)`, `decide_leave_request(uuid, text, text)`, `decide_attendance_regularization(uuid, text, text)`; private bucket `attendance-selfies`; TS types `AttendanceMode`, `AttendanceStatus`, `LeaveType`, `LeavePortion`, `LeavePayType`, `CheckpointType`, `CheckpointSource`, `VerificationStatus`, `GeofenceResult`, `AttendancePolicyRow`, `EmployeeAttendanceProfileRow`, `AttendanceDayRow`, `LocationCheckpointRow`, `CompanyHolidayRow`, `LeaveRequestRow`, `LeaveBalanceRow`.

- [ ] **Step 1: Write failing permission test `src/__tests__/attendance-permissions.test.ts`**
  - Assert `APP_MODULES` includes `"attendance"`.
  - Assert `resolveEffectivePermissions` for `management_admin` includes all 8 keys (`attendance.view_own`, `punch`, `view_team`, `view_all`, `view_pii`, `manage`, `approve`, `export`).
  - Assert `head_engineer` role grants (`view_own`, `punch`, `view_team`, `approve`) do **not** include `attendance.view_pii`, `attendance.view_all`, `attendance.manage`, or `attendance.export`.
  - Assert explicit `deny` override on `attendance.view_pii` removes it even if role grants it.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/__tests__/attendance-permissions.test.ts`
  - Expected: FAIL (`APP_MODULES` does not contain `"attendance"`).

- [ ] **Step 3: Write `supabase/migrations/0019_attendance_and_geo.sql`**
  - Follow Spec §5.1–§5.2 exactly:
    1. Alter `public.customer_locations` adding nullable `lat`, `lng`, `geofence_radius_m` (default 150, check 20–5000), `geo_source`, `geo_updated_at`, partial geo index, and `pin_customer_location_coords` RPC (`SECURITY DEFINER`, `SET search_path = ''`, requires same `company_id`, `customers.view`, `attendance.punch`, updates only when `lat IS NULL AND lng IS NULL`).
    2. Create `attendance_policies`, `employee_attendance_profiles`, `attendance_days`, `location_checkpoints`, `company_holidays`, `leave_requests`, `leave_balances` with all CHECK constraints, unique constraints, indexes, and `private.set_updated_at()` triggers.
    3. Add unique partial index on `location_checkpoints(company_id, client_sync_id) WHERE client_sync_id IS NOT NULL` and FK `attendance_days.source_leave_request_id -> leave_requests(id) ON DELETE SET NULL`.
    4. Seed the 8 `attendance.*` permissions idempotently into `public.permissions`; assign role grants for existing companies and update `private.bootstrap_company_defaults(uuid)`.
    5. Enable RLS on all 7 new tables `TO authenticated` with policies matching Spec §5.2 (`employee_attendance_profiles` SELECT strictly self / `view_pii` / `manage`; `location_checkpoints` append-only with no UPDATE/DELETE; `attendance_days` scoped to self / direct reports for `view_team` / company for `view_all` or `manage`).
    6. Widen `approval_requests.request_type` CHECK to include `'leave_request'` and `'attendance_regularization'`. Update `approval_requests_update_approver` RLS (`0004`), `guard_approval_request_update()` (`0014`), and `list_company_approver_ids()` (`0013`) so those two types accept `attendance.approve` OR `admin.approve` while preserving `admin.approve` for existing types.
    7. Tighten `employee_unavailability` write RLS so non-admin employees cannot self-insert/edit/delete rows where `type = 'leave'`.
    8. Create `decide_leave_request(p_leave_request_id, p_decision, p_decision_note)` and `decide_attendance_regularization(p_approval_request_id, p_decision, p_decision_note)` (`SECURITY DEFINER`, `SET search_path = ''`), enforcing non-self-approval, approver scope (direct report when `view_team` only, company-wide with `view_all`/`admin.approve`), atomic sync to `employee_unavailability`, `leave_balances`, `attendance_days`, and `audit_logs`.
    9. Insert private storage bucket `attendance-selfies` (`public = false`, `5242880`, `image/jpeg`, `image/webp`) with INSERT (`folder[1]=company`, `folder[2]=self`) and SELECT (`folder[1]=company` AND (`folder[2]=self` OR `attendance.view_pii`)) and zero UPDATE/DELETE policies.

- [ ] **Step 4: Update `src/core/auth/permissions.ts` and `src/core/db/types.ts`**
  - Add `"attendance"` to `APP_MODULES`.
  - Add optional geo fields to `CustomerLocationRow` and add all new row interfaces matching `0019` column names.

- [ ] **Step 5: Run permission test + typecheck**
  - Run: `npx vitest run src/__tests__/attendance-permissions.test.ts; if ($LASTEXITCODE -eq 0) { npm run typecheck }`
  - Expected: PASS.

- [ ] **Step 6: Commit**
  - Run: `git add supabase/migrations/0019_attendance_and_geo.sql src/core/auth/permissions.ts src/core/db/types.ts src/__tests__/attendance-permissions.test.ts && git commit -m "feat(attendance): add migration 0019, RLS, RPCs, permissions, and types"`

---

### Task 2: Pure Geo, Inverse Geofence & Google Maps URL Parser

**Files:**
- Create: `src/modules/attendance/geofence.ts`
- Test: `src/__tests__/attendance-geofence.test.ts`

**Interfaces:**
- Produces:
  - `haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number`
  - `parseGoogleMapsCoords(input: string): { lat: number; lng: number } | null`
  - `findNearestCustomerLocation(point: { lat: number; lng: number }, locations: GeocodedCustomerLocation[]): CustomerLocationMatch | null`
  - `evaluatePunchGeofence(params: EvaluateGeofenceInput): GeofenceEvaluation` (returns `{ allowed: boolean; geofenceResult: GeofenceResult; blockReason: string | null; flags: string[]; distanceFromHomeM: number | null; distanceFromOfficeM: number | null; customerMatch: CustomerLocationMatch | null }`)

- [ ] **Step 1: Write failing test `src/__tests__/attendance-geofence.test.ts`**
  - `haversineMeters`: returns `0` for identical points; matches known Mumbai→Pune (~118 km ± 2 km) and short ~250 m offsets accurately.
  - `parseGoogleMapsCoords`: parses `@19.0760,72.8777,15z`, `?q=19.0760,72.8777`, `ll=19.0760,72.8777`, `!3d19.0760!4d72.8777`, raw `"19.0760, 72.8777"`, and rejects invalid coords (`91,0` or plain text).
  - `evaluatePunchGeofence`:
    - `check_in` + `home_exclusion_only` inside 300 m home radius → `allowed: false`, clear message containing distances.
    - `check_in` + `home_exclusion_only` 350 m away → `allowed: true`, `geofenceResult: "allowed"`.
    - `check_in` + `home_exclusion_only` with missing home coords → `allowed: true`, `flags` contains `"missing_home_coords"`.
    - `check_in` 80 m from home with `accuracyM: 600` (`maxGpsAccuracyM: 250`) → **Review Focus #2:** still `allowed: false` AND `flags` contains `"low_gps_accuracy"`.
    - `check_out` inside home exclusion radius → `allowed: true`, `geofenceResult: "flagged"`, `flags` contains `"checkout_inside_home_radius"`.
    - `travel_start`, `stop_arrive`, `stop_leave`, `manual_ping` inside home radius → `allowed: true`, `geofenceResult: "allowed"`.
    - `office_and_home`: blocks inside home, blocks outside office on `check_in`, flags outside office on `check_out` (`"checkout_outside_office_radius"`).
    - `office_only` & `unrestricted` behave per Spec §5.3.
    - Matches nearest customer location within its `geofence_radius_m`; returns `null` when outside all radii.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/__tests__/attendance-geofence.test.ts`
  - Expected: FAIL (`Cannot find module '@/modules/attendance/geofence'`).

- [ ] **Step 3: Implement `src/modules/attendance/geofence.ts`**
  - Pure Earth radius `6371000` m Haversine formula, URL regex parser supporting all four Google Maps patterns plus bare `lat,lng`, nearest-match within each location's `geofence_radius_m`, and exact Spec §5.3 evaluation matrix.

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/__tests__/attendance-geofence.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - Run: `git add src/modules/attendance/geofence.ts src/__tests__/attendance-geofence.test.ts && git commit -m "feat(attendance): add pure geofence, Haversine, and map URL helpers"`

---

### Task 3: Pure Attendance Calculations, Unpunched Day Synthesis & CSV Export

**Files:**
- Create: `src/modules/attendance/calculations.ts`
- Test: `src/__tests__/attendance-calculations.test.ts`

**Interfaces:**
- Produces:
  - `getCompanyLocalDate(isoTimestamp: string, timezone: string): string` (`YYYY-MM-DD`)
  - `getCalendarYear(dateStr: string): number`
  - `getLocalDayOfWeek(dateStr: string): string` (`"monday"`..`"sunday"`)
  - `countWorkingLeaveDays(params: { startDate: string; endDate: string; isHalfDay: boolean; workingHours: WorkingHoursMap; holidays: CompanyHolidayInput[] }): number`
  - `computeCheckInMetrics(params: { capturedAt: string; timezone: string; workingHours: WorkingHoursMap; shiftGraceMinutes: number; existingDay: AttendanceDayInput | null; isHolidayOrWeekOff: boolean; outsideOffice: boolean }): CheckInMetrics`
  - `computeCheckOutMetrics(params: { checkInAt: string; checkOutAt: string; halfDayThresholdMinutes: number; fullDayThresholdMinutes: number; existingDay: AttendanceDayInput }): CheckOutMetrics`
  - `synthesizeMonthRegister(params: SynthesizeMonthInput): SynthesizedEmployeeDay[]`
  - `escapeCsvCell(value: unknown): string`
  - `buildAttendanceCsv(rows: MonthlyCsvSummaryInput[]): string`

- [ ] **Step 1: Write failing test `src/__tests__/attendance-calculations.test.ts`**
  - **Review Focus #1:** `getCompanyLocalDate("2026-12-31T19:00:00Z", "Asia/Kolkata")` returns `"2027-01-01"` and `getCalendarYear` returns `2027`.
  - `countWorkingLeaveDays`: skips disabled Sunday and active `public`/`company` holidays, does **not** skip `optional` holidays or inactive holidays, returns `0.5` when `isHalfDay: true`.
  - `computeCheckInMetrics`: marks `isLate: true` with exact `lateMinutes` past `start + grace`; allows check-in on `holiday`/`week_off` adding `"punched_on_non_working_day"` and on full leave adding `"punched_on_leave"`.
  - `computeCheckOutMetrics`: `200 min` → `status: "half_day"`; `300 min` → `status: "present"` + `"short_hours"` flag; `480 min` → `status: "present"` with no `short_hours`; preserves `leave_portion: "first_half"` and `leave_pay_type: "paid"` when half-day leave is already set.
  - `synthesizeMonthRegister`: days prior to `max(rolloutDate, joiningDate)` return `"not_applicable"`; today with no punch returns `"not_punched"`; yesterday with no punch on working day returns `"absent"`; matching holiday returns `"holiday"`; disabled day returns `"week_off"`; unclosed prior day carries `"missing_checkout"` flag.
  - **Review Focus #4:** `escapeCsvCell("=cmd|' /C calc'!A0")` prefixes with `'` (and handles `+`, `-`, `@`, `\t`, `\r`, quotes/commas). `buildAttendanceCsv` outputs exact Spec §5.7 mutually exclusive columns where `0.5` paid leave + `0.5` worked sums cleanly to `1.0` day.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/__tests__/attendance-calculations.test.ts`
  - Expected: FAIL (`Cannot find module '@/modules/attendance/calculations'`).

- [ ] **Step 3: Implement `src/modules/attendance/calculations.ts`**
  - Use `Intl.DateTimeFormat("en-CA", { timeZone: timezone })` for deterministic timezone-safe `YYYY-MM-DD` formatting and HH:MM parsing without adding date libraries.

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/__tests__/attendance-calculations.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - Run: `git add src/modules/attendance/calculations.ts src/__tests__/attendance-calculations.test.ts && git commit -m "feat(attendance): add pure calculations, synthesis, and safe CSV export"`

---

### Task 4: Pure Daily Route & Stop Summary Matcher

**Files:**
- Create: `src/modules/attendance/route-summary.ts`
- Test: `src/__tests__/attendance-route-summary.test.ts`

**Interfaces:**
- Produces:
  - `buildDailyRouteSummary(params: { checkpoints: RouteCheckpointInput[]; customerLocations: GeocodedCustomerLocation[]; officeLocation: { name: string; lat: number; lng: number; radiusM: number } | null; scheduledEvents: ScheduledEventInput[]; scheduledVisits: ScheduledVisitInput[]; unknownStopThresholdMinutes: number }): DailyRouteSummary`
  - Returns `{ stops: RouteStopItem[]; unvisitedScheduled: ScheduledMismatchItem[]; totalStraightLineKm: number; unknownFlaggedStopCount: number; customerStopCount: number }`.

- [ ] **Step 1: Write failing test `src/__tests__/attendance-route-summary.test.ts`**
  - Sorts out-of-order checkpoints chronologically by `capturedAt`.
  - Pairs `stop_arrive` → `stop_leave` with exact `durationMinutes` and links matching `customerName`/`locationName`.
  - **Review Focus #5:** Pairs unclosed `stop_arrive` against subsequent `check_out` (never drops stop or reports `0 min`).
  - Classifies unmatched stop lasting `>= unknownStopThresholdMinutes` as `kind: "unknown", isFlaggedUnknown: true` and builds valid Google Maps external URL (`https://www.google.com/maps?q=lat,lng`).
  - Classifies stop within `officeLocation.radiusM` as `kind: "office"`.
  - Detects planned-vs-actual mismatches: scheduled visit with no matching stop appears in `unvisitedScheduled`; customer stop with no matching event/visit sets `isUnscheduled: true`.
  - Computes `totalStraightLineKm` across sequential checkpoints (rounded to 1 decimal).

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/__tests__/attendance-route-summary.test.ts`
  - Expected: FAIL (`Cannot find module '@/modules/attendance/route-summary'`).

- [ ] **Step 3: Implement `src/modules/attendance/route-summary.ts`**
  - Consumes `haversineMeters` and `findNearestCustomerLocation` from `./geofence`.

- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/__tests__/attendance-route-summary.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - Run: `git add src/modules/attendance/route-summary.ts src/__tests__/attendance-route-summary.test.ts && git commit -m "feat(attendance): add pure daily route summary and planned-vs-actual matcher"`

---

### Task 5: Zod Schemas, Service Layer & Server Actions

**Files:**
- Create: `src/modules/attendance/schemas.ts`
- Create: `src/modules/attendance/service.ts`
- Create: `src/modules/attendance/actions.ts`
- Test: `src/__tests__/attendance-schemas.test.ts`

**Interfaces:**
- Consumes: Task 2 (`geofence.ts`), Task 3 (`calculations.ts`), Task 4 (`route-summary.ts`), `src/core/auth/context.ts`, `src/core/audit/audit-service.ts`, `src/core/notifications/notification-service.ts`.
- Produces:
  - `schemas.ts`: `punchCheckpointSchema`, `updatePolicySchema`, `upsertEmployeeProfileSchema`, `manualOverrideSchema`, `createHolidaySchema`, `createLeaveRequestSchema`, `decideLeaveSchema`, `createRegularizationSchema`, `adjustLeaveBalanceSchema`, `pinCustomerLocationSchema`.
  - `service.ts`: `stripCheckpointPii`, `getAttendancePolicy`, `upsertAttendancePolicy`, `getOwnAttendanceProfile`, `listEmployeeAttendanceProfiles` (`view_pii`/`manage`), `getMyAttendanceOverview`, `recordPunchCheckpoint`, `uploadAttendanceSelfie` (server-side path validation + private bucket upload helper), `getSignedSelfieUrl` (self or `view_pii`, 300s TTL), `applyManualOverride`, `listMonthMusterRoll`, `getEmployeeRouteSummary`, `listCompanyHolidays`, `upsertCompanyHoliday`, `deleteCompanyHoliday`, `listLeaveBalances`, `adjustLeaveBalance`, `submitLeaveRequest`, `listLeaveRequests`, `decideLeaveRequest`, `submitRegularizationRequest`, `pinCustomerLocationCoords`, `buildMonthlyExportCsv`.
  - `actions.ts`: `"use server"` wrappers matching `src/modules/crm/actions.ts` (`ActionResult<T>`, Zod `.parse`, `toActionError`, `revalidatePath` for `/attendance`, `/admin/attendance`, `/calendar`, `/service/dispatch`, `/management/approvals`).

- [ ] **Step 1: Write failing test `src/__tests__/attendance-schemas.test.ts`**
  - Validates `punchCheckpointSchema` (accepts valid GPS + `clientSyncId`, rejects `lat: 95`, rejects invalid `checkpointType`).
  - Validates `manualOverrideSchema` (requires `overrideReason` min 5 chars, validates orthogonal `isLate`/`isFieldDuty`).
  - Validates `createLeaveRequestSchema` (rejects `endDate < startDate`, requires `halfDayPeriod` when `isHalfDay: true`).
  - **Review Focus #3:** Asserts `stripCheckpointPii(checkpoint, { isSelf: false, canViewPii: false })` returns `selfie_storage_path: null` and `distance_from_home_m: null`, while `{ isSelf: false, canViewPii: true }` and `{ isSelf: true, canViewPii: false }` preserve them.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/__tests__/attendance-schemas.test.ts`
  - Expected: FAIL (`Cannot find module '@/modules/attendance/schemas'`).

- [ ] **Step 3: Implement `schemas.ts`, `service.ts`, and `actions.ts`**
  - Follow `src/modules/crm/service.ts` and `src/modules/crm/actions.ts` patterns.
  - Every checkpoint write recomputes geofence server-side (never trusts client distances or match IDs), enforces idempotency on `client_sync_id`, and writes `audit_logs` on policy/profile/holiday/balance/override mutations.
  - Every checkpoint read passes through `stripCheckpointPii`.
  - `decideLeaveRequest` calls Postgres RPC `decide_leave_request`; `pinCustomerLocationCoords` calls RPC `pin_customer_location_coords`.
  - Notifications sent to eligible approvers on new leave/regularization requests and to requester on decision.

- [ ] **Step 4: Run test + typecheck + lint**
  - Run: `npx vitest run src/__tests__/attendance-schemas.test.ts; if ($LASTEXITCODE -eq 0) { npm run typecheck }`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - Run: `git add src/modules/attendance/schemas.ts src/modules/attendance/service.ts src/modules/attendance/actions.ts src/__tests__/attendance-schemas.test.ts && git commit -m "feat(attendance): add Zod schemas, service layer with PII stripping, and server actions"`

---

### Task 6: Export & Signed-Selfie API Routes + Approvals Integration

**Files:**
- Create: `src/app/api/attendance/export/route.ts`
- Create: `src/app/api/attendance/selfie-url/route.ts`
- Modify: `src/modules/approvals/schemas.ts`
- Modify: `src/modules/approvals/service.ts`

**Interfaces:**
- Consumes: Task 5 (`buildMonthlyExportCsv`, `getSignedSelfieUrl`, `decideLeaveRequest`), `decide_attendance_regularization` RPC.
- Produces: `GET /api/attendance/export?month=YYYY-MM` (CSV download, `attendance.export` required); `GET /api/attendance/selfie-url?checkpointId=<uuid>` (JSON `{ url, expiresIn: 300 }`, self or `attendance.view_pii` required); `/management/approvals` support for `leave_request` and `attendance_regularization`.

- [ ] **Step 1: Create `src/app/api/attendance/export/route.ts`**
  - Verify auth via `getCurrentAuthContext()`, return `401`/`403` on missing session or missing `attendance.export`.
  - Validate `month` matches `/^\d{4}-(0[1-9]|1[0-2])$/` (`400` otherwise).
  - Return `text/csv; charset=utf-8` with `Content-Disposition: attachment; filename="attendance-YYYY-MM.csv"` and `Cache-Control: no-store`.

- [ ] **Step 2: Create `src/app/api/attendance/selfie-url/route.ts`**
  - Verify auth via `getCurrentAuthContext()`, validate UUID `checkpointId`, delegate to `getSignedSelfieUrl` (returns `403` if caller is neither self nor `attendance.view_pii`, `404` if missing). Return `Cache-Control: no-store`.

- [ ] **Step 3: Update `src/modules/approvals/schemas.ts` & `src/modules/approvals/service.ts`**
  - Add `leave_request` and `attendance_regularization` to `APPROVAL_REQUEST_TYPES` and `createApprovalRequestSchema`.
  - Allow `attendance.approve` holders to list their scoped pending `leave_request` / `attendance_regularization` items in `listApprovalRequests`.
  - Add entity label/href resolution (`leave_request` → `/admin/attendance?tab=approvals`, `attendance_regularization` → `/admin/attendance?tab=approvals`).
  - Route `decideApproval` for `leave_request` → `decide_leave_request` RPC and `attendance_regularization` → `decide_attendance_regularization` RPC.

- [ ] **Step 4: Run full static check**
  - Run: `npm run check`
  - Expected: typecheck, eslint, and all Vitest suites PASS.

- [ ] **Step 5: Commit**
  - Run: `git add src/app/api/attendance/ src/modules/approvals/ && git commit -m "feat(attendance): add CSV export and signed selfie API routes and wire approvals"`

---

### Task 7: Shared Camera & Geo Pin Components + Customer 360 & `My Day` Integration

**Files:**
- Create: `src/components/modules/attendance/selfie-capture.tsx`
- Create: `src/components/modules/attendance/geo-pin-input.tsx`
- Modify: `src/modules/customers/schemas.ts`, `src/modules/customers/service.ts`
- Modify: `src/components/modules/customers/customer-360-client.tsx`
- Modify: `src/app/(workspace)/service/my-day/page.tsx`
- Modify: `src/components/modules/service/engineer-workspace-client.tsx`

**Interfaces:**
- Consumes: `parseGoogleMapsCoords` (Task 2), `recordPunchCheckpointAction`, `pinCustomerLocationAction` (Task 5).
- Produces:
  - `SelfieCapture` (`onCapture(blob: Blob)`, `onClear()`, `disabled?`) — live `getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } } })`, zero `<input type="file">`, `<canvas>` JPEG compression max 800px / 0.75 quality, proper track cleanup on capture/unmount, actionable error state for denied camera or insecure HTTP.
  - `GeoPinInput` (`value: { lat: number | null; lng: number | null; geoSource?: string | null }`, `onChange`, `radiusM?`, `onRadiusChange?`, `showRadius?`) — Use Current Location, manual lat/lng inputs, Google Maps URL parser input.

- [ ] **Step 1: Build `src/components/modules/attendance/selfie-capture.tsx`**
  - No `setState` synchronously inside `useEffect`. Stop all `MediaStreamTrack`s on capture, retry, and unmount.

- [ ] **Step 2: Build `src/components/modules/attendance/geo-pin-input.tsx`**
  - Reuse `parseGoogleMapsCoords` from `@/modules/attendance/geofence`; display parsed preview and clear error if URL invalid.

- [ ] **Step 3: Wire `GeoPinInput` into Customer 360 location create/edit flow**
  - Update `src/modules/customers/schemas.ts` & `service.ts` to accept nullable `lat`, `lng`, `geofence_radius_m`, `geo_source`.
  - Render `GeoPinInput` inside location dialog in `customer-360-client.tsx` and show a small `Pinned` / `No pin` indicator per location.

- [ ] **Step 4: Wire lightweight attendance bar & non-blocking `visit_sync` into `/service/my-day`**
  - Load today's compact attendance status on `my-day/page.tsx`.
  - In `engineer-workspace-client.tsx`: render a compact top status bar linking to `/attendance` (`Checked In` / `Not Checked In`), trigger a best-effort non-blocking `visit_sync` checkpoint on `en_route` (`travel_start`), `arrived` (`stop_arrive`), and `completed` (`stop_leave`) with `serviceVisitId`, and show a `"Save site pin?"` action when an engineer arrives at a customer location with `lat === null`.

- [ ] **Step 5: Run full static check**
  - Run: `npm run check`
  - Expected: PASS (verify no `react-hooks/set-state-in-effect` or link lint errors).

- [ ] **Step 6: Commit**
  - Run: `git add src/components/modules/attendance/selfie-capture.tsx src/components/modules/attendance/geo-pin-input.tsx src/modules/customers/ src/components/modules/customers/customer-360-client.tsx "src/app/(workspace)/service/my-day/page.tsx" src/components/modules/service/engineer-workspace-client.tsx && git commit -m "feat(attendance): add live selfie capture, geo pin input, and My Day / Customer 360 integration"`

---

### Task 8: Employee `/attendance` Workspace & Sidebar Navigation

**Files:**
- Modify: `src/components/layout/nav-config.ts`
- Create: `src/app/(workspace)/attendance/page.tsx`
- Create: `src/components/modules/attendance/employee-attendance-client.tsx`

**Interfaces:**
- Consumes: Task 5 actions/services, Task 7 `SelfieCapture`, Task 4 `DailyRouteSummary`.
- Produces: `/attendance` mobile-first workspace with `Today`, `History`, and `Leaves & Holidays` tabs; sidebar links for `Attendance` (`/attendance`, `attendance.view_own`) and `Attendance Admin` (`/admin/attendance`, visible if holding any of `view_team`, `view_all`, `approve`, `manage`).

- [ ] **Step 1: Add sidebar entries in `src/components/layout/nav-config.ts`**
  - Add `Attendance` (`/attendance`) and `Attendance Admin` (`/admin/attendance`) with appropriate Lucide icons (`Fingerprint`/`Clock`/`CalendarCheck`) and permission gates.

- [ ] **Step 2: Create `src/app/(workspace)/attendance/page.tsx`**
  - Server component using `requirePageAuthContext()` + `can(auth, "attendance", "view_own")`. Load policy, own profile (status only), today's day/checkpoints/route summary, current month history, calendar-year leave balances, leave requests, and active holidays.

- [ ] **Step 3: Create `src/components/modules/attendance/employee-attendance-client.tsx`**
  - **Today tab:** Punch card with live GPS capture + `SelfieCapture` (when `require_selfie_on_punch`), clear hard-block error + one-click **Request Regularization / WFH** dialog when `check_in` is blocked inside home radius, flagged-warning banner on `check_out` inside home radius, active travel/stop controls (`Start Travel`, `Check in at Stop` with optional label, `Leave Stop`), and today's route timeline.
  - **History tab:** Monthly personal attendance list/calendar with clickable route summary drawer per day.
  - **Leaves & Holidays tab:** Calendar-year balance cards (showing red/amber warning badge when balance is `< 0`, allowing submission), leave request form (with live working-days preview), status list (with cancel option on pending), and company holiday calendar (`public`/`company`/`optional` labels).

- [ ] **Step 4: Run full static check**
  - Run: `npm run check`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - Run: `git add src/components/layout/nav-config.ts "src/app/(workspace)/attendance/page.tsx" src/components/modules/attendance/employee-attendance-client.tsx && git commit -m "feat(attendance): add employee /attendance workspace and nav links"`

---

### Task 9: Admin `/admin/attendance` Workspace & Final Verification Gate

**Files:**
- Create: `src/components/modules/attendance/muster-roll-grid.tsx`
- Create: `src/components/modules/attendance/route-summary-panel.tsx`
- Create: `src/components/modules/attendance/attendance-setup-panel.tsx`
- Create: `src/components/modules/attendance/admin-attendance-client.tsx`
- Create: `src/app/(workspace)/admin/attendance/page.tsx`

**Interfaces:**
- Consumes: Task 5 services/actions, Task 6 API routes (`/api/attendance/export`, `/api/attendance/selfie-url`), Task 7 `GeoPinInput`.
- Produces: `/admin/attendance` with permission-gated tabs: `Today / Live Board`, `Muster Roll`, `Field Routes`, `Leaves & Regularizations`, `Setup`.

- [ ] **Step 1: Create `muster-roll-grid.tsx`**
  - Monthly Employee × Day color-coded grid (`present`, `half_day`, `absent`, `paid_leave`, `unpaid_leave`, `holiday`, `week_off`, `not_punched`, `not_applicable`), inline badges for `L` (late), `F` (field duty), `!` (flagged/missing checkout), `M` (manual override), cell click drawer for checkpoint inspection + selfie preview (ONLY if `canViewPii`) + manual override form (`canManage`), and `Export CSV` link (`canExport`).

- [ ] **Step 2: Create `route-summary-panel.tsx`**
  - Date + employee selector rendering `Start → Customer A (duration) → Unknown Stop (flagged, duration, Google Maps link) → End`, planned-vs-actual section (`unvisitedScheduled` + `Unscheduled` badges), and `approx. straight-line km`.

- [ ] **Step 3: Create `attendance-setup-panel.tsx` (`attendance.manage` only)**
  - Company policy form (`rollout_date`, office `GeoPinInput` + radius, default home exclusion radius, default mode, grace/half-day/full-day/unknown-stop thresholds, max GPS accuracy, selfie toggle, default annual quotas).
  - Company holiday CRUD (`public`, `company`, `optional`).
  - Employee home geofence table (`joining_date`, `home_address`, `GeoPinInput`, radius override, mode override) + calendar-year leave balance override drawer.

- [ ] **Step 4: Create `admin-attendance-client.tsx` and `src/app/(workspace)/admin/attendance/page.tsx`**
  - Server component gates page to holders of any `attendance.view_team | view_all | approve | manage` permission and strictly passes `canViewPii`, `canManage`, `canApprove`, `canExport`, and `isTeamScoped` down to client. Never fetches `employee_attendance_profiles` or selfie paths for users lacking `attendance.view_pii`.

- [ ] **Step 5: Run full static check + production build**
  - Run: `npm run check; if ($LASTEXITCODE -eq 0) { npm run build }`
  - Expected: TypeScript, ESLint, all Vitest suites, and Next.js production build succeed cleanly.

- [ ] **Step 6: Commit**
  - Run: `git add src/components/modules/attendance/ "src/app/(workspace)/admin/attendance/page.tsx" && git commit -m "feat(attendance): add admin workspace, muster roll, route summaries, and setup"`

---

## Post-Build Manual Verification Checklist (Before Rollout)

- Apply `supabase/migrations/0019_attendance_and_geo.sql` to your Supabase database (never leave unapplied in prod).
- Verify RLS isolation across 4 test accounts: `management_admin` (sees all + PII + selfies), `head_engineer` (sees direct reports' status & routes only — blocked from home PII, selfies, sales/ops rows, and non-report approvals), `field_engineer` (own only; can pin unpinned customer site; blocked from direct `employee_unavailability` `type = 'leave'` insert), `sales_rep` (own only).
- Test on a real mobile phone over HTTPS: camera selfie capture (confirm gallery picker absent), `check_in` blocked inside home radius, `check_out` allowed + flagged inside home radius, `My Day` visit transitions logging `visit_sync` checkpoints, and CSV download opening cleanly in Excel/Sheets.
