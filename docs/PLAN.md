# PLAN — Persian multi-tenant CRM for accounting/audit firms

Owner is not a programmer. Port 3003 only. Everything below was verified by reading the reference files (openpyxl) on 2026-10-21.

## 0. Environment / stack decisions
- Node v22.22.0, npm 10.9.4, Python 3.13 + openpyxl 3.1.5 (used ONLY for independent verification scripts in `tools/`, never at runtime).
- npm registry reachable. Pinned lines (stability over newest): Next.js 15.5.x (App Router), React 19, Prisma 6.19.x (classic SQLite engine; Prisma 7/8 need driver adapters, unnecessary risk), TypeScript 5.9.x (7.x is a native-port major, not used), Tailwind 4, Zod, Vitest, bcryptjs, exceljs 4.4, jalaali-js, vazirmatn (self-hosted font via npm).
- Schema stays PostgreSQL-compatible: string "enums" (validated by Zod), JSON stored as `String` (serialized), no SQLite-only features.

## 1. Reference files (names were mangled on upload; restored by content)
| File | Sheets | Verdict |
|---|---|---|
| چک_لیست_حسابداری.xlsx | 28 | OK. Main sheet «چک‌لیست جامع» A1:AC251 |
| چک_لیست_حسابرسی_تامین_اجتماعی.xlsx | 52 | OK |
| چک_لیست_حسابرسی_داخلی.xlsm | 53 | WRONG (confirmed): 28,403 cells compared with file 2 → 0 differences; only extra sheet «چاپ کل پرونده» + VBA. Never import as internal audit; never run macro. |
| چک_لیست_حسابرسی_مالیاتی.xlsx | 45 | OK |
| crm-_flowchart.png | — | Customer → dossiers (حسابداری، حسابرسی، بیمه، مالیاتی، سایر) → yearly projects (1401–1403) → team (الف/ب/ج) → supervisor distributes checklists/tasks to staff |

## 2. File 1 (accounting) facts
- Items: rows 5–171 = **167 items** (rows 172–251 blank spare rows, ignored). 35 distinct حوزه (→ modules), 4 مرحله, 6 roles (مدیر پروژه 16, سرپرست حسابداری 39, کارشناس حسابداری 56, کارشناس مالیاتی 19, کارشناس بیمه و حقوق 24, کارشناس سامانه‌ها 13), priorities فوری 56 / بالا 83 / متوسط 28, planned day 1–30, control level 1:24 / 2:60 / 3:83, 7 weight groups.
- Lists: status input {☐ انجام نشده, 🔵 در حال انجام, ☑ انجام شد, 🟡 نیازمند پیگیری, 🔴 دارای مغایرت, ⚫ خارج از قرارداد}; auto statuses {🚨 بحرانی, 📎 نیازمند مدرک, ⏰ عقب‌افتاده}; docs {کامل, ناقص}; mismatch {ندارد, دارد - جزئی, دارد - مهم}; approval {☑ تأیید, ☐ در انتظار}.
### Auto-status (col X, exact precedence, reimplemented in TS)
1. input status empty → no status
2. input = خارج از قرارداد → خارج از قرارداد
3. mismatch = «دارد - مهم» → بحرانی
4. docs = «ناقص» → نیازمند مدرک
5. input = انجام شد → انجام شد
6. planned day set AND plannedDate < today (strictly; boundary: planned date == today is NOT overdue) → عقب‌افتاده
7. otherwise → the input status
- Planned date (file semantics) = projectStart + (plannedDay − 1) (day 1 = start date itself). NOTE: prompt says "start + planned day"; the file formula is `start + H − 1`, we follow the file. Overridable per item.
- Late days (col Z) = today − plannedDate when today > plannedDate and status not done / not out-of-contract; else empty.
### QC (col Y), uses INPUT status
- input ≠ انجام شد → empty
- level ≥ 2 and supervisor ≠ تأیید → «در انتظار سرپرست»
- level ≥ 3 and manager ≠ تأیید → «در انتظار مدیر»
- else «تأییدشده»   (level 1 needs no approvals)
### Progress
- total = items with a status AND final status ≠ خارج از قرارداد; done = final status = انجام شد.
- Physical = done / total. Group progress = done_g / total_g (the sheet's real formula; the help text's wording "average of درصد پیشرفت" differs — formula wins).
- Weighted = Σ(w_g × group_progress_g) / Σ w_g over ALL 7 configured groups (groups with 0 items contribute 0 but keep their weight, = file behaviour). Default weights: حسابداری .25, مالیات .20, سامانه‌ها .15, بیمه و حقوق .15, کنترل و مغایرت‌گیری .10, صورت‌های مالی .10, گزارش مدیریت و تحویل .05 (editable, must sum 1).
- DECISION (non-blocking, flagged to owner): the sheet note says items without level-2/3 approval are "not complete", but the Dashboard formulas count only final status. We follow the formulas for "پیشرفت" and ADD a second metric «پیشرفت تأییدشده» (done AND QC=تأییدشده).
- Audit-set items have no file-1 weight group: weightGroup is free text on each item; weighted progress only counts groups that have a configured weight; if none, weighted = physical.
### Out of scope (backlog, list of data-entry registers in file 1)
Dashboard (replaced by our dashboards), اطلاعات شرکت, برنامه ۳۰ روزه, سامانه مودیان, معاملات فصلی, تأمین اجتماعی, حقوق و دستمزد, مالیات حقوق, ارزش افزوده, مالیات عملکرد, بانک, مشتریان, تأمین‌کنندگان, خرید, فروش, تقویم شمسی (replaced by Jalali library), انبار, دارایی ثابت, تسهیلات, کنترل اسناد, مغایرت‌ها, صورت‌های مالی, گزارش مدیریتی, اقدامات اصلاحی, مستندات و تحویل.

