# Company OS — VEXRDS Business Operating Platform

Unified, mobile-first SaaS operating platform for industrial printing machinery sales, consumables, field service engineering, scheduling, AMC contracts, and management visibility.

## Architecture & Spec Docs
- [PRD.md](./PRD.md)
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)
- [PERMISSIONS.md](./PERMISSIONS.md)
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)
- [WORKFLOWS.md](./WORKFLOWS.md)
- [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md)

## Implemented Capabilities
- **Central Core & IAM (`/admin`, `/settings`)**: Multi-role + multi-capability RBAC, per-employee permission overrides (`grant`/`revoke`), configurable pipeline/ticket statuses & working hours, immutable audit log, universal `Ctrl+K` search, Realtime notification drawer, and employee self-service profile/password settings (`/settings`).
- **Central Calendar & Universal Tasks (`/calendar`, `/tasks`)**: Day/Week/Month/Agenda views, personal/team/company filters, multi-employee event invitations with accept/decline/suggest, conflict detection with manager override approvals, recurring events, and cross-module tasks.
- **Sales CRM & Quotations (`/crm`, `/crm/leads`, `/crm/pipeline`, `/crm/follow-ups`)**: Multi-source leads, duplicate-checked Customer 360 conversion, optimistic Kanban pipeline (plus mobile stage switcher), GST/Proforma Quotation builder with branded PDF generation (`/api/crm/quotes/[id]/pdf`) & WhatsApp share, and Won-Deal Machine + Installation Ticket handoff.
- **Field Service, Dispatch & Customer Portal (`/service`, `/service/my-day`, `/service/dispatch`, `/service/tickets`, `/share/[token]`)**: Multi-visit tickets, conflict-checked dispatch board, mobile-first Engineer Workspace (`My Field Day`) with offline **Parts Used** queuing & idempotent sync, Service Report PDFs, and token-gated Customer Share Portal (`/share/[token]`) with live customer sign-off & rating.
- **Catalogue, Machines, AMC & Knowledge Base (`/catalog`, `/machines`, `/knowledge`, `/intelligence/amc`)**: Spare parts stock decrement, Machine 360 history, printable Code 39 Asset Tag stickers, Warranty & AMC Coverage Certificate PDFs (`/api/amc/[id]/certificate`), 1-click Preventive Maintenance & Renewal Opportunity generation, and searchable KB SOPs/error codes.
- **Management Intelligence & AI (`/management`, `/management/approvals`, `/intelligence/predictive`, `/assistant`)**: Live database analytics with CSV exports, approval workflows, predictive risk scoring, nightly automation sweep (`/api/cron/automation`), AI Technical Copilot, Business Card OCR, and Voice-to-CRM extraction.

## Local Setup & Running

1. Copy `.env.example` to `.env.local` and supply your Supabase keys:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (server-only; needed for automatic email invites & nightly cron runs)
   - `NEXT_PUBLIC_APP_URL`
   - Optional: `GEMINI_API_KEY` (for AI Copilot/OCR) and `CRON_SECRET`
2. Apply SQL migrations in `supabase/migrations/` in numeric order (`0001` through `0016`).
3. Verify, build, and run:
   ```bash
   npm install
   npm run typecheck
   npm test
   npm run lint
   npm run build
   npm run start
   ```

## Security & Operations Notes
- PostgreSQL Row Level Security (RLS) is enabled across all `public` tables (`TO authenticated` using `(select auth.uid())`), backed by trigger guards against employee/approval self-escalation.
- Attachments live in private Supabase Storage buckets accessed via short-lived signed URLs.
- Enable **Leaked Password Protection** in Supabase Auth settings (`Authentication -> Providers / Password Security`) for production deployments.
- Audit logs (`audit_logs`) are strictly append-only.
