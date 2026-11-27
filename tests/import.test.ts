import { describe, it, expect, beforeAll } from 'vitest';
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseReferenceDir, setKeyForFile, setSignature, type ParsedSet } from '@/lib/import';
import { parseAudit } from '@/lib/import/audit';
import expected from './fixtures/expected-counts.json';
import { SS_BANDS, TAX_BANDS, FOUR_LEVEL_LABELS, TAX_RISK_ACTIONS } from '@/lib/rules/risk';

let sets: ParsedSet[];
const get = (k: string) => sets.find((s) => s.key === k)!;
const sum = (s: ParsedSet, f: (m: ParsedSet['modules'][number]) => number) => s.modules.reduce((a, m) => a + f(m), 0);

beforeAll(async () => { sets = await parseReferenceDir('reference'); });

describe('importer vs independent Python counts (tests/fixtures/expected-counts.json)', () => {
  it('always yields four sets', async () => {
    expect(sets.map((s) => s.key).sort()).toEqual(['ACCOUNTING', 'INTERNAL_AUDIT', 'OPERATIONAL_AUDIT', 'SOCIAL_SECURITY', 'TAX_AUDIT']);
  });

  it('accounting: 35 modules, 167 items, per-module counts equal', async () => {
    const s = get('ACCOUNTING'); const e = expected.ACCOUNTING;
    expect(s.modules.length).toBe(e.modules);
    expect(sum(s, (m) => m.items.length)).toBe(e.items);
    for (const m of s.modules) expect(m.items.length, `module ${m.code}`).toBe((e.perModule as Record<string, number>)[m.code]);
  });

  it('accounting: field distributions equal the Excel file', async () => {
    const s = get('ACCOUNTING'); const e = expected.ACCOUNTING;
    const all = s.modules.flatMap((m) => m.items);
    const tally = (f: (i: (typeof all)[number]) => string | number | null) => {
      const t: Record<string, number> = {}; for (const i of all) { const k = String(f(i)); t[k] = (t[k] ?? 0) + 1; } return t;
    };
    expect(tally((i) => i.controlLevel)).toEqual(e.controlLevels);
    expect(tally((i) => i.role)).toEqual(e.roles);
    expect(tally((i) => i.priority)).toEqual(e.priorities);
    expect(tally((i) => i.weightGroup)).toEqual(e.weightGroups);
    const first = all[0];
    expect([first.code, first.title, first.role, first.priority, first.plannedDay, first.controlLevel])
      .toEqual([e.first.code, e.first.title, e.first.role, e.first.priority, e.first.day, e.first.level]);
    expect(all.every((i) => i.plannedDay !== null && i.plannedDay >= 1 && i.plannedDay <= 30)).toBe(true);
  });

  it('accounting: weights are read from the file and sum to 1', async () => {
    const w = get('ACCOUNTING').params.weights as Record<string, number>;
    expect(Object.keys(w).length).toBe(7);
    expect(Math.round(Object.values(w).reduce((a, b) => a + b, 0) * 1e4) / 1e4).toBe(1);
    expect(w['حسابداری']).toBe(0.25);
  });

  for (const key of ['SOCIAL_SECURITY', 'TAX_AUDIT'] as const) {
    it(`${key}: module count, row items, excluded samples, blank rows and derived items match`, async () => {
      const s = get(key); const e = expected[key];
      expect(s.modules.length).toBe(e.modules);
      expect(sum(s, (m) => m.stats.rowItems)).toBe(e.rowItems);
      expect(sum(s, (m) => m.stats.samples)).toBe(e.samples);
      expect(sum(s, (m) => m.stats.blank)).toBe(e.blank);
      expect(sum(s, (m) => m.stats.derivedItems)).toBe(e.derived);
      for (const m of s.modules) expect(m.stats.rowItems, `module ${m.code}`).toBe((e.perModule as Record<string, number>)[m.code]);
    });
  }

  it('sample rows never become items', async () => {
    const all = get('SOCIAL_SECURITY').modules.flatMap((m) => m.items);
    expect(all.some((i) => /\(نمونه\)/.test(i.title))).toBe(false);
    expect(all.some((i) => i.title === 'نمونه')).toBe(false);
  });

  it('every module has at least one item and every item has a non-empty title', async () => {
    for (const k of ['ACCOUNTING', 'SOCIAL_SECURITY', 'TAX_AUDIT']) for (const m of get(k).modules) {
      expect(m.items.length, `${k} ${m.code}`).toBeGreaterThan(0);
      for (const i of m.items) expect(i.title.trim().length).toBeGreaterThan(0);
    }
  });

  it('spot checks against the workbook cells', async () => {
    const ins003 = get('SOCIAL_SECURITY').modules.find((m) => m.code === 'INS-003')!;
    expect(ins003.items.filter((i) => i.kind === 'row').slice(0, 20).map((i) => i.title)).toEqual(expected.SOCIAL_SECURITY.ins003Titles);
    const tax001 = get('TAX_AUDIT').modules.find((m) => m.code === 'TAX-001')!;
    expect(tax001.items.slice(0, 3).map((i) => i.title)).toEqual(expected.TAX_AUDIT.tax001FirstTitles);
    expect(tax001.stats.tables).toBe(2); // form table + control questions
    expect(tax001.items.some((i) => i.sectionKind === 'question')).toBe(true);
  });

  it('legal references are imported exactly as written (a TAX question row)', async () => {
    const tax001 = get('TAX_AUDIT').modules.find((m) => m.code === 'TAX-001')!;
    const q = tax001.items.find((i) => i.sectionKind === 'question')!;
    expect(q.legalRef).toBe('قانون تجارت');
  });

  it('importing twice yields the same content (idempotent input)', async () => {
    const again = await parseReferenceDir('reference');
    for (const s of sets) expect(setSignature(again.find((x) => x.key === s.key)!)).toBe(setSignature(s));
  });
});

