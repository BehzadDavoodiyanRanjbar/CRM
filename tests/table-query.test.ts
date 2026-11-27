import { describe, expect, it } from 'vitest';
import { parseTableQuery, runTableQuery, tableQueryToSearch, type ColumnSpec } from '@/lib/table-query';

interface R { id: number; name: string; amount: number | null; kind: string; d: string }
const rows: R[] = Array.from({ length: 45 }, (_, i) => ({ id: i + 1, name: i % 5 === 0 ? `علی ${i}` : `شرکت ${i}`, amount: i % 7 === 0 ? null : i * 10, kind: i % 2 ? 'A' : 'B', d: `2026-01-${String((i % 28) + 1).padStart(2, '0')}` }));
const cols: Record<string, ColumnSpec<R>> = {
  name: { get: (r) => r.name }, amount: { get: (r) => r.amount, type: 'number' }, kind: { get: (r) => r.kind, type: 'multiselect' }, d: { get: (r) => r.d, type: 'date' },
};
const base = { page: 1, pageSize: 10, sorting: [], filters: [] as { id: string; value: unknown }[] };

describe('table query: URL contract', () => {
  it('parses and round-trips', async () => {
    const q = parseTableQuery({ page: '3', size: '50', sort: 'name:desc,amount:asc', q: ' علی ', 'f.kind': 'A|B' });
    expect(q).toMatchObject({ page: 3, pageSize: 50, globalFilter: 'علی', sorting: [{ id: 'name', desc: true }, { id: 'amount', desc: false }], filters: [{ id: 'kind', value: 'A|B' }] });
    const s = tableQueryToSearch(q);
    expect(parseTableQuery(Object.fromEntries(new URLSearchParams(s)))).toEqual(q);
  });
  it('sanitises bad input and unknown columns; defaults are omitted from the URL', async () => {
    const q = parseTableQuery({ page: '-4', size: '7', sort: 'evil:desc,name:asc', 'f.x': '1', 'f.kind': 'A' }, { sortable: ['name'], filterable: ['kind'] });
    expect(q.page).toBe(1); expect(q.pageSize).toBe(20); expect(q.sorting).toEqual([{ id: 'name', desc: false }]); expect(q.filters).toEqual([{ id: 'kind', value: 'A' }]);
    expect(tableQueryToSearch({ page: 1, pageSize: 20, sorting: [], filters: [] })).toBe('');
  });
});

describe('table query: adapter over rows', () => {
  it('paginates with total/pageCount and clamps an out-of-range page', async () => {
    const r = runTableQuery(rows, { ...base, page: 2 }, cols);
    expect(r.rows.map((x) => x.id)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]); expect(r.total).toBe(45); expect(r.pageCount).toBe(5);
    expect(runTableQuery(rows, { ...base, page: 99 }, cols).page).toBe(5);
  });
  it('global search + column filters narrow the total; page is clamped after filtering', async () => {
    expect(runTableQuery(rows, { ...base, globalFilter: 'علی' }, cols, (r) => r.name).total).toBe(9);
    expect(runTableQuery(rows, { ...base, filters: [{ id: 'kind', value: 'A' }] }, cols).total).toBe(22);
    expect(runTableQuery(rows, { ...base, filters: [{ id: 'amount', value: '100~200' }] }, cols).rows.every((r) => r.amount! >= 100 && r.amount! <= 200)).toBe(true);
    expect(runTableQuery(rows, { ...base, filters: [{ id: 'd', value: '2026-01-27~' }] }, cols).total).toBe(rows.filter((r) => r.d >= '2026-01-27').length);
    const r = runTableQuery(rows, { ...base, page: 5, filters: [{ id: 'kind', value: 'A' }] }, cols);
    expect(r.page).toBe(3);
  });
  it('sorts asc/desc with empty values last, multi-column, and ignores unknown columns', async () => {
    const asc = runTableQuery(rows, { ...base, pageSize: 100, sorting: [{ id: 'amount', desc: false }] }, cols).rows;
    expect(asc.slice(-7).every((r) => r.amount === null)).toBe(true);
    expect(asc[0].amount).toBe(10);
    const desc = runTableQuery(rows, { ...base, pageSize: 100, sorting: [{ id: 'amount', desc: true }] }, cols).rows;
    expect(desc[0].amount).toBe(440); expect(desc.slice(-7).every((r) => r.amount === null)).toBe(true);
    const multi = runTableQuery(rows, { ...base, pageSize: 100, sorting: [{ id: 'kind', desc: false }, { id: 'id', desc: true }] }, cols).rows;
    expect(multi[0].kind).toBe('A'); // 'id' ناشناخته است → فقط kind اعمال می‌شود
  });
});
