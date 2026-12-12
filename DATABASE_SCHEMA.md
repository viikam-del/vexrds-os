# Company OS — Relational Database Schema

**Document Version:** 1.0  
**Database Engine:** PostgreSQL 17 (Supabase)  
**Status:** Phase 0 — Pending Approval

---

## 1. Core Modeling Rules

1. **Multi-Tenant Foundation:** Every business table includes `company_id UUID NOT NULL REFERENCES companies(id)` for future multi-company SaaS isolation.
2. **Customer vs. Lead Separation:** `leads` and `customers` are strictly separate tables. Converting/winning a lead links or creates a canonical `customers` row (`leads.converted_customer_id`).
3. **One Customer → Many Contacts, Locations, Machines:** `customer_contacts`, `customer_locations`, and `machine_instances` are normalized child/linked tables.
4. **Product Model vs. Machine Instance:** `products` (catalog models/consumables/parts) are distinct from `machine_instances` (individual serialized units installed at customer sites).
5. **Service Ticket vs. Service Visit:** `service_tickets` track the overall customer issue; `service_visits` represent individual dispatch/site visits (1-to-many).
6. **Multi-Employee Participation:** `calendar_events` use `event_participants`; `service_tickets` and `tasks` use dedicated assignment/participant join tables or primary + participant join tables.
7. **Maintainable Polymorphic Task & File Linking:** Explicit nullable entity-type + entity-id columns paired with a validation constraint (or explicit link columns) and indexed `(company_id, entity_type, entity_id)` lookups.
8. **Soft Delete vs. Immutable Logs:** Operational records use `deleted_at TIMESTAMPTZ` (and `deleted_by`); `audit_logs` and `activity_logs` are append-only (no `DELETE`/`UPDATE` policies for standard users).
9. **Audit Columns:** Operational tables carry `created_at`, `updated_at`, `created_by`, `updated_by` maintained via triggers and server actions.

---

## 2. Entity Relationship Overview

```text
companies
 ├── employees ──< employee_capabilities >── capabilities
 │       ├──< employee_roles >── roles ──< role_permissions >── permissions
 │       └──< employee_permission_overrides >── permissions
 ├── customers
 │       ├──< customer_contacts
 │       ├──< customer_locations
 │       ├──< leads / sales_opportunities ──< sales_activities / follow_ups
 │       ├──< machine_instances >── products ──< product_compatibilities
 │       └──< service_tickets
 │               ├──< ticket_assignments >── employees
 │               └──< service_visits ──< visit_parts_used / service_reports
 ├── calendar_events ──< event_participants >── employees
 ├── tasks ──< task_participants / task_comments
 ├── kb_documents
 ├── attachments (polymorphic entity link -> Supabase Storage)
 ├── notifications
 ├── activity_logs
 ├── approval_requests
 └── audit_logs
```

---

## 3. Detailed Table Specifications

### 3.1 Platform, Company & IAM (`Module 6`)

