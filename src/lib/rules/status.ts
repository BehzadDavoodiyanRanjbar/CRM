import { addDaysJalali, compareJalali, diffDaysJalali } from '../jalali';
import type { Approval, Docs, FinalStatus, InputStatus, Mismatch, QcResult } from './constants';

export interface StatusInput {
  status: InputStatus | null | undefined; // input status; empty → no status
  mismatch: Mismatch;
  docs: Docs | null | undefined;
  plannedDate: string | null; // resolved Jalali planned date (see plannedDateFor)
}

/**
 * Planned date (file 1: `start + H − 1`, day 1 = the start date itself).
 * An explicit per-item override wins.
 */
export function plannedDateFor(
  item: { plannedDay: number | null | undefined; plannedDateOverride?: string | null },
  projectStart: string | null | undefined,
): string | null {
  if (item.plannedDateOverride) return item.plannedDateOverride;
  if (item.plannedDay == null || !projectStart) return null;
  return addDaysJalali(projectStart, item.plannedDay - 1);
}

/**
 * Automatic final status — exact precedence of file 1 column X:
 * 1 empty → none · 2 out of contract · 3 critical (mismatch MAJOR) · 4 needs docs (docs INCOMPLETE)
 * 5 done · 6 overdue (planned date strictly before today) · 7 the input status.
 */
export function computeFinalStatus(i: StatusInput, today: string): FinalStatus | null {
  if (!i.status) return null;
  if (i.status === 'OUT_OF_CONTRACT') return 'OUT_OF_CONTRACT';
  if (i.mismatch === 'MAJOR') return 'CRITICAL';
  if (i.docs === 'INCOMPLETE') return 'NEEDS_DOCS';
  if (i.status === 'DONE') return 'DONE';
  if (i.plannedDate && compareJalali(i.plannedDate, today) < 0) return 'OVERDUE';
  return i.status;
}

/** Days late (file 1 column Z): only when planned date < today and the item is neither done nor out of contract. */
export function lateDays(i: Pick<StatusInput, 'status' | 'plannedDate'>, today: string): number | null {
  if (!i.status || i.status === 'DONE' || i.status === 'OUT_OF_CONTRACT' || !i.plannedDate) return null;
  const d = diffDaysJalali(i.plannedDate, today);
  return d > 0 ? d : null;
}

/**
 * Three-level quality control (file 1 column Y). Uses the INPUT status, not the final one.
 * level ≥ 2 needs supervisor approval; level ≥ 3 additionally needs manager approval (supervisor is checked first).
 */
export function computeQc(
  i: { status: InputStatus | null | undefined; controlLevel: number; supervisorApproval: Approval; managerApproval: Approval },
): QcResult {
  if (i.status !== 'DONE') return null;
  if (i.controlLevel >= 2 && i.supervisorApproval !== 'APPROVED') return 'WAITING_SUPERVISOR';
  if (i.controlLevel >= 3 && i.managerApproval !== 'APPROVED') return 'WAITING_MANAGER';
  return 'APPROVED';
}
