'use client';
import Link from 'next/link';
import { Progress, Tag } from 'antd';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface FinanceRow { projectId: string; project: string; year: number; customerId: string; customer: string; fee: number | null; received: number; balance: number | null; pct: number | null }
const nf = (n: number | null) => (n === null ? '—' : n.toLocaleString('fa-IR'));

export function FinanceTable({ rows, total, query, yearOptions }: { rows: FinanceRow[]; total: number; query: TableQuery; yearOptions: { value: string; label: string }[] }) {
  const columns: DataTableColumn<FinanceRow>[] = [
    { id: 'customer', accessorKey: 'customer', meta: { title: 'مشتری', filter: { type: 'text' }, fixed: 'start', width: 200 }, cell: (c) => <Link href={`/customers/${c.row.original.customerId}`}>{c.row.original.customer}</Link> },
    { id: 'project', accessorKey: 'project', meta: { title: 'پروژه', filter: { type: 'text' }, width: 240 }, cell: (c) => <Link href={`/projects/${c.row.original.projectId}`}>{c.row.original.project}</Link> },
    { id: 'year', accessorKey: 'year', meta: { title: 'سال', filter: { type: 'multiselect', options: yearOptions }, align: 'end' }, cell: (c) => c.row.original.year.toLocaleString('fa-IR', { useGrouping: false }) },
    { id: 'fee', accessorKey: 'fee', meta: { title: 'حق‌الزحمه (ریال)', align: 'end', filter: { type: 'number' } }, cell: (c) => nf(c.row.original.fee) },
    { id: 'received', accessorKey: 'received', meta: { title: 'دریافتی (ریال)', align: 'end', filter: { type: 'number' } }, cell: (c) => nf(c.row.original.received) },
    { id: 'balance', accessorKey: 'balance', meta: { title: 'مانده (ریال)', align: 'end', filter: { type: 'number' } }, cell: (c) => { const b = c.row.original.balance; return b === null ? <Tag>بدون قرارداد مالی</Tag> : b > 0 ? <b style={{ color: '#b91c1c' }}>{nf(b)}</b> : b === 0 ? <Tag color="green">تسویه</Tag> : <Tag color="blue">پیش‌دریافت {nf(-b)}</Tag>; } },
    { id: 'pct', accessorKey: 'pct', meta: { title: 'وصول', width: 150 }, cell: (c) => c.row.original.pct === null ? '—' : <Progress percent={Math.min(100, c.row.original.pct)} size="small" format={(p) => `${(p ?? 0).toLocaleString('fa-IR')}٪`} /> },
  ];
  return <DataTable<FinanceRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.projectId} storageKey="finance" defaultPageSize={20}
    globalSearch={{ placeholder: 'جستجو: مشتری یا پروژه' }} emptyText="پروژه‌ای ثبت نشده است." />;
}
