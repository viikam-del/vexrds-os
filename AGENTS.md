<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Commands

Run from repo root (`d:\AG\VEXRDS OS`):

```sh
npm run dev         # Start local Next.js dev server
npm run check       # Single static gate: typecheck + lint + unit tests
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm test            # vitest run
npm run build       # Production Next.js build
```

On Windows PowerShell 5.1, chain commands with `; if ($LASTEXITCODE -eq 0) { ... }` rather than `&&` (`npm run check` executes inside `cmd.exe` so `&&` works inside `package.json`).

## Repository Layout & Boundaries

- `src/app/` — Next.js App Router (`(auth)`, `(workspace)`, `share/[token]`, `api/`). Next.js 16 uses `src/proxy.ts` instead of `middleware.ts`.
- `src/core/` — Cross-cutting platform infrastructure (`auth`, `db`, `audit`, `activity`, `comments`, `errors`, `files`, `notifications`, `search`).
- `src/modules/` — Domain services & Zod schemas (`admin`, `amc`, `analytics`, `approvals`, `calendar`, `catalog`, `crm`, `customers`, `intelligence`, `service`, `tasks`). Reference module for patterns: `src/modules/crm/`.
- `src/components/` — `ui/` (primitives), `layout/` (AppShell/Sidebar/TopBar), `shared/`, `modules/` (client views). Keep business rules and DB queries in `src/modules/` and `src/core/`, not UI components.
- `supabase/migrations/` — Sequential PostgreSQL + RLS migrations (`0001`–`0016`). Treat shipped migrations as immutable; add a new numbered migration for schema changes.
- Docs on demand: [ARCHITECTURE.md](./ARCHITECTURE.md), [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md), [PERMISSIONS.md](./PERMISSIONS.md), [WORKFLOWS.md](./WORKFLOWS.md).

## Setup & Guardrails

- **Environment**: Copy `.env.example` to `.env.local` with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (server-only, never expose with `NEXT_PUBLIC_`), and `NEXT_PUBLIC_APP_URL`. `GEMINI_API_KEY` and `CRON_SECRET` are optional.
- **Tenant & Auth invariants**: Always derive employee/company identity via `src/core/auth/context.ts` on the server, scope queries explicitly by `company_id`, keep RLS enabled `TO authenticated` using `(select auth.uid())`, and keep `audit_logs` append-only.
- **Workspace secrets**: Never commit `.env.local` or `.agents/plugins/supabase-company/`.

## Observed Gotchas

- **React 19 ESLint**: `react-hooks/set-state-in-effect` errors on synchronous `setState` inside `useEffect`. Derive state during render, compute initial state lazily, or update inside event/async callbacks instead.
- **PDF generation (`pdf-lib`)**: Standard WinAnsi fonts throw on `₹` (`U+20B9`) and non-WinAnsi characters. Always pass text through the ASCII/WinAnsi sanitizer and format INR as `Rs.` inside PDF generators (`/api/crm/quotes/[id]/pdf`, `/api/amc/[id]/certificate`, service reports).
- **Navigation links**: Use Next.js `Link` or `useRouter().push()` for internal workspace routes instead of `window.location.href` (caught by `@next/next/no-html-link-for-pages` / `no-location-assign-relative-destination`).

