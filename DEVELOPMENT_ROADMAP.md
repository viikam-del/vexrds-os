# Company OS — Development Roadmap & Phase 1 Plan

**Document Version:** 1.0  
**Status:** Phase 0 — Pending Approval

---

## 1. Phased Delivery Overview

| Phase | Name | Core Deliverables | Exit Gate |
|---|---|---|---|
| **Phase 0** | **Product Discovery & Architecture** | Repo audit, 7 architecture/spec docs, DB schema, permission matrix, Phase 1 approval | User approves architecture & Phase 1 plan |
| **Phase 1** | **Foundation** | Next.js + Supabase project setup, DB migrations + RLS, Auth & invite flow, App Shell, Company Config, Employee Directory, Roles/Permissions/Capabilities, Central Customer Directory + Duplicate Detection + Customer 360 shell, Universal Search, Notifications, File Attachments, Activity & Audit Logs | Tested across Admin, Sales, Engineer accounts; RLS verified; build & E2E smoke pass |
| **Phase 2** | **Central Calendar & Tasks** | Day/Week/Month/Agenda views, Personal/Team/Company calendars, Multi-employee invites + Accept/Decline/Suggest, Conflict detection + manager override, Universal Tasks, Real-time notifications, Personalized Employee Home Workspaces | Conflict detection, multi-employee invite flow & role dashboards verified |
| **Phase 3** | **Sales CRM** | Multi-source Leads, Kanban Sales Pipeline (customizable stages + owner/next-action enforcement), Opportunity management, Customer Interaction Timeline, Follow-ups (due/overdue), Live CRM Dashboard | End-to-end Lead → Demo → Won → Customer conversion tested |
| **Phase 4** | **Service & Engineering (FSM)** | Ticket creation & lifecycle, Dispatch & Engineer Allocation Board, Mobile-first Engineer Workspace (`My Day` + PWA offline draft queue), Multi-visit tracking & SLA metrics, Service Report PDF generation & archival, Service Dashboard | Multi-visit ticket + PDF report + mobile layout verified |
| **Phase 5** | **Product, Machine & Knowledge Management** | Product Catalog (machines, consumables, spare parts, compatibilities), Machine Registry & Serial Tracking, Warranty & Machine 360 History, Searchable Technical Knowledge Base (manuals, error codes, SOPs, videos) | Machine linked to Customer & Service History; KB search verified |
| **Phase 6** | **Management Intelligence** | Executive Overview, Live Sales/Service/Calendar/Customer Analytics, Employee Workload & Revisit insights, Date/Employee filters, CSV/PDF Exports | 100% live DB metrics verified against seed/test data |
| **Phase 7** | **Advanced Enhancements** | Grounded AI technical troubleshooting assistant, Business card OCR, Voice-to-CRM, Smart dispatch scoring, Predictive maintenance alerts | Delivered only after Phases 1–6 are production-stable |

---

## 2. Detailed Phase 1 (Foundation) Implementation Plan

Once Phase 0 is approved, Phase 1 will be executed in structured, verifiable increments:

### Step 1.1 — Project Scaffolding & Tooling
- Initialize Git repository (`git init`) and Next.js (App Router, TypeScript, Tailwind CSS, ESLint) in `d:\AG\VEXRDS OS`.
- Configure `shadcn/ui`, `lucide-react`, `zod`, `react-hook-form`, `@supabase/supabase-js`, `@supabase/ssr`, and test runners (`vitest`, `playwright`).
- Set up clean modular directory structure (`src/app`, `src/core`, `src/modules`, `src/components`, `src/lib`) and environment template (`.env.example`).

### Step 1.2 — Core Database Migrations & Security Baseline
- Write versioned SQL migrations under `supabase/migrations/`:
  1. `0001_extensions_and_private_helpers.sql` (`pgcrypto`, `pg_trgm`, `private` schema permission helpers)
  2. `0002_companies_iam_and_configs.sql` (`companies`, `employees`, `capabilities`, `roles`, `permissions`, `role_permissions`, `employee_roles`, `employee_permission_overrides`, `employee_unavailability`, `system_configs`)
  3. `0003_customers_and_shared_core.sql` (`customers`, `customer_contacts`, `customer_locations`, `attachments`, `record_comments`, `notifications`, `activity_logs`, `approval_requests`, `audit_logs`)
  4. `0004_rls_and_storage.sql` (Strict RLS policies on every table, private Storage buckets + Storage RLS)
  5. `0005_seed_defaults.sql` (Default permissions catalog, initial roles, capabilities, and configurable lookups for Company OS)
- Verify database advisors and RLS isolation.

### Step 1.3 — Authentication, Session Context & Permission Engine
- Implement `@supabase/ssr` middleware and server client utilities.
- Build login, password reset, and invite acceptance routes under `src/app/(auth)/`.
- Build `core/auth/context.ts` (`getCurrentEmployeeContext()`, `requirePermission()`) and `core/audit/` + `core/activity/` services.

### Step 1.4 — Application Shell, Design System & Shared Infrastructure
- Build `AppShell` (collapsible permission-aware desktop sidebar, top bar, mobile navigation drawer/bar).
- Implement **Universal Search** (`Cmd/Ctrl + K` modal querying Customers, Contacts, Phones, and Employees in Phase 1, extensible for Leads/Tickets/Machines in Phases 3–5).
- Implement **Notification Centre** (live unread count via Supabase Realtime, mark read/unread, drawer).
- Implement **File Upload & Signed URL** infrastructure (`core/files/`) and **Comments/Notes** component.

### Step 1.5 — Admin & Employee Directory + Company Configuration
- Build `/admin/company`: Company profile, timezone, working hours, configurable system lists.
- Build `/admin/employees`: Directory, invite employee flow, capability assignment, multi-role assignment, permission overrides, deactivate/activate employee.
- Build `/admin/roles`: Interactive Role × Module × Action permission matrix.
- Build `/admin/audit`: Read-only filterable audit log viewer.

### Step 1.6 — Central Customer Database & Customer 360 Foundation
- Build `/customers`: Searchable, filterable customer directory with CSV export (permission-gated).
- Implement **Duplicate Detection** service (matching normalized business name, phone numbers, and email addresses before creating a new customer, showing potential matches with option to open existing or confirm distinct).
- Build `/customers/[id]` (**Customer 360**): Overview, Multiple Contacts (multiple phones/emails), Multiple Locations, Documents/Attachments, Notes/Comments, Activity Timeline, plus clean placeholder tabs for Sales, Machines, Service, and Tasks that populate in Phases 2–5.

### Step 1.7 — Phase 1 QA & Verification Gate
- Automated unit tests for duplicate detection, permission resolution, and Zod schemas.
- Multi-account RLS & authorization verification across 3 seeded test accounts (`Management Admin`, `Sales Rep`, `Field Engineer`).
- Responsive layout check (desktop + mobile viewport) and production `next build` check.