describe('risk parameters are read from the files and equal the code constants', () => {
  it('file 2 bands (Params C42:C44)', async () => {
    const p = get('SOCIAL_SECURITY').params;
    expect(p.riskMethod).toBe('SS125'); expect(p.bands).toEqual(SS_BANDS);
  });
  it('file 4 bands, four-level names and actions (RISK-033)', async () => {
    const p = get('TAX_AUDIT').params as { riskMethod: string; bands: unknown; fourLevel: Record<string, string>; actions: Record<string, string>; itemStatuses: string[] };
    expect(p.riskMethod).toBe('TAX100'); expect(p.bands).toEqual(TAX_BANDS);
    expect(p.fourLevel).toEqual({ 'کم': FOUR_LEVEL_LABELS.LOW, 'متوسط': FOUR_LEVEL_LABELS.MEDIUM, 'بالا': FOUR_LEVEL_LABELS.HIGH, 'بحرانی': FOUR_LEVEL_LABELS.CRITICAL });
    expect(p.actions['بحرانی']).toBe(TAX_RISK_ACTIONS.CRITICAL);
    expect(p.itemStatuses).toEqual(['شروع نشده', 'در حال بررسی', 'نیازمند مدرک', 'دارای مغایرت', 'تکمیل شده', 'تأیید حسابرس', 'نیازمند بررسی مدیر']);
  });
});

describe('internal audit workbook (کاربرگ)', () => {
  it('parses 27 modules: 18 checklist domains with pre-filled questions + register modules; guide/dashboard/settings are skipped', async () => {
    const ia = get('INTERNAL_AUDIT');
    expect(ia.name).toBe('حسابرسی داخلی');
    expect(ia.warnings).toEqual([]);
    expect(ia.modules.length).toBe(27);
    expect(ia.modules.some((m) => ['راهنما', 'داشبورد', 'تنظیمات'].includes(m.title))).toBe(false);
    const domains = ia.modules.filter((m) => m.items.some((i) => i.kind === 'row'));
    expect(domains.length).toBe(18);
    expect(domains.reduce((n, m) => n + m.items.length, 0)).toBe(207);
    expect(domains.every((m) => m.items[0].sectionKind === 'question')).toBe(true); // the main table; extra tables (e.g. process cycle) are forms
  });
  it('workpaper columns become per-item inputs; drop-downs are read from the Lists sheet; the sample row is excluded', async () => {
    const m = get('INTERNAL_AUDIT').modules.find((x) => x.code === 'WP-005')!;
    const defs = JSON.parse(String(m.items[0].extra._wp)) as { k: string; l: string; o?: string[] }[];
    expect(defs.map((d) => d.l)).toEqual(['پاسخ', 'مدرک', 'مأخذ (ماده/بخشنامه)', 'نمونه / حجم', 'نتیجه آزمون', 'شماره یافته مرتبط', 'توضیح']);
    expect(defs[0].o).toEqual(['بله', 'خیر', 'مربوط نیست']);
    expect(defs[4].o).toContain('دارای ایراد');
    expect(m.items.some((i) => i.title.startsWith('نمونه:'))).toBe(false);
    expect(m.items[0].legalRef).toBeNull(); // the «[نیازمند تکمیل]» marker is not a legal reference
  });
  it('the other reference files are not turned into workpapers', async () => {
    for (const k of ['TAX_AUDIT', 'SOCIAL_SECURITY', 'ACCOUNTING'] as const) {
      expect(get(k).modules.every((m) => m.items.every((i) => !('_wp' in i.extra)))).toBe(true);
    }
  });
});

