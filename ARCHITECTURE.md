# Company OS — System Architecture

**Document Version:** 1.0  
**Status:** Phase 0 — Pending Approval

---

## 1. Recommended Technology Stack & Trade-off Analysis

The specification recommends **Next.js + React + TypeScript + Tailwind CSS + shadcn/ui + Lucide Icons** backed by **Supabase (PostgreSQL 17, Auth, Storage, Realtime)** and deployed on **Vercel**.

After reviewing the requirements (real-time notifications, strict relational modeling, field engineer mobile PWA, PDF generation, and multi-tenant SaaS evolution), **we recommend keeping the preferred stack with specific modern architectural choices**:

| Layer | Choice | Justification & Trade-offs |
|---|---|---|
| **Framework** | **Next.js (App Router, React 19, TypeScript)** | Unified full-stack SSR/RSC + Server Actions + Route Handlers. Zero separate API server to maintain for a ~10-person team while keeping strict server-side authorization boundaries. |
| **Runtime** | **Node.js 24 LTS (Vercel Fluid Compute)** | Full Node.js APIs (required for PDF generation, file streams, crypto, and DB drivers), lower cold starts, and 300s default execution window. Avoid deprecated `edge` runtime. |
| **Styling & UI** | **Tailwind CSS + shadcn/ui + Lucide Icons** | Full ownership of accessible Radix-based primitives styled cleanly to match Linear/Notion/Stripe aesthetics without heavy third-party component library lock-in. |
| **Database** | **Supabase PostgreSQL 17** | Strong relational integrity (foreign keys, enums/check constraints, transactional RPCs, partial indexes, full-text search `tsvector`) + built-in Row Level Security (RLS) for defense-in-depth. |
| **Auth** | **Supabase Auth + `@supabase/ssr`** | Secure HTTP-only cookie sessions verified server-side via `supabase.auth.getUser()` / `getClaims()`, supporting invite-only onboarding and `app_metadata` workspace claims. |
| **Storage** | **Supabase Storage (Private Buckets)** | Secure file attachments (photos, PDFs, manuals) served via short-lived signed URLs after server/RLS authorization checks. |
| **Realtime** | **Supabase Realtime (Postgres Changes / Broadcast)** | Live notification badge updates, dispatch board refreshes, and engineer assignment alerts without polling loops. |
| **Validation** | **Zod + React Hook Form** | Single source of truth for client form validation and server-side action/API payload validation. |
| **PDF Reports** | **`@react-pdf/renderer` or server HTML-to-PDF** | Deterministic server/client PDF service report generation without requiring headless Chromium in serverless functions. (`@react-pdf/renderer` is lightweight and Vercel-friendly.) |
| **PWA / Field Offline** | **Web App Manifest + Service Worker + IndexedDB Draft Queue** | Allows field engineers to install Company OS on mobile and safely draft visit notes/photos offline before syncing when signal returns. |
| **Testing** | **Vitest (unit/integration) + Playwright (E2E/RBAC/responsive)** | Verifies business logic, conflict detection, RLS/permission isolation across accounts, and mobile field workflows. |

### Why Not Alternatives?
- *Separate NestJS/FastAPI backend:* Unnecessary operational overhead at current scale; Next.js Server Actions + modular `src/modules/*/service.ts` provide clean separation of concerns and can be extracted into services later if needed.
- *NoSQL / Firestore:* Poor fit for highly relational queries (Customer → Machine → Ticket → Visits → Parts, conflict checks across employees/events, and multi-axis analytics).

---

## 2. Modular Codebase Architecture

Business logic is strictly separated from UI components and database access. Components never execute raw business rules or bypass server authorization.

```text
src/
├── app/                          # Next.js App Router (routes, layouts, API endpoints)
│   ├── (auth)/                   # Login, invite accept, password reset
│   ├── (workspace)/              # Authenticated app shell (sidebar, topbar, search, notifications)
│   │   ├── page.tsx              # Personalized role/capability home workspace
│   │   ├── crm/                  # Module 1: Leads, Pipeline, Opportunities, Follow-ups
│   │   ├── customers/            # Central Customer Directory & Customer 360 ([id])
│   │   ├── service/              # Module 2: Tickets, Dispatch Board, Engineer Workspace, Visits
│   │   ├── calendar/             # Module 3: Unified Calendar & Tasks
│   │   ├── tasks/                # Universal Task Board
│   │   ├── catalog/              # Module 4: Products, Machines ([id]), Knowledge Base
│   │   ├── analytics/            # Module 5: Executive & Operational Analytics
│   │   └── admin/                # Module 6: Employees, Roles/Permissions, Config, Approvals, Audit
│   └── api/                      # Route handlers (search, file upload signing, PDF export, health)
├── core/                         # Cross-cutting platform infrastructure
│   ├── auth/                     # Session resolution, current employee context, permission guard
│   ├── db/                       # Supabase browser/server/admin clients & generated DB types
│   ├── audit/                    # Append-only audit log writer
│   ├── activity/                 # Cross-module unified activity timeline logger
│   ├── notifications/            # In-app notification dispatcher & preferences
│   ├── search/                   # Universal grouped search query orchestrator
│   ├── files/                    # Attachment validation, storage path builder, signed URLs
│   └── errors/                   # Typed AppError classes & safe action result wrappers
├── modules/                      # Domain modules (pure business logic + repositories + schemas)
│   ├── admin/                    # Employee, capability, role, config, approval services
│   ├── customers/                # Customer deduplication, contacts, locations, 360 aggregation
│   ├── crm/                      # Leads, pipeline stages, opportunities, interactions, follow-ups
│   ├── service/                  # Tickets, dispatch suggestions, visits, SLA metrics, PDF reports
│   ├── calendar/                 # Events, multi-employee invites, conflict detection, tasks
│   ├── catalog/                  # Products, machines, serial registry, warranties, KB docs
│   └── analytics/                # Live SQL/RPC aggregations for management dashboards
├── components/                   # Reusable UI system
│   ├── ui/                       # shadcn/ui primitives (Button, Dialog, Drawer, Table, Badge, etc.)
│   ├── layout/                   # AppShell, Sidebar, MobileNav, TopBar, UniversalSearchModal
│   ├── shared/                   # DataTable, EmptyState, ConfirmDialog, FileUploader, Timeline
│   └── modules/                  # Domain-specific client views (Kanban, CalendarGrid, VisitWizard)
└── lib/                          # Pure utilities (date/tz formatting, CSV export, constants)
```

