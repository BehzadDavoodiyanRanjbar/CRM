import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import { buildTaxChecklistWorkbook, TAX_CHECKLIST_CATEGORY, TAX_CHECKLIST_INSTRUCTIONS, TAX_CHECKLIST_NAME, TAX_SECTIONS } from '@/lib/tax-checklist';
import { parseChecklistXlsx } from '@/lib/import/custom-xlsx';
import { importChecklistFromExcel } from '@/lib/dal/checklist-import';

vi.mock('server-only', () => ({}));
process.env.SESSION_SECRET = 'x'.repeat(48); process.env.MAIL_AUTOFLUSH = '0';
let w: World;
beforeAll(async () => { w = await makeWorld(); }, 180000);

describe('tax-return checklist', () => {
  it('parses cleanly and installs', async () => {
    const bytes = await buildTaxChecklistWorkbook();
    const p = await parseChecklistXlsx(bytes);
    expect(p.warnings).toEqual([]);
    expect(TAX_SECTIONS.every((s) => s.name.length <= 31)).toBe(true);
    expect(p.modules).toHaveLength(TAX_SECTIONS.length);
    const codes = p.modules.flatMap((m) => m.items.map((i) => i.code));
    expect(new Set(codes).size).toBe(codes.length);
    expect(p.modules.every((m) => m.items.every((i) => i.columns.length > 0))).toBe(true);
    const r = await importChecklistFromExcel(w.a.manager, { name: TAX_CHECKLIST_NAME, category: TAX_CHECKLIST_CATEGORY, instructions: TAX_CHECKLIST_INSTRUCTIONS, bytes });
    expect(r.items).toBe(codes.length);
  });
});
