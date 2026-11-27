import { toFaDigits } from './text';
import type { ReportColumn } from './dal/reports';

/** Display text of a report cell (Persian digits, percentages, thousands separators for amounts). */
export function cellText(col: ReportColumn, v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  if (col.kind === 'pct') return typeof v === 'number' ? toFaDigits(String(Math.round(v * 1000) / 10)) + '٪' : String(v);
  if (col.kind === 'num') return typeof v === 'number' ? toFaDigits(v.toLocaleString('en-US')) : toFaDigits(String(v));
  return toFaDigits(String(v));
}
