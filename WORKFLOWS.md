# Company OS — Cross-Module Workflows

**Document Version:** 1.0  
**Status:** Phase 0 — Pending Approval

---

## Workflow 1: Lead Capture → Opportunity → Multi-Employee Demo → Customer & Machine Onboarding

```text
Lead Created (Sales / Ops / Referral / Visit)
   │
   ▼
Sales Pipeline (Opportunity created & linked; owner + next action enforced)
   │
   ├──▶ Schedule Product Demo (Central Calendar Event)
   │       ├── Primary: Sales Rep
   │       ├── Invited: Engineer (with `technical_demo` capability)
   │       ├── Conflict Check across both employees' schedules
   │       └── Notification sent -> Engineer Accepts / Declines / Suggests Time
   │
   ├──▶ Interaction Logged (Demo notes, customer feedback, attachments)
   │
   ▼
Opportunity Marked "Won"
   │
   ├──▶ Duplicate check & link/promote to canonical `customers` record
   │       (+ `customer_contacts`, `customer_locations`)
   ├──▶ Create `machine_instances` record(s) from Product Catalog (serial TBD or recorded)
   └──▶ Optional 1-click "Create Installation & Commissioning Ticket" -> enters Service Module
```

---

## Workflow 2: Service Ticket → Dispatch & Conflict Check → Multi-Visit Field Execution → Service Report

```text
Ticket Created (Sales / Ops / Engineer / Management)
   │  Links: Customer + Contact + Location + Machine (optional) + Category + Priority
   │  Auto-generates Ticket ID (`TKT-YYYY-XXXX`) & logs Activity
   ▼
Dispatch & Allocation Board (Head Engineer / Management)
   │  Views: Engineer availability, capabilities, current workload, calendar events
   │  System suggests best-fit engineers; dispatcher assigns Primary + Supporting engineers
   │  Creates/links `service_visit` #1 + `calendar_event` (conflict check enforced)
   ▼
Engineer Mobile Workspace ("My Day")
   │  1. Accept Assignment (notification sent to dispatcher)
   │  2. Start Travel -> Arrived at Customer (timestamps `actual_arrival_at` -> calculates response time)
   │  3. Start Service (`service_start_at`)
   │     ├── Consult Machine History & Technical KB (manuals/error codes)
   │     ├── Capture Diagnosis, Work Performed, Technical Findings
   │     ├── Log Parts Used (`visit_parts_used` -> linked to Product Catalog)
   │     └── Upload Site/Machine Photos (supports offline IndexedDB draft if signal lost)
   │
   ├──▶ Branch A: Waiting for Parts / Revisit Needed
   │       Visit #1 completes with status `waiting_parts`; Ticket stays open;
   │       Dispatcher schedules Visit #2 on the same Ticket.
   │
   ├──▶ Branch B: Escalated
   │       Notifies Head Engineer + Management; priority elevated.
   │
   └──▶ Branch C: Resolved
           Customer acknowledgement captured -> Generate Service Report PDF
           -> PDF archived in `service_reports` + visible in Customer 360 & Machine History.
```

---

## Workflow 3: Unified Calendar & Conflict Detection

1. User opens **Create Event** (or schedules from an Opportunity / Service Ticket).
2. Selects Category, Primary Employee, Supporting Employees, Start/End timestamps.
3. Server executes `checkScheduleConflicts(employeeIds, startAt, endAt)`:
   - Checks overlapping `calendar_events` (non-cancelled)
   - Checks `employee_unavailability` (leave/blocked windows)
   - Checks active `service_visits` scheduled windows
4. **If conflict exists:**
   - Standard user receives a clear conflict breakdown (who, what overlaps, when) and cannot save silently.
   - Authorized manager (`calendar.override_conflict`) may confirm with a mandatory `conflict_override_reason`, logged in `audit_logs` and optionally recorded via `approval_requests`.
5. Confirmed event inserts `calendar_events` + `event_participants` and dispatches notifications to all invitees.

---

## Workflow 4: Universal Task & Follow-Up Lifecycle

- Tasks (`tasks`) and Sales Follow-ups (`follow_ups`) link cleanly to Customers, Leads, Opportunities, Tickets, or Machines.
- Assigning or reassigning sends an in-app notification.
- Overdue items surface automatically in:
  - Employee's Personalized Home Workspace
  - CRM / Service / Task views
  - Management Overview alerts
- Completing a task writes an entry to `activity_logs` so the Customer 360 timeline stays complete without duplicate manual notes.

---

## Workflow 5: Approvals & Immutable Audit Trail

1. Sensitive actions (e.g., schedule conflict override by non-manager, critical ticket reassignment, machine decommission, permission/role edits) create an `approval_requests` item if configured, or require explicit manager permission.
2. Every create, update, assignment change, status transition, approval decision, and soft delete writes an append-only `audit_logs` record capturing `actor_employee_id`, `action`, `entity_type`, `entity_id`, `previous_values`, `new_values`, and `created_at`.