describe('operational audit workbook', () => {
  it('is recognised by file name and, failing that, by its OP-xxx sheet codes; unknown files are reported', async () => {
    const { setKeyForFile, resolveFiles } = await import('@/lib/import');
    expect(setKeyForFile('چک_لیست_حسابرسی_عملیاتی.xlsx')).toBe('OPERATIONAL_AUDIT');
    const dir = mkdtempSync(join(process.cwd(), 'tests', '.tmp-'));
    copyFileSync(join('reference', 'چک_لیست_حسابرسی_عملیاتی.xlsx'), join(dir, 'ops-checklist.xlsx')); // name says nothing
    copyFileSync(join('reference', readdirSync('reference').find((f) => f.includes('مالیاتی'))!), join(dir, 'random-name.xlsx')); // not an OP/WP workbook
    const r = await resolveFiles(dir);
    expect([...r.byKey.keys()]).toEqual(['OPERATIONAL_AUDIT']);
    expect(r.unknown).toEqual(['random-name.xlsx']);
  });
  it('parses 32 modules: 16 checklist domains (3E axis kept as information, not an input) + register modules', async () => {
    const op = get('OPERATIONAL_AUDIT');
    expect(op.name).toBe('حسابرسی عملیاتی'); expect(op.warnings).toEqual([]); expect(op.modules.length).toBe(32);
    expect(op.modules.some((m) => m.title === 'تنظیمات')).toBe(false);
    const domains = op.modules.filter((m) => m.items.some((i) => i.kind === 'row'));
    expect(domains.length).toBe(16);
    expect(domains.reduce((n, m) => n + m.items.length, 0)).toBe(176);
    const it = op.modules.find((m) => m.code === 'OP-012')!.items[0];
    const defs = JSON.parse(String(it.extra._wp)) as { l: string }[];
    expect(defs.map((d) => d.l)).not.toContain('محور 3E');
    expect(JSON.parse(String(it.extra._info))).toEqual([{ l: 'محور 3E', v: 'کارایی' }]);
    const risk = JSON.parse(String(op.modules.find((m) => m.code === 'OP-005')!.items[0].extra._reg));
    expect(risk.kind).toBe('risk'); expect(risk.score).toMatchObject({ low: 7, medium: 14 });
  });
});

describe('a duplicated internal-audit file is still rejected', () => {
  it('a copy of the social-security file named «داخلی» leaves the set empty with a warning', async () => {
    const dir = mkdtempSync(join(process.cwd(), 'tests', '.tmp-'));
    for (const f of readdirSync('reference')) if (!f.includes('داخلی')) copyFileSync(join('reference', f), join(dir, f));
    copyFileSync(join('reference', readdirSync('reference').find((f) => f.includes('تامین'))!), join(dir, 'چک_لیست_حسابرسی_داخلی.xlsx'));
    const ia = (await parseReferenceDir(dir)).find((s) => s.key === 'INTERNAL_AUDIT')!;
    expect(ia.modules.length).toBe(0);
    expect(ia.warnings.join(' ')).toContain('تکراری');
  });
});

describe('file 3 other cases', () => {
  it('a DIFFERENT file later dropped in with the internal-audit name populates the set, no code change', async () => {
    const dir = mkdtempSync(join(process.cwd(), 'tests', '.tmp-'));
    try {
      for (const f of readdirSync('reference')) {
        if (f.includes('داخلی')) continue;
        copyFileSync(join('reference', f), join(dir, f));
      }
      // stand-in for the correct file: a structurally different workbook (the tax library)
      copyFileSync(join('reference', readdirSync('reference').find((f) => f.includes('مالیاتی'))!), join(dir, 'چک_لیست_حسابرسی_داخلی.xlsx'));
      return parseReferenceDir(dir).then((res) => {
        const ia = res.find((s) => s.key === 'INTERNAL_AUDIT')!;
        expect(ia.modules.length).toBe(43);
        expect(ia.warnings).toEqual([]);
      });
    } finally { /* cleaned below */ }
  });
  it('cleanup temporary test folders', async () => {
    for (const d of readdirSync('tests').filter((f) => f.startsWith('.tmp-'))) rmSync(join('tests', d), { recursive: true, force: true });
  });
});

describe('file-name → set mapping', () => {
  it('maps the four reference files and ignores others', async () => {
    expect(setKeyForFile('چک_لیست_حسابداری.xlsx')).toBe('ACCOUNTING');
    expect(setKeyForFile('چک_لیست_حسابرسی_تامین_اجتماعی.xlsx')).toBe('SOCIAL_SECURITY');
    expect(setKeyForFile('چک_لیست_حسابرسی_داخلی.xlsm')).toBe('INTERNAL_AUDIT');
    expect(setKeyForFile('چک_لیست_حسابرسی_مالیاتی.xlsx')).toBe('TAX_AUDIT');
    expect(setKeyForFile('crm-_flowchart.png')).toBeNull();
    expect(setKeyForFile('~$چک_لیست_حسابداری.xlsx')).toBeNull();
  });
  it('tolerates Arabic letter variants in file names', async () => {
    expect(setKeyForFile('چک_ليست_حسابرسي_مالياتي.xlsx')).toBe('TAX_AUDIT');
  });
});