## 3. Files 2 & 4 (audit libraries) facts and the item rule
Module sheets have: header block (code, purpose, sources, procedure, legal basis, risk, cross-refs) then one or more tables. Table = header row whose col A = «ردیف»; it continues while col A is an integer (or the word «نمونه»). Sample row = col A is exactly «نمونه» (gray italic) → EXCLUDED.
**Item rule (R):** non-sample table row whose column B holds a non-empty constant (not a formula). Pre-numbered empty rows (808 in file 2, 453 in file 4) are blank data-entry rows, NOT items (counted as `blank` in the report). Verified independently with `tools/count_items.py`.
- File 2 (تأمین اجتماعی/بیمه): 47 module sheets (INS-001…044, REG-001, DOC-001, FIN-060) → **331 items**, 22 sample rows excluded. 23 of 47 modules are pure registers with 0 items; for those the importer creates ONE derived module-level item (kind=`module`, title from module title, description from «روش رسیدگی», legal basis from header) so a supervisor can still pick and assign them. Reported separately: 331 row items + 23 derived.
- File 4 (مالیاتی): 43 module sheets (TAX-/RISK-/REV-/EXP-/BANK-/SYS-/VAT-/PAY-/WHT-/CON-/SOC-/INV-/FA-/DEF-/LAW-/PARAMS-), multiple tables per sheet (banner row fill 2F5597 + header). **665 items**, 0 samples inside sheets (the only sample is in «راهنما», ignored). 2 modules have 0 pre-filled rows (TAX-032 مغایرت‌ها register, TAX-041 findings register: only pre-numbered F-001…F-050 ids, no descriptions) → derived module-level items.
- Section kind (our metadata, not legal content), by banner text: `question` (پرسش…), `form`, `register`/`reference` (summary, scales, params, law register). Reference sections default to unselected in the picker.
- Per-module extra columns are stored as JSON with a column schema (`columns: [{key,label}]`), values in `extra` JSON.
- Legal text imported EXACTLY; never invented. UI shows «مراجع قانونی باید با آخرین مقررات تطبیق داده شود».
### Risk scoring rules (from the cells)
- File 2 (INS-003): score = P × I × L, each 1–5 (max 125). Bands from Params C42:C44 = **≤12 کم, ≤36 متوسط, ≤75 بالا, >75 بحرانی**; the file labels these "internal methodology, not a legal rule, changeable" → stored as editable per-set parameters.
- File 4 (RISK-003/033): score = ROUND(P×I×L/125×100); bands **0–20 کم, 21–50 متوسط, 51–75 بالا, 76–100 بحرانی**; four-level equivalents پایین / متوسط / بالا / بسیار بالا; actions per RISK-033 (پایش / رسیدگی نمونه‌ای / رسیدگی ۱۰۰٪ و بررسی مدیر / ارجاع فوری به مدیر/وکیل مالیاتی). No .5 rounding ties exist (n×4/5).
- Item statuses in file 4 «راهنما»: شروع نشده، در حال بررسی، نیازمند مدرک، دارای مغایرت، تکمیل شده، تأیید حسابرس، نیازمند بررسی مدیر — stored as imported default; the execution engine uses ONE status model (file 1) for all checklists.
## 4. File 3 handling
Importer maps files by name keyword: «داخلی» → set «حسابرسی داخلی». If its content signature equals the تأمین اجتماعی set → skip with Persian warning (set stays EMPTY). Supports .xlsx and .xlsm (macros ignored, never executed). Dropping the correct file into `reference/` and re-running `npm run import:templates` needs no code change.

## 5. Data model (all tenant tables carry tenantId)
Tenant(firm), User(role: PLATFORM_ADMIN|FIRM_MANAGER|SUPERVISOR|STAFF; tenantId nullable only for platform admin), Team, TeamMember(many-to-many, isSupervisor flag), Customer(+Contact, +Note), Dossier(type: ACCOUNTING|AUDIT|INSURANCE|TAX|OTHER), Project(dossierId, jalaliYear, startDate, teamId), TemplateSet/Module/Item (global library tenantId=null; firm templates carry tenantId, version, visibility FIRM|PRIVATE), Checklist(projectId, status DRAFT|PUBLISHED), ChecklistSection, ChecklistItem(snapshot copy; assigneeId; plannedDay; plannedDateOverride; status; progress; docs; mismatch; amount; corrective action; weightGroup; controlLevel; role; priority; outOfContract; published; approvals), Evidence(file per tenant), AuditLog (minimal).
Data-access layer `src/lib/dal.ts`: every function takes a session-derived `ctx` and injects tenantId; no raw prisma in route handlers.
Permissions matrix enforced in `src/lib/permissions.ts` + DAL.

## 6. Phases
0 Inspect ✔ · 1 Foundation · 2 Template library + importer · 3 Checklist Builder · 4 Execution/control → STOP, wait «ادامه» · 5 Hardening/handoff.

## 7. Open points for owner (non-blocking)
1. Correct internal-audit file still needed (put in `reference/`, run `npm run import:templates`).
2. Progress: formula-based (as in the sheet) + extra «تأییدشده» metric (see §2).
3. 25 register-type modules (23 تأمین اجتماعی + 2 مالیاتی) get one derived module-level item (see §3).
4. Planned date uses start + (day − 1) as in the sheet.
