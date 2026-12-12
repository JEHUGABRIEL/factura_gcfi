# AGENTS.md

## Project

- Offline-first French invoicing PWA for GCFI-Telecom: React 19, Vite 8, TypeScript, Tailwind 3, Dexie/IndexedDB, Supabase (Postgres + RLS + Deno Edge Functions), react-pdf.
- `knowledge.md` (root) is the detailed source of truth for behavior, tickets and pitfalls. Read the relevant section before touching PDF, sync, auth/roles, signature/cachet or the invoice workflow; `README.md` is only an overview.
- User-facing text, PDF content, code comments and commit messages are French. Amounts are FCFA, displayed as integers.

## Commands

- Node >= 22.6 is required: `npm test` runs `.ts` files directly with `node --test` (no Vitest/Jest in this repo).
- `npm run dev` (5173), `npm run build` (`tsc -b && vite build`), `npm run preview` (4173).
- `npm test` runs all `src/**/*.test.ts`; single test: `node --test src/lib/totals.test.ts`.
- Typecheck alone: `npx tsc -b --pretty false`. `npm run lint` does not typecheck; it ignores `supabase/functions` (Deno) and generated dirs (`.agents`, `.verify`, `dev-dist`).
- `npm run verify:pdf` renders/checks the control PDF into `.verify/`; add `-- --strict` to also fail on placeholder company values.
- `npm run icons` only after changing `public/logo.svg`; the PWA manifest must keep PNG icons.
- CI (`.github/workflows/ci.yml`) order: `npm ci` -> `npm audit --audit-level=high` -> `npx tsc -b` -> `npm test` -> `npm run verify:pdf` -> `npm run build`.
- Setup: `npm install`, then `copy .env.example .env.development.local`. Without Supabase keys, dev falls back to offline test login `test@factura-gcfi-telecom.local` / `test1234`; sync is disabled. `.env.production.local` is for local production builds only; Vercel uses its own Production/Preview scopes.
- `auth:configure` and `assets:upload` are dry-run by default (`-- --apply` to change a real project). `node scripts/verify-workflow-security.mjs` is not an npm script: it makes real authenticated calls and needs `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SECRETARY_EMAIL`, `SECRETARY_PASSWORD` (creates a `TEST-RLS-*` draft unless `TEST_INVOICE_ID` is set).
- `npm run detect-duplicates` and `npm run cleanup-duplicates -- --confirm` work on the **remote** Supabase DB (not IndexedDB) via `scripts/lib/supabase-rest.ts`; they auto-load `.env.local` and need `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_ANON_KEY` + `ADMIN_EMAIL`/`ADMIN_PASSWORD`. The gitignored `duplicates-report.json` must be reviewed first; cleanup refuses without `--confirm`.

## Data and architecture

- Dexie DB in `src/db/db.ts` uses IndexedDB name `factura-rca`. Do not rename it: renaming creates an empty DB and loses local data.
- Every local mutation sets `syncStatus: 'pending'`; deletions are soft (`deletedAt`, never `delete()`); list queries filter deleted rows. Keep `clientSnapshot` on invoices so issued invoices survive client deletion.
- `src/lib/sync.ts` pushes pending rows then pulls. `supabase-schema.sql` is the real security boundary (RLS); the anon key is public. Re-run the schema after any schema change or pushes fail with `PGRST204`. `npm test` applies it twice via PGlite (`src/lib/workflowDatabase.test.ts`), so keep it idempotent. `invoice_history` is append-only (trigger + revoked update/delete; push uses `ignoreDuplicates`); only `reset_demo_database` may purge it. Sensitive events go to `security_events`, read-only for admins.
- Roles: `secretary`, `admin`, `superadmin`. Profile writes go only through Edge Functions `create-user`/`manage-user` (service_role). Keep `is_superadmin()` and role helpers `security definer` to avoid RLS recursion. Admins enroll TOTP in `/security`; `MfaGate` forces AAL2 sessions to `/mfa`.
- Invoice statuses `pending_approval`/`approved`/`rejected` are workflow-only (`WORKFLOW_STATUSES`), never options in the manual status menu; transitions go through `src/lib/invoiceTransitions.ts` + `permissions.ts` and server RLS.
- Money rules in `src/lib/totals.ts`: `vatRate` is a percentage (19, not 0.19) and VAT applies after the discount. Do not change totals/tax/discount logic without explicit approval.
- PDFs (`src/pdf/InvoicePDF.tsx`) render stored values, not recomputed ones.
- Company data is shared: `src/config/company.ts` only re-exports `supabase/functions/_shared/company.ts`. Edit the shared Deno file (the app compiles it too) and re-run `npm run verify:pdf` after changing printable values.
- Dev must never point at production: `src/lib/supabase.ts` throws when `VITE_SUPABASE_URL` is the prod ref (`xrapbhqfnmssnjxlntbw`) in dev unless `VITE_ALLOW_PRODUCTION_DB_IN_DEV=true`. Keep dev keys in `.env.development.local` (dev project `factura-rca-dev`) and prod keys in `.env.production.local` (local builds only); both are gitignored. Rotation procedure is in `knowledge.md` (ticket 69).

## Repo-specific gotchas

- Dexie: add a new schema version; never edit a released version. `useLiveQuery` must get an async querier: `useLiveQuery(async () => ...)`.
- TypeScript: `verbatimModuleSyntax` (use `import type`), `noUnusedLocals`/`noUnusedParameters`, `erasableSyntaxOnly` (no enums or parameter properties).
- PDF: amounts are integers with a plain-space thousands separator and no suffix; all-caps labels are written literally (no `textTransform`/`letterSpacing`); never nest `Document` inside `Document`; PDF actions are disabled for drafts. `verify-pdf.mjs` loads `verify-pdf.tsx` through Vite SSR: never import verify-pdf from app code.
- UI: use `ConfirmModal`, not `window.confirm`; render modals outside the opening `<form>`; action icon buttons stay always visible and need `title` + `aria-label`.
- PWA/CSP: Montserrat is self-hosted via `@fontsource-variable/montserrat` (Inter is kept only for the sidebar header; no Google Fonts). New external APIs must be added to `connect-src` in `vercel.json` and covered in `src/lib/securityHeaders.test.ts`; keep `navigateFallbackDenylist` in `vite.config.ts` in sync.
- Edge Functions are Deno (`create-user`, `manage-user`, `security-alert`, `notify-approval`, `send-invoice-email`, `generate-signed-pdf`, `mark-invoice-sent`, `_shared`), excluded from ESLint and not built by `npm run build`; deploy individually with `npx supabase functions deploy <name>`. Deploy `security-alert` with `--no-verify-jwt` (anonymous failed-login reporting; the function still checks admin itself for deletion alerts). Email/PDF functions need secrets such as `RESEND_API_KEY`, `NOTIFY_FROM_EMAIL`, `APP_URL`; alerts optionally use `SECURITY_ALERT_EMAIL`.
- Do not rename the `factura-rca` IndexedDB name or change the production URL `https://factura-rca.vercel.app`. Backups use `app: 'factura-gcfi-telecom'`, but `restoreBackup` must keep accepting legacy `'factura-rca'` files.
- `supabase/functions/generate-signed-pdf/index_test.ts` is a Deno test and is not run by `npm test` or CI.