| Table | Key Columns | Notes & Constraints |
|---|---|---|
| `companies` | `id (PK)`, `name`, `slug (UQ)`, `industry`, `timezone`, `working_hours (JSONB)`, `logo_url`, `settings (JSONB)`, `created_at`, `updated_at` | Workspace root entity; Phase 1 seeds primary company. |
| `employees` | `id (PK)`, `company_id (FK)`, `auth_user_id (UUID, UQ nullable until accepted)`, `employee_code (UQ per company)`, `full_name`, `email (UQ per company)`, `phone`, `designation`, `reporting_manager_id (FK -> employees)`, `avatar_url`, `status (invited\|active\|inactive)`, `is_field_eligible (BOOL)`, `working_hours_override (JSONB)`, `created_at`, `updated_at`, `deleted_at` | Links Supabase `auth.users(id)` to business identity. |
| `capabilities` | `id (PK)`, `company_id (FK)`, `code`, `name`, `description`, `category` | E.g., `dtf_specialist`, `uv_commissioning`, `sales_demo`, `dispatch_lead`. |
| `employee_capabilities` | `employee_id (FK)`, `capability_id (FK)`, `proficiency_level (1-5)`, `PK(employee_id, capability_id)` | Supports multiple cross-functional capabilities per employee. |
| `roles` | `id (PK)`, `company_id (FK)`, `code`, `name`, `description`, `is_system (BOOL)` | E.g., `management_admin`, `head_engineer`, `field_engineer`, `sales_rep`, `operations_coordinator`. |
| `permissions` | `id (PK)`, `module`, `action`, `description`, `UQ(module, action)` | Seeded catalog: `module IN ('crm','customers','service','calendar','tasks','catalog','analytics','admin')`, `action IN ('view','create','edit','assign','approve','export','delete')` + granular special actions. |
| `role_permissions` | `role_id (FK)`, `permission_id (FK)`, `PK(role_id, permission_id)` | Grants permissions to roles. |
| `employee_roles` | `employee_id (FK)`, `role_id (FK)`, `PK(employee_id, role_id)` | Employees can hold multiple roles. |
| `employee_permission_overrides` | `employee_id (FK)`, `permission_id (FK)`, `effect (allow\|deny)`, `PK(employee_id, permission_id)` | Fine-grained per-employee exceptions without creating one-off roles. |
| `employee_unavailability` | `id (PK)`, `company_id (FK)`, `employee_id (FK)`, `type (leave\|training\|blocked)`, `start_at`, `end_at`, `reason`, `approved_by` | Used by calendar & dispatch conflict detection. |
| `system_configs` | `id (PK)`, `company_id (FK)`, `config_type`, `code`, `label`, `color`, `sort_order`, `is_default`, `is_active`, `metadata (JSONB)` | Configurable lead sources, pipeline stages, ticket categories/statuses, event categories, priorities, product categories. |

### 3.2 Customers & Sales CRM (`Module 1` & `Shared 360`)

| Table | Key Columns | Notes & Constraints |
|---|---|---|
| `customers` | `id (PK)`, `company_id (FK)`, `customer_code`, `business_name`, `normalized_name`, `category`, `relationship_manager_id (FK -> employees)`, `billing_address (JSONB)`, `shipping_address (JSONB)`, `status (active\|prospect\|inactive\|archived)`, `tax_id`, `notes`, `created_by`, `created_at`, `updated_at`, `deleted_at` | `normalized_name` + normalized phone/email index powers duplicate detection. |
| `customer_contacts` | `id (PK)`, `company_id (FK)`, `customer_id (FK)`, `full_name`, `designation`, `department`, `phones (TEXT[])`, `emails (TEXT[])`, `is_primary (BOOL)`, `notes`, `created_at`, `updated_at`, `deleted_at` | One customer → many contacts with multiple phones/emails. |
| `customer_locations` | `id (PK)`, `company_id (FK)`, `customer_id (FK)`, `location_name`, `address_line1`, `address_line2`, `city`, `state`, `postal_code`, `country`, `geo_lat`, `geo_lng`, `site_contact_id (FK -> customer_contacts)`, `is_primary (BOOL)`, `notes`, `deleted_at` | Supports customers with multiple printing facilities/branches. |
| `leads` | `id (PK)`, `company_id (FK)`, `lead_code`, `lead_name`, `business_name`, `contact_person`, `phone`, `email`, `address`, `city`, `location_label`, `business_category`, `product_interest`, `requirements`, `estimated_value (NUMERIC)`, `source_code`, `priority`, `assigned_to (FK -> employees)`, `status_code`, `next_followup_at`, `notes`, `converted_customer_id (FK -> customers nullable)`, `converted_at`, `created_by`, `created_at`, `updated_at`, `deleted_at` | Lightweight entry; supports supporting employees via `lead_supporters`. |
| `lead_supporters` | `lead_id (FK)`, `employee_id (FK)`, `PK(lead_id, employee_id)` | Cross-functional supporting staff on leads. |
| `sales_opportunities` | `id (PK)`, `company_id (FK)`, `opportunity_code`, `title`, `customer_id (FK)`, `lead_id (FK nullable)`, `stage_code`, `estimated_value (NUMERIC)`, `currency`, `probability`, `priority`, `owner_id (FK -> employees)`, `next_action`, `next_action_due_at`, `no_further_action_reason`, `expected_close_date`, `won_at`, `lost_at`, `lost_reason`, `notes`, `created_at`, `updated_at`, `deleted_at` | Enforces accountable `owner_id` and `next_action` or `no_further_action_reason` when active. |
| `opportunity_supporters` | `opportunity_id (FK)`, `employee_id (FK)`, `PK(opportunity_id, employee_id)` | Supports engineer/operations participation in deals. |
| `customer_interactions` | `id (PK)`, `company_id (FK)`, `customer_id (FK nullable)`, `lead_id (FK nullable)`, `opportunity_id (FK nullable)`, `interaction_type (call\|meeting\|visit\|demo\|discussion\|note\|status_change)`, `summary`, `details`, `employee_id (FK)`, `occurred_at`, `created_at` | Chronological customer & sales timeline. |
| `follow_ups` | `id (PK)`, `company_id (FK)`, `title`, `description`, `customer_id (FK nullable)`, `lead_id (FK nullable)`, `opportunity_id (FK nullable)`, `assigned_to (FK -> employees)`, `due_at`, `reminder_at`, `priority`, `status (pending\|completed\|cancelled)`, `completed_at`, `created_by`, `created_at`, `updated_at` | Supports supporting employees via `follow_up_supporters`. |

