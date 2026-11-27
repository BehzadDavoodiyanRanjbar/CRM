# PROGRESS (updated 2026-11-19)

## Stack change (important)
Prisma could not be used: `binaries.prisma.sh` is blocked in the build sandbox (Prisma 6 and 7 `generate` need it) and the owner has no local Claude Code. DB layer is now **Drizzle ORM + better-sqlite3**. Migrations are SQL files in `./drizzle` applied at start by `migrateDb`; no CLI/download needed at runtime. Schema stays PostgreSQL-portable. Old schema: `docs/legacy/prisma-schema-reference.prisma`.

## Done and verified (phases 0–4)
- Rules/engine/importer/permissions: pure modules, unit-tested (`tests/rules|jalali|import|engine.test.ts`).
- DB layer: `src/db`, `src/lib/dal/{core,admin,weights,crm,templates,items,checklists,execution}.ts` — every query injects `tenantId` from the server-side Ctx.
- Tests on a real in-memory SQLite DB: `tests/dal.test.ts` (tenant isolation for every resource type, roles, importer counts vs independent fixture) and `tests/e2e-db.test.ts` (firm → customer → tax dossier → project 1403 → team → build → assign → execute → approve → dashboard → xlsx).
- UI (Next.js 15, Persian RTL, Vazirmatn, Persian digits): login, projects, customers (contacts/notes/dossiers/projects), project page + dashboard, checklist builder, inbox, item page (execution/approvals/evidence), template library, users/teams/weights, platform admin, Excel export.
- Scripts: `npm run setup` (env + migrate + import templates), `npm run db:seed` (demo, refuses in production), `npm run import:templates`.

## Added since (Oct-Nov 2026)
Moodian e-invoicing (sandbox verified, invoice sent OK), probe + global settings, scenarios T1-T9, units table + import, per-user access rights, receipts/settlement, payments section (stored in invoice extra_json), prod-readiness panel (`src/lib/invoice/readiness.ts`), Docker + MSSQL, automatic update/rollback scripts (`deploy/`), restore drill, VPS firewall script.

## User guide (2026-11-19)
Illustrated Persian guide: `public/guide/index.html` (+ `img/*.webp`), served at `/guide/index.html` (public, fictional demo data). In-app link "راهنمای این صفحه" in the header (`src/lib/guide-map.ts`: pathname -> section anchor; test `tests/guide-map.test.ts`). Standalone single-file copy (images embedded) is delivered separately as `crm-user-guide.html`. Sources of the guide (screenshot pipeline) live outside the repo; if a page UI changes, the screenshots must be retaken.

## Waiting on the owner (no code needed)
1. Official Moodian unit list -> paste into /admin/tax/units (import box).
2. Moodian PROD key registration; keep env = sandbox until the readiness panel shows all required items.
3. VPS firewall (`deploy/firewall-on.ps1`, run at night with the safety-net task); then optional `-RdpFrom`, `-DisableSa`.
4. Payment method code (`pmt`) and field lengths of the payments section must be confirmed against the official Karpoushe guide before real use.
5. The internal-audit checklist file in `reference/` is now distinct from the Social Security one (the old open point is closed).

## Project review report (2026-11-19)
Word report per project (all dossier types): `GET /api/projects/:id/report?type=client|internal` (`src/lib/dal/project-report.ts` data, `src/lib/report/docx.ts` builder, `src/lib/report/conclusion.ts` factual draft of the conclusion — never gives a professional opinion). New tables `project_meetings`, `project_reports` (migrations in `drizzle/{sqlite,mssql}/*_project_report`; the mssql one must be generated with `DB_DIALECT=mssql`). New actions `report.project` (manager, supervisor) and `meeting.write`, delegable per user. UI: card `#report` at the bottom of the project page. Client version never contains reviewer notes, assignees, approval state, meetings, risks or remark texts (tests/project-report.test.ts). Font in Word: Tahoma.
Possible next: include the register/worksheet tables (risks/findings/actions) in the report; letterhead from a firm-supplied .docx template.

