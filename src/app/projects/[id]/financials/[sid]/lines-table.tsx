'use client';
import Link from 'next/link';
import { Tag } from 'antd';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface LineRow { id: string; rowNo: number; code: string; name: string; debit: number | null; credit: number | null; amount: number; previous: number | null; change: number | null; pct: number | null; flag: string; remarks: number; href: string }
const nf = (n: number | null) => (n === null ? '—' : n.toLocaleString('fa-IR'));
const FLAG: Record<string, { t: string; c: string }> = { NEW: { t: 'حساب جدید', c: 'blue' }, REMOVED: { t: 'حذف‌شده', c: 'default' }, BIG: { t: 'تغییر زیاد', c: 'orange' } };

export function LinesTable({ rows, total, query, compare, flagOptions }: { rows: LineRow[]; total: number; query: TableQuery; compare: boolean; flagOptions: { value: string; label: string }[] }) {
  const columns: DataTableColumn<LineRow>[] = [
    { id: 'code', accessorKey: 'code', meta: { title: 'کد', filter: { type: 'text' }, width: 110 } },
    { id: 'name', accessorKey: 'name', meta: { title: 'نام حساب', filter: { type: 'text' }, width: 260 } },
    ...(compare ? [
      { id: 'amount', accessorKey: 'amount', meta: { title: 'دوره جاری', align: 'end' as const, filter: { type: 'number' as const } }, cell: (c: { row: { original: LineRow } }) => nf(c.row.original.amount) },
      { id: 'previous', accessorKey: 'previous', meta: { title: 'دوره قبل', align: 'end' as const, filter: { type: 'number' as const } }, cell: (c: { row: { original: LineRow } }) => nf(c.row.original.previous) },
      { id: 'change', accessorKey: 'change', meta: { title: 'تغییر', align: 'end' as const, filter: { type: 'number' as const } }, cell: (c: { row: { original: LineRow } }) => nf(c.row.original.change) },
      { id: 'pct', accessorKey: 'pct', meta: { title: 'درصد', align: 'end' as const, filter: { type: 'number' as const } }, cell: (c: { row: { original: LineRow } }) => (c.row.original.pct === null ? '—' : `${c.row.original.pct.toLocaleString('fa-IR')}٪`) },
      { id: 'flag', accessorKey: 'flag', meta: { title: 'هشدار', filter: { type: 'multiselect' as const, options: flagOptions } }, cell: (c: { row: { original: LineRow } }) => { const f = FLAG[c.row.original.flag]; return f ? <Tag color={f.c}>{f.t}</Tag> : null; } },
    ] : [
      { id: 'debit', accessorKey: 'debit', meta: { title: 'بدهکار', align: 'end' as const, filter: { type: 'number' as const } }, cell: (c: { row: { original: LineRow } }) => nf(c.row.original.debit) },
      { id: 'credit', accessorKey: 'credit', meta: { title: 'بستانکار', align: 'end' as const, filter: { type: 'number' as const } }, cell: (c: { row: { original: LineRow } }) => nf(c.row.original.credit) },
      { id: 'amount', accessorKey: 'amount', meta: { title: 'مانده', align: 'end' as const, filter: { type: 'number' as const } }, cell: (c: { row: { original: LineRow } }) => nf(c.row.original.amount) },
    ]),
    { id: 'remark', accessorKey: 'remarks', enableSorting: false, meta: { title: 'ایراد', width: 110 }, cell: (c) => <Link href={c.row.original.href}>{c.row.original.remarks ? <Tag color="red">{c.row.original.remarks.toLocaleString('fa-IR')} باز</Tag> : 'ثبت ایراد'}</Link> },
  ];
  return <DataTable<LineRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey={compare ? 'fin-lines-cmp' : 'fin-lines'} defaultPageSize={50}
    globalSearch={{ placeholder: 'جستجو: کد یا نام حساب' }} emptyText="ردیفی پیدا نشد." />;
}
