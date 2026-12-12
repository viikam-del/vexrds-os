# Company OS — Product Requirements Document (PRD)

**Document Version:** 1.0  
**Status:** Phase 0 — Pending Approval  
**Target Domain:** Industrial Printing Machinery, Raw Materials & Consumables, Field Engineering & Technical Services

---

## 1. Executive Summary & Product Vision

**Company OS** is a unified, production-grade business operating platform built for an industrial printing machinery and printing consumables company (~10 employees initially, designed for multi-tenant SaaS scalability).

Unlike disconnected CRMs, spreadsheets, or generic admin panels, Company OS establishes **one connected source of truth** across customers, leads, sales opportunities, machines, service tickets, service visits, employee schedules, tasks, knowledge documents, and executive analytics.

### Company Context & Team Structure
- **Industry:** Industrial printing machinery (DTF, Sublimation, UV, UV Hybrid), spare parts, raw materials, consumables, installation & commissioning, breakdown repair, technical consultations, and demonstrations.
- **Initial Team (~10 Employees):**
  - 3 Operations employees
  - 2 Sales & Marketing employees
  - 4 Engineering employees (1 Head Engineer + 3 Field/Service Engineers)
  - 1 Management / Administrative stakeholder
- **Cross-Functional Reality:** Responsibilities overlap across departments. Engineers attend sales meetings and run machine demos; salespeople coordinate customer onboarding and basic technical inquiries; the Head Engineer supervises, approves technical solutions, and joins key customer meetings. Therefore, access and workspaces are governed by **capabilities, permissions, and assignments**, never rigid department silos.

---

## 2. Core Product Principles

1. **One Platform, Multiple Workspaces:** Separate functional modules backed by a single shared platform infrastructure.
2. **One Central Customer Database:** Customers exist as unique canonical records (with duplicate prevention) referenced by Sales, Service, Calendar, Machines, Documents, and Tasks.
3. **One Central Calendar:** Sales meetings, product demos, installations, breakdown calls, maintenance visits, and internal meetings live in one unified scheduling system.
4. **Flexible Employee Responsibilities:** Multi-capability, granular module/action permissions per employee.
5. **Contextual Workflows:** Service appointments link to service tickets; sales meetings link to sales opportunities; both render in the same personal and company calendars.
6. **Role-Appropriate Experiences:** Personalized home dashboards tailored to Management, Sales, Engineering, and Operations based on permissions and active assignments.
7. **Management Visibility:** Live operational telemetry derived strictly from actual database records—no manual status chasing, no hardcoded metrics.
8. **Everyday Simplicity & Mobile Field Usability:** Clean, fast, intuitive UI for non-technical office staff and mobile-first, touch-friendly PWA workflows for field engineers.

---

## 3. Functional Scope (Six Primary Modules + Shared Core)

### Module 1 — Sales CRM
- **Lead Management:** Multi-source capture (manual, visit, phone, referral, website, configurable sources), lightweight initial creation with progressive enrichment, duplicate awareness, owner + supporting employees, follow-up dates, notes/attachments.
- **Sales Pipeline:** Visual Kanban pipeline with configurable stages (default: `New Lead`, `Contacted`, `Interested`, `Meeting Scheduled`, `Product Demonstration`, `Negotiation`, `Won`, `Lost`), drag/move stage transitions, accountable owner enforcement + next-action/closure-reason rule, supporting employees, value tracking, lost-reason tracking.
- **Customer Management:** Central customer directory supporting multiple contacts, phone numbers, emails, billing/shipping addresses, multiple business locations, relationship manager, status, documents, linked opportunities, and owned machines. Duplicate detection on business name / phone / email / tax or registration cues.
- **Customer Interaction History:** Chronological timeline (calls, meetings, visits, demos, discussions, notes, attachments) with actor and timestamp.
- **Follow-up Management:** Customer/opportunity-linked follow-ups with due date/time, priority, reminders, primary + supporting employees, overdue highlighting.
- **CRM Dashboard:** Live metrics (total/new leads, active opportunities, due/overdue follow-ups, scheduled meetings, won/lost counts, conversion rate, employee activity, source performance) with date and employee filters.