### 3.3 Products, Machine Registry & Knowledge Base (`Module 4`)

| Table | Key Columns | Notes & Constraints |
|---|---|---|
| `products` | `id (PK)`, `company_id (FK)`, `sku`, `name`, `brand`, `model`, `category_code`, `product_type (machine\|consumable\|spare_part\|accessory)`, `description`, `specifications (JSONB)`, `image_urls (TEXT[])`, `is_active (BOOL)`, `created_at`, `updated_at`, `deleted_at` | Catalog models & SKUs. |
| `product_compatibilities` | `machine_product_id (FK -> products)`, `compatible_product_id (FK -> products)`, `compatibility_type (consumable\|spare_part\|accessory)`, `PK(machine_product_id, compatible_product_id)` | Maps printers to compatible inks, films, heads, and parts. |
| `machine_instances` | `id (PK)`, `company_id (FK)`, `machine_code (UQ per company)`, `customer_id (FK)`, `customer_location_id (FK -> customer_locations)`, `product_id (FK -> products)`, `brand`, `model_name`, `serial_number`, `purchase_date`, `installation_date`, `warranty_start_date`, `warranty_end_date`, `installation_engineer_id (FK -> employees)`, `operational_status (pending_install\|active\|under_repair\|decommissioned)`, `notes`, `created_at`, `updated_at`, `deleted_at` | Unique `(company_id, serial_number)` where `serial_number IS NOT NULL AND deleted_at IS NULL`. |
| `kb_documents` | `id (PK)`, `company_id (FK)`, `title`, `doc_type (manual\|install_guide\|troubleshooting\|pdf\|brochure\|video\|error_code\|sop\|tech_note)`, `product_category_code`, `brand`, `product_id (FK nullable)`, `problem_category`, `error_code`, `topic_tags (TEXT[])`, `content_markdown`, `external_video_url`, `search_tsv (TSVECTOR generated)`, `is_published (BOOL)`, `created_by`, `updated_by`, `created_at`, `updated_at`, `deleted_at` | Full-text GIN index on `search_tsv`; attachments linked via `attachments`. |

### 3.4 Service & Engineering Management (`Module 2`)

