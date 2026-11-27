/**
 * قرارداد استاندارد پرس‌وجوی جدول (TableQuery) — مستقل از React و مستقل از منبع داده.
 * - parseTableQuery / tableQueryToSearch: تبدیل بین آدرس صفحه (URL) و TableQuery
 * - runTableQuery: «آداپتر» اجرای TableQuery روی داده‌ی لایه‌ی دیتا (فیلتر ← مرتب‌سازی ← صفحه‌بندی)
 * نام ستون‌های فرانت هرگز مستقیم به نام فیلد دیتابیس تبدیل نمی‌شود؛ هر صفحه ستون‌ها را صریحاً تعریف می‌کند.
 */
import { searchKey } from './text';

export interface TableQuery {
  page: number;          // از ۱
  pageSize: number;
  sorting: Array<{ id: string; desc: boolean }>;
  filters: Array<{ id: string; value: unknown }>;
  globalFilter?: string;
}
export interface TableResult<T> { rows: T[]; total: number; page: number; pageCount: number }
export const PAGE_SIZES = [10, 20, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** پارامترهای آدرس: page, size, sort=id:asc,id2:desc, q=جستجوی کلی, f.<id>=مقدار (چندمقداری با | و بازه‌ی عددی/تاریخ با ~) */
export function parseTableQuery(sp: SP, opts: { sortable?: string[]; filterable?: string[]; defaultSort?: TableQuery['sorting']; defaultPageSize?: number } = {}): TableQuery {
  const size = Number(one(sp.size));
  const pageSize = (PAGE_SIZES as readonly number[]).includes(size) ? size : opts.defaultPageSize ?? DEFAULT_PAGE_SIZE;
  const pg = Math.floor(Number(one(sp.page)));
  const sorting = (one(sp.sort) ?? '').split(',').filter(Boolean).map((s) => { const [id, d] = s.split(':'); return { id, desc: d === 'desc' }; })
    .filter((s) => !opts.sortable || opts.sortable.includes(s.id)).slice(0, 3);
  const filters: TableQuery['filters'] = [];
  for (const [k, v] of Object.entries(sp)) {
    if (!k.startsWith('f.')) continue;
    const id = k.slice(2), raw = one(v);
    if (!raw || (opts.filterable && !opts.filterable.includes(id))) continue;
    filters.push({ id, value: raw });
  }
  const q = one(sp.q)?.trim();
  return { page: Number.isFinite(pg) && pg >= 1 ? pg : 1, pageSize, sorting: sorting.length ? sorting : opts.defaultSort ?? [], filters, globalFilter: q || undefined };
}

export function tableQueryToSearch(q: TableQuery, extra: Record<string, string | undefined> = {}, defaults: { pageSize?: number } = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
  if (q.page > 1) p.set('page', String(q.page));
  if (q.pageSize !== (defaults.pageSize ?? DEFAULT_PAGE_SIZE)) p.set('size', String(q.pageSize));
  if (q.sorting.length) p.set('sort', q.sorting.map((s) => `${s.id}:${s.desc ? 'desc' : 'asc'}`).join(','));
  if (q.globalFilter) p.set('q', q.globalFilter);
  for (const f of q.filters) if (f.value !== undefined && f.value !== '') p.set(`f.${f.id}`, String(f.value));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export type ColumnSpec<T> = {
  get: (row: T) => string | number | boolean | Date | null | undefined;
  type?: 'text' | 'number' | 'date' | 'select' | 'multiselect';
  sortable?: boolean;
};

/** اجرای TableQuery روی آرایه‌ی ردیف‌ها. ستون‌های نامجاز نادیده گرفته می‌شوند. */
export function runTableQuery<T>(rows: T[], q: TableQuery, cols: Record<string, ColumnSpec<T>>, searchText?: (row: T) => string): TableResult<T> {
  let out = rows;
  const key = q.globalFilter && searchText ? searchKey(q.globalFilter) : '';
  if (key) out = out.filter((r) => searchKey(searchText!(r)).includes(key));
  for (const f of q.filters) {
    const c = cols[f.id]; if (!c) continue;
    const raw = String(f.value ?? '');
    if (!raw) continue;
    if (c.type === 'number' || c.type === 'date') {
      const [lo, hi] = raw.split('~');
      const num = (s: string) => (c.type === 'number' ? Number(s) : new Date(s).getTime());
      out = out.filter((r) => { const v = c.get(r); if (v === null || v === undefined || v === '') return false; const n = c.type === 'number' ? Number(v) : new Date(v as string).getTime();
        return (!lo || n >= num(lo)) && (!hi || n <= num(hi)); });
    } else if (c.type === 'select' || c.type === 'multiselect') {
      const set = new Set(raw.split('|'));
      out = out.filter((r) => set.has(String(c.get(r) ?? '')));
    } else {
      const k = searchKey(raw);
      out = out.filter((r) => searchKey(String(c.get(r) ?? '')).includes(k));
    }
  }
  const sorts = q.sorting.filter((s) => cols[s.id] && cols[s.id].sortable !== false);
  if (sorts.length) {
    out = [...out].sort((a, b) => {
      for (const s of sorts) {
        const va = cols[s.id].get(a), vb = cols[s.id].get(b);
        const na = va === null || va === undefined || va === '', nb = vb === null || vb === undefined || vb === '';
        if (na || nb) { if (na && nb) continue; return na ? 1 : -1; } // خالی‌ها همیشه آخر
        const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : va instanceof Date && vb instanceof Date ? va.getTime() - vb.getTime() : String(va).localeCompare(String(vb), 'fa', { numeric: true });
        if (c !== 0) return s.desc ? -c : c;
      }
      return 0;
    });
  }
  const total = out.length;
  const pageCount = Math.max(1, Math.ceil(total / q.pageSize));
  const page = Math.min(Math.max(1, q.page), pageCount); // صفحه‌ی خارج از محدوده (مثلاً بعد از فیلتر) اصلاح می‌شود
  return { rows: out.slice((page - 1) * q.pageSize, page * q.pageSize), total, page, pageCount };
}
