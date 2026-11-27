import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeWorld, type World } from './helpers/world';
import { buildVatChecklistWorkbook, VAT_CHECKLIST_CATEGORY, VAT_CHECKLIST_INSTRUCTIONS, VAT_CHECKLIST_NAME, VAT_SECTIONS } from '@/lib/vat-checklist';
import { parseChecklistXlsx } from '@/lib/import/custom-xlsx';
import { importChecklistFromExcel } from '@/lib/dal/checklist-import';

vi.mock('server-only', () => ({}));
process.env.SESSION_SECRET = 'x'.repeat(48); process.env.MAIL_AUTOFLUSH = '0';
let w: World;
beforeAll(async () => { w = await makeWorld(); }, 180000);

describe('VAT checklist', () => {
  it('parses without warnings and installs in category', async () => {
    const bytes = await buildVatChecklistWorkbook();
    const p = await parseChecklistXlsx(bytes);
    expect(p.warnings).toEqual([]);
    expect(VAT_SECTIONS.every((s) => s.name.length <= 31)).toBe(true);
    expect(p.modules).toHaveLength(VAT_SECTIONS.length);
    const codes = p.modules.flatMap((m) => m.items.map((i) => i.code));
    expect(new Set(codes).size).toBe(codes.length);
    expect(p.modules.every((m) => m.items.every((i) => i.columns.length > 0 && i.columns.length <= 12))).toBe(true);
    const r = await importChecklistFromExcel(w.a.manager, { name: VAT_CHECKLIST_NAME, category: VAT_CHECKLIST_CATEGORY, instructions: VAT_CHECKLIST_INSTRUCTIONS, bytes });
    expect(r.modules).toBe(VAT_SECTIONS.length);
    expect(r.items).toBe(codes.length);
  });
});