| Table | Key Columns | Notes & Constraints |
|---|---|---|
| `service_tickets` | `id (PK)`, `company_id (FK)`, `ticket_number (UQ per company)`, `customer_id (FK)`, `contact_id (FK -> customer_contacts)`, `location_id (FK -> customer_locations)`, `machine_id (FK -> machine_instances nullable)`, `machine_serial_snapshot`, `service_category_code`, `priority`, `status_code`, `problem_description`, `reported_at`, `primary_engineer_id (FK -> employees nullable)`, `scheduled_at`, `assigned_at`, `first_response_at`, `resolved_at`, `closed_at`, `internal_notes`, `created_by`, `created_at`, `updated_at`, `deleted_at` | `ticket_number` generated sequentially (`TKT-YYYY-XXXX`). |
| `ticket_supporters` | `ticket_id (FK)`, `employee_id (FK)`, `role_label`, `PK(ticket_id, employee_id)` | Multiple supporting engineers per ticket. |
| `service_visits` | `id (PK)`, `company_id (FK)`, `ticket_id (FK)`, `visit_number (INT)`, `lead_engineer_id (FK -> employees)`, `visit_status (scheduled\|accepted\|en_route\|arrived\|in_progress\|waiting_parts\|escalated\|completed\|cancelled)`, `assigned_at`, `scheduled_start_at`, `scheduled_end_at`, `actual_arrival_at`, `service_start_at`, `service_end_at`, `diagnosis`, `work_performed`, `technical_findings`, `engineer_notes`, `customer_feedback`, `customer_confirmed (BOOL)`, `customer_acknowledged_by`, `customer_acknowledged_at`, `client_sync_id (UUID nullable UQ)`, `created_at`, `updated_at` | `client_sync_id` ensures idempotent mobile offline sync! |
| `visit_engineers` | `visit_id (FK)`, `employee_id (FK)`, `PK(visit_id, employee_id)` | Tracks multi-engineer attendance on a single visit. |
| `visit_parts_used` | `id (PK)`, `company_id (FK)`, `visit_id (FK)`, `product_id (FK -> products nullable)`, `part_name`, `part_number`, `quantity (NUMERIC)`, `notes` | Links replaced parts back to machine history & product catalog. |
| `service_reports` | `id (PK)`, `company_id (FK)`, `ticket_id (FK)`, `visit_id (FK)`, `report_number (UQ per company)`, `recommendations`, `resolution_status`, `pdf_storage_path`, `generated_by`, `generated_at` | Archived PDF linked to Customer 360 and Machine History. |

### 3.5 Central Calendar, Tasks & Shared Infrastructure (`Module 3`, `Module 6`, `Shared`)

| Table | Key Columns | Notes & Constraints |
|---|---|---|
| `calendar_events` | `id (PK)`, `company_id (FK)`, `title`, `category_code`, `description`, `customer_id (FK nullable)`, `opportunity_id (FK nullable)`, `service_ticket_id (FK nullable)`, `service_visit_id (FK nullable)`, `location_text`, `start_at`, `end_at`, `primary_employee_id (FK -> employees)`, `priority`, `reminder_minutes (INT)`, `status (scheduled\|completed\|cancelled\|rescheduled)`, `conflict_override_reason`, `conflict_overridden_by`, `created_by`, `created_at`, `updated_at`, `deleted_at` | Single unified calendar source across Sales, Service, and Internal work. |
| `event_participants` | `event_id (FK)`, `employee_id (FK)`, `invite_status (pending\|accepted\|declined\|suggested_reschedule)`, `suggested_start_at`, `suggested_end_at`, `response_note`, `responded_at`, `PK(event_id, employee_id)` | Powers multi-employee invites & Accept/Decline/Suggest flows. |
| `tasks` | `id (PK)`, `company_id (FK)`, `title`, `description`, `owner_id (FK -> employees)`, `due_at`, `priority`, `status (todo\|in_progress\|blocked\|done\|cancelled)`, `entity_type (customer\|lead\|opportunity\|ticket\|machine\|internal nullable)`, `entity_id (UUID nullable)`, `completed_at`, `created_by`, `created_at`, `updated_at`, `deleted_at` | Universal tasks across any module. |
| `task_supporters` | `task_id (FK)`, `employee_id (FK)`, `PK(task_id, employee_id)` | Supporting assignees. |
| `record_comments` | `id (PK)`, `company_id (FK)`, `entity_type`, `entity_id`, `author_id (FK -> employees)`, `body`, `is_internal (BOOL DEFAULT true)`, `created_at`, `updated_at`, `deleted_at` | Separates internal team notes from customer-facing notes. |
| `attachments` | `id (PK)`, `company_id (FK)`, `entity_type`, `entity_id`, `bucket_name`, `storage_path`, `file_name`, `mime_type`, `size_bytes`, `uploaded_by (FK -> employees)`, `created_at`, `deleted_at` | Unified attachment metadata pointing to Supabase Storage. |
| `notifications` | `id (PK)`, `company_id (FK)`, `recipient_employee_id (FK -> employees)`, `type`, `title`, `body`, `entity_type`, `entity_id`, `is_read (BOOL)`, `read_at`, `created_at` | Real-time inbox; Realtime enabled for recipient. |
| `activity_logs` | `id (PK)`, `company_id (FK)`, `actor_employee_id (FK -> employees nullable)`, `action`, `summary`, `entity_type`, `entity_id`, `customer_id (FK nullable)`, `metadata (JSONB)`, `occurred_at` | Unified activity timeline across Customer 360 and records. |
| `approval_requests` | `id (PK)`, `company_id (FK)`, `request_type (conflict_override\|assignment_approval\|record_change\|admin_action)`, `entity_type`, `entity_id`, `requested_by (FK -> employees)`, `approver_id (FK -> employees nullable)`, `payload (JSONB)`, `reason`, `status (pending\|approved\|rejected\|cancelled)`, `decision_note`, `decided_at`, `created_at` | Configurable approval workflow tracking. |
| `audit_logs` | `id (PK)`, `company_id (FK)`, `actor_user_id (UUID)`, `actor_employee_id (UUID)`, `action`, `entity_type`, `entity_id`, `previous_values (JSONB)`, `new_values (JSONB)`, `ip_address`, `user_agent`, `created_at` | Append-only immutable compliance log. No UPDATE/DELETE allowed. |