### Module 2 — Service & Engineering Management (FSM)
- **Service Ticket Management:** Unique ticket numbers (`TKT-YYYY-XXXX`), customer/location/contact/machine/serial linkage, configurable categories (Installation, Commissioning, Breakdown, Repair, Maintenance, Inspection, Technical Consultation, Customer Training, Other) and configurable statuses (New, Pending Assignment, Assigned, Scheduled, In Progress, Waiting for Customer, Waiting for Parts, Escalated, Resolved, Closed).
- **Engineer Allocation & Scheduling:** Centralized dispatch board showing engineer availability, existing calendar commitments, capabilities/expertise, customer location, priority, scheduling conflict warnings, and suggested engineer matching with full manual control.
- **Engineer Workspace (Mobile-First):** Home screen showing today's schedule, upcoming visits, assigned tickets, pending reports, revisits, and escalated calls. Touch-friendly state progression: *Accept Assignment → Start Travel → Arrived → Start Service → Add Diagnosis / Notes / Photos / Findings / Parts Used → Waiting for Parts / Escalate / Mark Resolved → Submit Service Report*.
- **Service Visits (Separate Entity):** One ticket supports multiple visits. Tracks assignment, scheduled vs. actual arrival, service start/end, resolution date, diagnosis, work performed, parts used, photos, customer feedback/acknowledgement. Computes assignment time, response time, service duration, resolution time, visit count, and revisit rate.
- **Service Reports:** Branded PDF generation containing customer, machine, ticket, engineer, problem, diagnosis, work performed, parts used, recommendations, timestamps, and customer acknowledgement—archived directly under Customer and Machine records.
- **Service Dashboard:** Live counts (open, pending assignment, today's calls, overdue, waiting for parts, escalated, resolved), engineer workload, average response/resolution times, repeat issues, and machine-wise issue frequency.

### Module 3 — Central Calendar & Task Management
- **Unified Calendar:** Color-coded categories (Sales Meetings, Customer Visits, Product Demos, Engineering Service Calls, Installations, Maintenance Visits, Technical Consultations, Internal Meetings, Employee Tasks, Training, Other).
- **Views & Filters:** Day, Week, Month, Agenda; Personal, Employee-wise, and Company-wide views; filters by category, employee, customer, module, and status.
- **Multi-Employee Scheduling:** Primary employee + invited supporting employees (e.g., salesperson invites an engineer to a technical demo), with invitation notifications and Accept / Decline / Suggest Another Time responses.
- **Conflict Detection:** Pre-save checks across overlapping events, service assignments, and leave/unavailability blocks; warns users and allows authorized managers to override with a logged reason.
- **Universal Task Management:** Tasks linkable to Customers, Leads, Opportunities, Service Tickets, Machines, or Internal activities; includes owner, supporting employees, due date/time, priority, status, comments, and attachments. (Recurring tasks planned for future phase.)
- **Centralized Reminders & Notifications:** In-app notification inbox for upcoming appointments, overdue tasks, new assignments, meeting invites, invite responses, and reschedules.

### Module 4 — Product, Machine & Knowledge Management
- **Product Catalogue:** Structured catalog of DTF Printers, Sublimation Printers, UV Printers, UV Hybrid Printers, Printing Consumables, Spare Parts, Accessories, and configurable categories; includes brand, model, specs, images, technical docs, and compatible consumables/spare parts.
- **Machine Registry:** Individual serialized machine instances (`MCH-XXXX`) linked to a customer, product model, serial number, purchase/installation dates, installation location, installation engineer, warranty start/end, operational status, documents, and notes.
- **Machine History:** Unified machine profile aggregating ownership, installation, warranty, service tickets, service visits, maintenance logs, technical findings, replaced parts, and attached reports/manuals.
- **Technical Knowledge Base:** Searchable repository of manuals, installation guides, troubleshooting SOPs, error-code references, brochures, technical notes, and video links organized by category, brand, model, problem category, error code, and topic. (Future Phase 7: grounded AI technical assistant.)

### Module 5 — Management Dashboard & Analytics
- **Real-Time Live Analytics:** Sales pipeline & conversion analytics, Engineering response/resolution/workload/revisit analytics, Calendar utilization/conflicts, Customer health (open tickets, recurring issues), and Executive Overview with drill-down, date-range filters, and CSV/PDF export.
- **Strict Data Rule:** All KPIs and charts compute from live PostgreSQL queries—zero hardcoded sample statistics.

### Module 6 — Admin & System Configuration
- **Employee Directory & User Management:** Profile, employee ID, designation, reporting manager, multiple capabilities, granular module/action permissions, active/inactive status, working hours, leave/availability blocks.
- **Flexible RBAC + Capability System:** Module × Action matrix (`view`, `create`, `edit`, `assign`, `approve`, `export`, `delete`) plus custom capability tags.
- **System Configuration:** Configurable lead sources, pipeline stages, ticket categories, ticket statuses, event categories, task priorities, product categories, working hours, notification defaults, and company profile.
- **Approval Workflows:** Configurable approval gates for assignment overrides, critical record edits, and administrative actions.
- **Immutable Audit Logs:** Append-only history capturing actor, action, target entity, previous/new values, and timestamp—non-deletable by standard employees.

### Shared Platform Infrastructure
- **Customer 360:** Single tabbed view (Overview, Contacts, Sales, Machines, Service, Documents, Tasks, Activity Timeline).
- **Universal Search:** Cmd/Ctrl+K global search grouped by Customers, Contacts, Phone Numbers, Leads, Opportunities, Machines, Serial Numbers, Service Tickets, Products, and Knowledge Docs.
- **Notification Centre:** Real-time unread count, mark read/unread, type filtering, deep links to records.
- **Unified Activity Timeline:** Automatic event stream across all modules.
- **File Management:** Secure Supabase Storage attachments scoped to company/record permissions with signed URLs.
- **Comments & Internal Collaboration:** Separate internal-only notes vs. customer-visible report/acknowledgement notes.
- **PWA & Field Offline Resilience:** Responsive mobile UI, camera capture for field photos, installable PWA manifest, and local draft queueing for field visit forms when connectivity drops.

---

## 4. Non-Functional Requirements

- **Security:** Server-verified Supabase Auth sessions, strict PostgreSQL Row Level Security (RLS) on every table, server-side permission guards on all mutations, private storage buckets with signed access, Zod input validation, zero secret keys in client bundles.
- **Multi-Tenant SaaS Readiness:** Every business table includes `company_id` (and RLS enforces company isolation), even though Phase 1 launches with one primary company workspace. Subscription/billing UI is explicitly deferred.
- **Performance:** Sub-second navigation via Next.js Server Components, indexed queries on `company_id`, foreign keys, statuses, and timestamps, and cursor/offset pagination for large lists.
- **Reliability & Data Integrity:** Relational foreign keys, optimistic concurrency/updated_at checks on critical updates, soft deletion (`deleted_at`) for business records, immutable audit logs, database migrations under version control.
