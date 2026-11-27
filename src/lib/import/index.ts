import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseAccounting } from './accounting';
import { parseAudit, setSignature } from './audit';
import type { ParsedSet } from './types';
import { normalizeFa } from '../text';
import { openWorkbook } from './xlsx-utils';

export * from './types';
export { setSignature } from './audit';

export type SetKey = ParsedSet['key'];

const norm = (s: string) => normalizeFa(s).replace(/‌/g, '').replace(/أ/g, 'ا');

/** Map a reference file name to the template set it feeds. */
export function setKeyForFile(fileName: string): SetKey | null {
  const n = norm(fileName);
  if (!/\.(xlsx|xlsm)$/i.test(n) || n.startsWith('~$')) return null;
  if (n.includes('داخلی')) return 'INTERNAL_AUDIT';
  if (n.includes('عملیاتی')) return 'OPERATIONAL_AUDIT';
  if (n.includes('تامین') || n.includes('اجتماعی')) return 'SOCIAL_SECURITY';
  if (n.includes('مالیاتی')) return 'TAX_AUDIT';
  if (n.includes('حسابداری') && !n.includes('حسابرسی')) return 'ACCOUNTING';
  return null;
}

const META: Record<Exclude<SetKey, 'ACCOUNTING'>, { name: string; suggestedFor: ParsedSet['suggestedFor'] }> = {
  TAX_AUDIT: { name: 'حسابرسی مالیاتی', suggestedFor: 'TAX' },
  SOCIAL_SECURITY: { name: 'حسابرسی تأمین اجتماعی (بیمه)', suggestedFor: 'INSURANCE' },
  INTERNAL_AUDIT: { name: 'حسابرسی داخلی', suggestedFor: 'AUDIT' },
  OPERATIONAL_AUDIT: { name: 'حسابرسی عملیاتی', suggestedFor: 'AUDIT' },
};

export function emptyInternalAudit(warning?: string): ParsedSet {
  return { key: 'INTERNAL_AUDIT', ...META.INTERNAL_AUDIT, params: {}, sourceFile: null, modules: [], warnings: warning ? [warning] : [] };
}

/** When the file name says nothing, the sheet codes do: OP-001… = operational audit, WP-001… = internal audit. */
async function sniffKey(path: string): Promise<SetKey | null> {
  try {
    const wb = await openWorkbook(path);
    const names = wb.worksheets.map((w) => w.name);
    if (names.some((n) => /^OP-\d+/.test(n))) return 'OPERATIONAL_AUDIT';
    if (names.some((n) => /^WP-\d+/.test(n))) return 'INTERNAL_AUDIT';
  } catch { /* unreadable → unrecognised */ }
  return null;
}

/** Reference file per set: by file name, falling back to the workbook's sheet codes. */
export async function resolveFiles(dir: string): Promise<{ byKey: Map<SetKey, string>; unknown: string[] }> {
  const byKey = new Map<SetKey, string>(); const unknown: string[] = [];
  const files = readdirSync(dir).filter((f) => /\.(xlsx|xlsm)$/i.test(f) && !f.startsWith('~$')).sort();
  for (const f of files) {
    const k = setKeyForFile(f) ?? (await sniffKey(join(dir, f)));
    if (!k) { unknown.push(f); continue; }
    // prefer .xlsx over .xlsm when both exist for the same key
    if (!byKey.has(k) || /\.xlsx$/i.test(f)) byKey.set(k, join(dir, f));
  }
  return { byKey, unknown };
}

/**
 * Parse every reference file in a folder. The result ALWAYS contains four sets.
 * INTERNAL_AUDIT stays EMPTY when its file is missing or is a duplicate of the تأمین اجتماعی file.
 */
export async function parseReferenceDir(dir: string): Promise<ParsedSet[]> {
  const { byKey } = await resolveFiles(dir);

  const out: ParsedSet[] = [];
  const operational = byKey.has('OPERATIONAL_AUDIT')
    ? await parseAudit(byKey.get('OPERATIONAL_AUDIT')!, 'OPERATIONAL_AUDIT', META.OPERATIONAL_AUDIT.name, META.OPERATIONAL_AUDIT.suggestedFor) : null;
  if (byKey.has('ACCOUNTING')) out.push(await parseAccounting(byKey.get('ACCOUNTING')!));
  if (byKey.has('TAX_AUDIT')) out.push(await parseAudit(byKey.get('TAX_AUDIT')!, 'TAX_AUDIT', META.TAX_AUDIT.name, META.TAX_AUDIT.suggestedFor));
  let ss: ParsedSet | undefined;
  if (byKey.has('SOCIAL_SECURITY')) {
    ss = await parseAudit(byKey.get('SOCIAL_SECURITY')!, 'SOCIAL_SECURITY', META.SOCIAL_SECURITY.name, META.SOCIAL_SECURITY.suggestedFor);
    out.push(ss);
  }
  if (byKey.has('INTERNAL_AUDIT')) {
    const ia = await parseAudit(byKey.get('INTERNAL_AUDIT')!, 'INTERNAL_AUDIT', META.INTERNAL_AUDIT.name, META.INTERNAL_AUDIT.suggestedFor);
    if (ss && ia.modules.length && setSignature(ia) === setSignature(ss)) {
      out.push(emptyInternalAudit(
        `فایل «${ia.sourceFile}» نسخه‌ی تکراری فایل تأمین اجتماعی است؛ به‌عنوان حسابرسی داخلی وارد نشد و مجموعه‌ی «حسابرسی داخلی» خالی ماند.`));
    } else if (ia.modules.length === 0) {
      out.push(emptyInternalAudit(`در فایل «${ia.sourceFile}» کاربرگی شناسایی نشد؛ مجموعه‌ی «حسابرسی داخلی» خالی ماند.`));
    } else out.push(ia);
  } else {
    out.push(emptyInternalAudit('فایل حسابرسی داخلی در پوشه‌ی reference پیدا نشد؛ مجموعه‌ی «حسابرسی داخلی» خالی ساخته شد.'));
  }
  if (operational) out.push(operational);
  return out;
}

/** Spreadsheets in the folder that could not be assigned to any set (so the user is told instead of being ignored silently). */
export async function unrecognizedFiles(dir: string): Promise<string[]> {
  return (await resolveFiles(dir)).unknown;
}