---

## 4. Indexing, RLS & Storage Design

### Critical Indexes
- **Foreign keys & tenant scoping:** Every table indexed on `(company_id)` and all foreign keys (`customer_id`, `assigned_to`, `primary_engineer_id`, `ticket_id`, `machine_id`, `owner_id`).
- **Active record partial indexes:** `CREATE INDEX ... ON customers(company_id, business_name) WHERE deleted_at IS NULL;`
- **Calendar conflict & range scans:** `CREATE INDEX idx_calendar_events_range ON calendar_events(company_id, start_at, end_at) WHERE deleted_at IS NULL AND status <> 'cancelled';`
- **Full-text search:** `GIN` index on `kb_documents.search_tsv` and trigram (`pg_trgm`) GIN indexes on `customers.normalized_name`, `machine_instances.serial_number`, `service_tickets.ticket_number`, and `leads.phone` for fast universal search and duplicate detection.

### Supabase RLS Patterns (PostgreSQL 17)
- **Enable RLS on all `public` tables.**
- **Role-targeted policies:** Always `TO authenticated`, never deprecated `auth.role()`.
- **InitPlan optimization:** Always wrap `auth.uid()` as `(select auth.uid())`.
- **Views:** Every reporting/analytics view uses `WITH (security_invoker = true)`.
- **Update policies:** Every `UPDATE` policy pairs with a `SELECT` policy and specifies both `USING` and `WITH CHECK` (preventing cross-company row hijacking).
- **Private helper schema (`private`):** Permission lookup helper `private.current_employee_has_permission(p_module TEXT, p_action TEXT)` validates `(select auth.uid())` against active `employees`, `employee_roles`, `role_permissions`, and `employee_permission_overrides` without exposing internal helper functions to `anon`/`authenticated` RPC calls unless intentionally scoped.

### Supabase Storage Buckets
1. `company-attachments` (Private): Customer docs, lead/opportunity files, ticket/visit photos, task files, generated service report PDFs.
2. `knowledge-base` (Private): Machine manuals, troubleshooting PDFs, SOPs, brochures.
3. `avatars` (Private or signed): Employee profile photos.
- **Storage RLS:** Upserts grant `SELECT` + `INSERT` + `UPDATE` scoped to `(storage.foldername(name))[1] = current_company_id::text` and active employee status.
