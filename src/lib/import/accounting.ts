import { constValue, findSheet, openWorkbook, str } from './xlsx-utils';
import type { ParsedItem, ParsedModule, ParsedSet } from './types';
import { DEFAULT_WEIGHTS } from '../rules/constants';

/**
 * File 1 («چک‌لیست جامع»): header row 4, items from row 5 while column A (کد فعالیت) is filled.
 * Module = حوزه (code = prefix of the activity code, e.g. A01). Spare blank rows are ignored.
 * Columns: A code, B حوزه, C مرحله, D شرح, E زیر فعالیت, F مسئول, G اولویت, H روز برنامه,
 * Q گروه وزنی, R سطح کنترل, W مرجع قانونی.
 */
export async function parseAccounting(path: string): Promise<ParsedSet> {
  const wb = await openWorkbook(path);
  const ws = findSheet(wb, 'چک‌لیست جامع');
  if (!ws) throw new Error('Sheet «چک‌لیست جامع» not found');
  const warnings: string[] = [];
  const modules = new Map<string, ParsedModule>();

  for (let r = 5; r <= ws.rowCount; r++) {
    const code = str(constValue(ws.getCell(r, 1)));
    if (!code) continue; // spare blank row
    const area = str(constValue(ws.getCell(r, 2)));
    const title = str(constValue(ws.getCell(r, 4)));
    if (!area || !title) { warnings.push(`Row ${r}: code ${code} has no حوزه or شرح — skipped`); continue; }
    const prefix = code.split('-')[0];
    let mod = modules.get(prefix);
    if (!mod) {
      mod = {
        code: prefix, title: area, purpose: null, sources: null, procedure: null, legalBasis: null, riskNote: null, crossRefs: null,
        columns: [], items: [], sortOrder: modules.size,
        stats: { tables: 1, samples: 0, blank: 0, rowItems: 0, derivedItems: 0 },
      };
      modules.set(prefix, mod);
    } else if (mod.title !== area) {
      warnings.push(`Row ${r}: code prefix ${prefix} maps to two حوزه names («${mod.title}» / «${area}»)`);
    }
    const day = constValue(ws.getCell(r, 8));
    const level = constValue(ws.getCell(r, 18));
    const item: ParsedItem = {
      code,
      title,
      subtitle: str(constValue(ws.getCell(r, 5))),
      role: str(constValue(ws.getCell(r, 6))),
      priority: str(constValue(ws.getCell(r, 7))),
      plannedDay: typeof day === 'number' ? day : null,
      weightGroup: str(constValue(ws.getCell(r, 17))),
      controlLevel: typeof level === 'number' ? level : 1,
      legalRef: str(constValue(ws.getCell(r, 23))),
      sectionTitle: str(constValue(ws.getCell(r, 3))),
      sectionKind: 'question',
      kind: 'row',
      extra: {},
      sortOrder: mod.items.length,
    };
    mod.items.push(item);
    mod.stats.rowItems++;
  }

  // Weights and value lists are read from the file, not hard-coded.
  const info = findSheet(wb, 'اطلاعات شرکت');
  const weights: Record<string, number> = {};
  if (info) {
    for (let r = 35; r <= 41; r++) {
      const g = str(constValue(info.getCell(r, 1))); const w = constValue(info.getCell(r, 2));
      if (g && typeof w === 'number') weights[g] = w;
    }
  }
  const fileWeights = Object.keys(weights).length ? weights : DEFAULT_WEIGHTS;

  return {
    key: 'ACCOUNTING',
    name: 'چک‌لیست حسابداری',
    suggestedFor: 'ACCOUNTING',
    params: { weights: fileWeights, plannedDateRule: 'start + plannedDay − 1', statuses: 'file1' },
    sourceFile: path.split('/').pop() ?? null,
    modules: [...modules.values()],
    warnings,
  };
}