## Seven new features (2026-11-21) — rebuilt after sandbox loss, all tests pass
1. Time tracking: `src/lib/dal/time.ts`, pages `/time`, `/time/profitability`, project card `#time`; user fields mobile / hourly rate (manager only) / weekly hours.
2. Roll-forward + comparison with previous year: `src/lib/dal/rollforward.ts`, project cards `#compare`, `#rollforward`.
3. Reminders (in-app + email, SMS when provider key set): `src/lib/dal/reminders.ts`, `/admin/reminders`, hourly timer in `src/instrumentation-node.ts` (off with `REMINDERS_AUTORUN=0`), 08:00–20:00 Tehran, dedupe by `reminder_log`.
4. E-signature by one-time code (email/SMS), sha256 of stored file, IP + time: `src/lib/dal/signature.ts`, public `/sign/[token]`.
5. Rule-based assistant (no AI): `src/lib/assistant.ts`, `src/lib/dal/assistant.ts`, statement checks card.
6. 2FA (TOTP) login: `src/lib/totp.ts`, `src/lib/dal/twofa.ts`, `/account`; manager can reset.
7. Independence declarations + firm QC checklist: `src/lib/dal/quality.ts`, `/quality`. QC list is a generic sample, to be aligned with the official standard.
Migration `time_quality_sign` (both dialects). New npm deps: `docx`, `qrcode`. New env: `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER`, `APP_BASE_URL`, `REMINDERS_AUTORUN`.
Deferred: direct import from accounting software (needs owner's real sample exports); report restructuring (needs owner's real Word reports per dossier type).
Guide: 7 new sections ("زمان، امضا و کیفیت") with 17 screenshots (`img/g-*.webp`).

## Menu regrouping + onboarding (2026-11-21)
Nav regrouped in workflow order (`src/components/ui.tsx`): dashboard, inbox, base data, work, finance, control & reports, settings, notifications; single-item groups collapse to a link.
Onboarding: `src/lib/dal/onboarding.ts` (steps auto-detected from tenant data, manager only), page `/start`, dashboard card "راه‌اندازی موسسه". Promo assets (video + 6 Instagram posts) were produced outside the repo.

## Moodian reconciliation + VAT checklist (2026-11-22)
- Rule-based (no AI) reconciliation of Moodian reports vs accounting-software sales/purchase exports: `src/lib/recon/*` (parse, engine, export), DAL `src/lib/dal/recon.ts`, pages `/projects/:id/reconcile[/:rid]`, xlsx export + standard template routes. Tables `recon_runs`, `recon_rows` (migration `recon`, sqlite + mssql). Uses existing perms `fs.view/fs.upload/fs.manage`.
- Ready checklist "اظهارنامه‌ی ارزش افزوده‌ی فصلی" (8 sections, category «حسابداری»): generator `src/lib/vat-checklist.ts`, one-click install on `/templates/import`, download `/api/vat-checklist`.
- Tests: recon.test (10), recon-dal.test, vat-checklist.test. Guide section `reconcile` added.
- Waiting: real Moodian / accounting export samples to tune header detection; mssql path of the new pages not yet verified on real SQL Server.
- (2026-11-23) Second ready checklist: annual corporate income-tax return («اظهارنامه‌ی مالیات عملکرد شرکت‌ها», 7 sections) — `src/lib/tax-checklist.ts` (shared `buildChecklistWorkbook` in `vat-checklist.ts`), install button on `/templates/import`, download `/api/tax-checklist`, test `tests/tax-checklist.test.ts`.
- (2026-11-23) Tax balance from trial balance (rule-based, no AI): `src/lib/tax/engine.ts` (account classification by name, rule-based adjustments, loss/tax/payable), `src/lib/tax/export.ts` (xlsx with live formulas + manual template), DAL `src/lib/dal/tax-balance.ts`, pages `/projects/:id/tax-balance[/:rid]`, routes `/api/projects/:id/tax-balance/:rid/export` and `/api/tax-template`. Table `tax_balances` (migration `taxbalance`; statement_id has no FK on purpose — SQL Server multiple cascade paths; `deleteStatement` removes dependents). Perms: fs.view / fs.manage. Default rate 25% is only a starting value. Tests: tests/tax-balance.test.ts.
