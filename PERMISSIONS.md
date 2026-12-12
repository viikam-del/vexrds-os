# Company OS — Authentication & Permissions Strategy

**Document Version:** 1.0  
**Status:** Phase 0 — Pending Approval

---

## 1. Authentication & Onboarding Flow

1. **Invite-Only Employee Access:** There is no open public self-registration for Company OS. An administrator creates an `employees` record and sends a Supabase Auth invitation (or temporary credential onboarding link).
2. **Server-Side Session Verification:**
   - Uses `@supabase/ssr` with HTTP-only cookies across Next.js Middleware, Server Components, Server Actions, and Route Handlers.
   - Server code always calls `supabase.auth.getUser()` (never trusts client-sent user IDs or unverified session claims).
3. **Authorization Claims Rule:**
   - **Never** store roles, permissions, or `company_id` in `user_metadata` (`raw_user_meta_data` is user-editable).
   - Store `company_id` and `employee_id` in `app_metadata` (admin-controlled) **and** verify live employee `status = 'active'` and permissions from the PostgreSQL tables on sensitive operations so deactivating an employee takes effect immediately.
4. **Session & Account Deactivation:**
   - Setting an employee `status = 'inactive'` immediately blocks RLS and server actions (checked against `employees.status = 'active'`).
   - Admins can also revoke active sessions via Supabase Admin API when offboarding staff.

---

## 2. Hybrid Capability + Permission Model

Company OS separates **what an employee can do (Permissions)** from **what skills/responsibilities they hold (Capabilities)** and **who owns a record (Assignments)**.

### A. Modules & Standard Actions
Every module supports granular action keys:
- **Modules:** `crm`, `customers`, `service`, `calendar`, `tasks`, `catalog`, `analytics`, `admin`
- **Actions:** `view`, `create`, `edit`, `assign`, `approve`, `export`, `delete`

### B. Special Cross-Cutting Permissions
- `service.dispatch` — Allocate engineers and override suggested schedules
- `calendar.override_conflict` — Save overlapping events with logged reason
- `admin.audit_view` — View immutable audit logs
- `records.view_all_company` vs. `records.view_assigned` — Scope visibility where appropriate

### C. Capability Tags (Cross-Functional Flexibility)
Capabilities describe real-world skills without locking employees to a single department:
- `sales_acquisition`, `technical_demo`, `installation_commissioning`, `breakdown_repair`, `dtf_specialist`, `uv_specialist`, `sublimation_specialist`, `operations_coordination`, `management_oversight`
- Example: A field engineer with `technical_demo` capability can be invited to sales product demonstrations and appears in engineer capability suggestions.

---

## 3. Initial Default Roles (Fully Customizable in Module 6)

| Module / Action | Management / Admin | Head Engineer | Field Engineer | Sales & Marketing | Operations |
|---|---|---|---|---|---|
| **Home Workspace** | Management View | Engineer + Dispatch View | Engineer Mobile View | Sales View | Operations View |
| **Customers (`customers`)** | All (`view..delete`) | `view`, `create`, `edit` | `view` (assigned/service) | `view`, `create`, `edit`, `export` | `view`, `create`, `edit` |
| **Sales CRM (`crm`)** | All (`view..delete`) | `view` | `view` (invited demos/leads) | `view`, `create`, `edit`, `assign`, `export` | `view`, `create` (inbound leads) |
| **Service & Eng (`service`)** | All (`view..delete`) | `view`, `create`, `edit`, `assign`, `approve`, `export` | `view`, `create`, `edit` (own/assigned visits & reports) | `view`, `create` (log customer issues) | `view`, `create`, `edit` (coordination) |
| **Calendar (`calendar`)** | All + `override_conflict` | All + `override_conflict` | `view`, `create`, `edit` (own + respond invites) | `view`, `create`, `edit` (own + invite team) | `view`, `create`, `edit` |
| **Tasks (`tasks`)** | All (`view..delete`) | `view`, `create`, `edit`, `assign` | `view`, `create`, `edit` (own/assigned) | `view`, `create`, `edit`, `assign` | `view`, `create`, `edit`, `assign` |
| **Catalog & KB (`catalog`)** | All (`view..delete`) | `view`, `create`, `edit`, `approve` | `view`, `create` (tech notes/KB drafts) | `view` (brochures/specs) | `view`, `create`, `edit` (catalog/machines) |
| **Analytics (`analytics`)** | `view`, `export` (full) | `view`, `export` (service/team) | `view` (own stats) | `view` (own/sales stats) | `view` (ops stats) |
| **Admin (`admin`)** | All (`view..delete` + audit) | `view` (team availability) | — | — | — |

*(Note: Individual employees can combine multiple roles or receive per-permission `allow`/`deny` overrides.)*

---

## 4. Enforcement Architecture (Defense in Depth)

1. **PostgreSQL RLS (Non-Bypassable Floor):**
   - Every table verifies `company_id = private.current_company_id()` and active employee status.
   - Sensitive tables (`audit_logs`, `role_permissions`, `system_configs`) restrict writes to authorized roles.
   - `audit_logs` permits `INSERT` only via server-verified context and forbids `UPDATE`/`DELETE` for all roles.
2. **Server Actions & Route Handlers (Authoritative Guard):**
   - Every server mutation starts with `const ctx = await requireAuthContext();` and `requirePermission(ctx, module, action)`.
   - Record-level ownership/assignment checks run server-side (e.g., an engineer updating a `service_visit` must be assigned to the visit or hold `service.assign`/`service.edit` company-wide permission).
3. **UI Adaptation (UX Only):**
   - Navigation items, quick actions, and personalized home widgets render conditionally based on `ctx.permissions` and `ctx.capabilities`, preventing clutter while never relying on hidden buttons for security.
4. **Testing Requirement:**
   - Every permission-gated feature is tested across at least 3 distinct accounts (Management Admin, Sales Rep, Field Engineer) to confirm both positive access and negative `403 Forbidden` / RLS denial.