---

## 3. Navigation Architecture

Navigation adapts dynamically to the logged-in employee's **effective permissions** (`view` permission per module) and **capabilities**:

### Primary Desktop Sidebar (Grouped by Workflow)
1. **Home** (`/`) — Personalized Employee Workspace (Management / Sales / Engineer / Operations composite view)
2. **Work**
   - **Calendar** (`/calendar`) — Personal, Team, and Company calendars
   - **Tasks** (`/tasks`) — My Tasks, Delegated Tasks, Overdue
   - **Field Mode** (`/service/my-day`) — Visible prominently to engineers/field capabilities
3. **Customers & Sales**
   - **Customers** (`/customers`) — Central Customer 360 directory
   - **Leads & Pipeline** (`/crm/leads`, `/crm/pipeline`)
   - **Follow-ups** (`/crm/follow-ups`)
4. **Service & Assets**
   - **Service Tickets** (`/service/tickets`)
   - **Dispatch Board** (`/service/dispatch`) — For Head Engineer / Management / Dispatchers
   - **Products & Machines** (`/catalog/products`, `/catalog/machines`)
   - **Knowledge Base** (`/catalog/kb`)
5. **Insights & Admin**
   - **Analytics** (`/analytics`) — Management & operational intelligence
   - **Administration** (`/admin`) — Employees, Roles & Permissions, System Config, Approvals, Audit Logs

### Global Top Bar
- **Universal Search (`Ctrl/Cmd + K`)** — Instant grouped search across Customers, Contacts, Phones, Leads, Opportunities, Machines, Serial Numbers, Tickets, Products, and KB Docs.
- **Quick Create (`+`)** — Context-aware creation menu (filtered by permissions: New Lead, New Customer, New Ticket, New Event, New Task).
- **Notification Inbox** — Real-time unread badge + slide-over drawer.
- **User Profile Menu** — Current roles/capabilities badge, availability status toggle, PWA install prompt, sign out.

### Mobile Navigation (Engineer-First)
- Bottom tab bar for field staff: **Today**, **Tickets**, **Calendar**, **Machines/KB**, **More** (Search & Notifications in top bar).

---

## 4. Security & Multi-Tenant Architecture Boundaries

1. **Tenant Isolation (`company_id`):** Every domain table carries `company_id UUID NOT NULL REFERENCES companies(id)`. RLS policies enforce that authenticated users only access rows matching their active `company_id` membership.
2. **Three-Layer Authorization:**
   - **Layer 1 — PostgreSQL RLS:** Hard boundary on every table in `public`. Uses `(select auth.uid())` and a `SECURITY INVOKER` or private-schema helper function (`private.has_permission(...)`)—never `user_metadata`, never deprecated `auth.role()`.
   - **Layer 2 — Server Actions / Route Handlers:** Every mutation validates input via Zod, verifies session via `supabase.auth.getUser()`, checks module+action permission (`requirePermission('service', 'assign')`), executes business rules (e.g., conflict detection), and writes activity + audit records atomically.
   - **Layer 3 — UI Presentation:** Hides unauthorized actions and adapts workspaces for usability—never relied upon as a security boundary.
3. **File Security:** Attachments are stored in private Supabase Storage buckets under `{company_id}/{entity_type}/{entity_id}/{uuid}_{filename}`. Downloads issue short-lived signed URLs only after verifying read access to the parent entity.
4. **Error Handling & Observability:** Typed domain errors (`ValidationError`, `PermissionError`, `ConflictError`, `NotFoundError`), structured server logging (request/user/company context without PII leaks), and health check endpoint (`/api/health`).

---

## 5. Multi-Environment & Deployment Strategy

- **Local Development:** Next.js dev server + Supabase project (cloud dev instance or local Docker Supabase) + `.env.local` (never committed).
- **Database Migrations:** Imperative/declarative SQL migrations stored in `supabase/migrations/` and tracked in Git.
- **Hosting:** Vercel project connected to Git with Preview deployments per branch and Production deployment on `main`, paired with Supabase environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, server-only `SUPABASE_SECRET_KEY`).
