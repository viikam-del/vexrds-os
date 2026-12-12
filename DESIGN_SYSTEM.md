# Company OS — UI/UX Design System

**Document Version:** 1.0  
**Status:** Phase 0 — Pending Approval

---

## 1. Design Direction & Aesthetic Principles

Company OS aims for the clarity, precision, and calm density of **Linear, Notion, and Stripe**—purpose-built for everyday operational work in an industrial machinery & service company.

- **Do:** Crisp surfaces, subtle 1px borders, clear typographic hierarchy, restrained semantic accents, high-contrast scannable data tables, effortless mobile touch targets (`>= 44px`) for field engineers.
- **Avoid:** Heavy drop shadows, rainbow gradient cards, cluttered sidebars, legacy ERP tables without breathing room, dense intimidating multi-column forms, or non-functional decorative UI controls.

---

## 2. Color & Token System (Light Default + Optional Dark Mode)

| Token Role | Light Mode Intent | Usage |
|---|---|---|
| `--bg-canvas` | `#F9FAFB` (Cool Off-White) | App workspace backdrop |
| `--bg-surface` | `#FFFFFF` | Cards, panels, tables, drawers |
| `--bg-subtle` | `#F3F4F6` | Sidebar active hover, table headers, input backgrounds |
| `--border-default` | `#E5E7EB` | 1px hairlines between sections, cards, rows |
| `--text-primary` | `#111827` | Headings, primary record titles, metrics |
| `--text-secondary` | `#4B5563` | Supporting labels, metadata, timestamps |
| `--text-muted` | `#6B7280` | Placeholders, empty state captions |
| `--brand-primary` | `#0F172A` / `#2563EB` (Slate + Crisp Cobalt) | Primary CTAs, active nav accent, focus rings |
| `--status-success` | `#059669` (Emerald) | Won, Resolved, Active, Accepted |
| `--status-warning` | `#D97706` (Amber) | Pending Assignment, Waiting for Parts, Due Today |
| `--status-danger` | `#DC2626` (Rose/Red) | Overdue, Escalated, Conflict Warning, Breakdown |
| `--status-info` | `#0284C7` (Sky) | Scheduled, In Progress, Demo |

### Calendar Event Category Palette
Muted tinted pills with a crisp 3px left accent bar so multi-category calendars stay readable without visual noise:
- **Sales / Demo / Visit:** Indigo / Blue tint
- **Installation / Commissioning:** Emerald tint
- **Breakdown / Repair:** Rose / Amber tint
- **Maintenance / Inspection:** Teal tint
- **Internal / Training / Task:** Slate tint

---

## 3. Typography, Spacing & Radii

- **Font Family:** `Inter` (UI & body) + `JetBrains Mono` (Ticket numbers `TKT-2026-0042`, Machine codes `MCH-0108`, Serial numbers, timestamps).
- **Scale:**
  - Page Title: `20px–24px` (`font-semibold tracking-tight`)
  - Section Heading: `15px–16px` (`font-semibold`)
  - Body / Table Cell: `13.5px–14px`
  - Metadata / Badge: `12px` (`font-medium`)
- **Spacing:** `4px` base grid (`4, 8, 12, 16, 20, 24, 32`). Standard card padding `16px–20px`; compact table row height `44px` on desktop, `56px+` card rows on mobile.
- **Border Radius:** `8px` cards/modals, `6px` buttons/inputs, `9999px` status pills/avatars.

---

## 4. Layout & Responsive Shell

### Desktop (`>= 1024px`)
- **Left Sidebar (`240px`, collapsible to `64px`):** Company switcher/header + permission-filtered workflow groups.
- **Top Bar (`56px`):** Breadcrumb/Page Context, Global `Cmd/Ctrl+K` Search Trigger, Quick Create (`+`), Notification Inbox Bell, Employee Avatar Menu.
- **Main Workspace:** Fluid container (`max-w-[1440px]`) with contextual header (`Title + Primary Action + Filters`).

### Mobile & Field Engineer View (`< 768px`)
- **Single-Column Cards:** Tables collapse gracefully into structured action cards.
- **Sticky Bottom Nav:** 4 core tabs (`Today`, `Tickets`, `Calendar`, `Catalog/KB`) + `More`.
- **Touch-First Visit Action Bar:** Large full-width primary action button matching current visit step (`Accept Assignment` → `Start Travel` → `Arrived at Site` → `Start Service` → `Complete & Submit Report`), plus instant camera upload button (`capture="environment"`).

---

## 5. Personalized Home Workspaces

Every employee lands on `/` and receives widgets composed from their active roles, permissions, and capabilities:
- **Management Workspace:** Company KPIs (live counts), Today's Appointments & Field Calls, Pending Approvals Queue, Team Workload & Overdue Alerts, Quick Drill-downs.
- **Sales Workspace:** Follow-ups Due & Overdue, My Active Opportunities, Today's Meetings/Demos, Recent Customer Interactions, New Leads Assigned.
- **Engineer Workspace:** Today's Schedule (field calls + invited sales demos), Assigned Open Tickets, Pending Service Reports, Revisits & Escalations, Quick Machine/KB lookup.
- **Operations Workspace:** Assigned Tasks, Cross-Department Coordination Items, Customer Onboarding/Catalog Updates, Shared Team Calendar.

---

## 6. Reusable Component Inventory & UX Standards

- **Core Primitives (`src/components/ui/`):** Button, Input, Textarea, Select/Combobox, Date/Time Picker, Table, Card, Badge, Dialog, Sheet/Drawer, Tabs, DropdownMenu, Tooltip, Toast/Sonner, Skeleton.
- **Platform Shared Components (`src/components/shared/`):**
  - `PageHeader` (title, subtitle, breadcrumbs, primary CTA)
  - `DataTable` (sorting, filtering, pagination, URL-synced state, empty/loading states)
  - `StatusBadge` (consistent color/dot mapping from `system_configs`)
  - `EntityTimeline` (unified chronological activity & comment stream)
  - `AttachmentManager` (drag-drop/camera upload, progress, signed preview/download)
  - `ConfirmActionDialog` (required for delete, archive, reassign, escalate)
  - `EmptyState` (clear explanation + direct next action button)
- **Strict UX Rule:** Every rendered button, filter, tab, and link must execute real database-backed behavior—no stubbed alerts or static placeholders.
