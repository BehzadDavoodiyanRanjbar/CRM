import { z } from 'zod';
import { APPROVAL_VALUES, DOCS_VALUES, INPUT_STATUSES, MISMATCH_VALUES } from '../rules/constants';
import { normalizeJalali, parseJalali } from '../jalali';
import { toEnDigits } from '../text';

export const PRIORITIES = ['فوری', 'بالا', 'متوسط', 'پایین'] as const;

const jalaliOrNull = z
  .union([z.string(), z.null()])
  .transform((v, ctx) => {
    if (v === null || v.trim() === '') return null;
    const n = normalizeJalali(v);
    if (!n) { ctx.addIssue({ code: 'custom', message: 'تاریخ شمسی نامعتبر است (نمونه: 1403/02/05)' }); return z.NEVER; }
    return n;
  });

const textOrNull = (max: number) => z.union([z.string(), z.null()]).transform((v) => (v === null || v.trim() === '' ? null : v.trim())).pipe(z.string().max(max).nullable());
const score = z.union([z.number().int().min(1).max(5), z.null()]);

/** What a supervisor may change on a checklist item (planning side). */
export const planningPatch = z.object({
  title: z.string().trim().min(1, 'عنوان لازم است').max(1000),
  subtitle: textOrNull(2000),
  role: textOrNull(200),
  priority: z.union([z.enum(PRIORITIES), z.null()]),
  weightGroup: textOrNull(200),
  controlLevel: z.number().int().min(1).max(3),
  legalRef: textOrNull(2000),
  plannedDay: z.union([z.number().int().min(1).max(3660), z.null()]),
  plannedDateOverride: jalaliOrNull,
  riskP: score, riskI: score, riskL: score,
  riskMethod: z.union([z.enum(['SS125', 'TAX100']), z.null()]),
}).partial().strict();
export type PlanningPatch = z.infer<typeof planningPatch>;

/** What the assignee may change (execution side). */
export const executionPatch = z.object({
  status: z.enum(INPUT_STATUSES),
  progress: z.number().int().min(0).max(100),
  doneDate: jalaliOrNull,
  docs: z.union([z.enum(DOCS_VALUES), z.null()]),
  amountRial: z.union([z.number().finite().min(0), z.null()]),
  mismatch: z.enum(MISMATCH_VALUES),
  correctiveAction: textOrNull(4000),
  notes: textOrNull(4000),
  /** workpaper inputs: column key → text (checked against the item's own column definitions) */
  wp: z.record(z.string().max(60), z.string().max(2000)),
  /** register rows (validated against the item's own `_reg` definition) */
  reg: z.array(z.record(z.string().max(60), z.string().max(2000))).max(200),
}).partial().strict();
export type ExecutionPatch = z.infer<typeof executionPatch>;

export const approvalValue = z.enum(APPROVAL_VALUES);

/** Parse an amount typed by a user (Persian digits, thousands separators). */
export function parseAmount(input: string): number | null {
  const s = toEnDigits(input).replace(/[,،٬\s]/g, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export { parseJalali };
