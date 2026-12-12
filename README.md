# Company OS — VEXRDS Business Operating Platform

Unified SaaS operating platform for industrial printing machinery sales, consumables, field service engineering, scheduling, and management visibility.

## Phase 0 & 1 Documentation
- [PRD.md](./PRD.md)
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)
- [PERMISSIONS.md](./PERMISSIONS.md)
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)
- [WORKFLOWS.md](./WORKFLOWS.md)
- [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md)

## Local Setup

1. Copy `.env.example` to `.env.local` and supply your Supabase project keys:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (server-only, never expose publicly)
   - `NEXT_PUBLIC_APP_URL`
2. Apply SQL migrations in `supabase/migrations/` in numeric order (`0001` through `0005`).
3. Bootstrap your initial company + first Management/Admin employee via SQL or seed script (`private.bootstrap_company_defaults`).
4. Install dependencies and run verification checks:
   ```bash
   npm install
   npm run typecheck
   npm test
   npm run lint
   npm run build
   npm run dev
   ```

## Security & Backup Notes
- PostgreSQL Row Level Security (RLS) is enabled on every `public` table using `TO authenticated` and `(select auth.uid())`.
- All attachments live in private Supabase Storage buckets accessed via short-lived signed URLs.
- Audit logs (`audit_logs`) are strictly append-only; standard employees cannot edit or delete historical audit entries.
- Backups rely on Supabase PostgreSQL automated daily backups (or `pg_dump` snapshots before schema migrations).
