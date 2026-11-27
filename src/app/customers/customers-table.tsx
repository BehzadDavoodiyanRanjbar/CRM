'use client';
import Link from 'next/link';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface CustomerRow { id: string; name: string; nationalId: string | null; economicCode: string | null; phone: string | null }

const columns: DataTableColumn<CustomerRow>[] = [
  { id: 'name', accessorKey: 'name', meta: { title: 'نام', filter: { type: 'text' }, fixed: 'start', width: 240 }, cell: (c) => <Link href={`/customers/${c.row.original.id}`}>{c.row.original.name}</Link> },
  { id: 'nationalId', accessorKey: 'nationalId', meta: { title: 'شناسه ملی', filter: { type: 'text' } }, cell: (c) => c.row.original.nationalId ?? '—' },
  { id: 'economicCode', accessorKey: 'economicCode', meta: { title: 'کد اقتصادی', filter: { type: 'text' } }, cell: (c) => c.row.original.economicCode ?? '—' },
  { id: 'phone', accessorKey: 'phone', meta: { title: 'تلفن' }, enableSorting: false, cell: (c) => c.row.original.phone ?? '—' },
];

export function CustomersTable({ rows, total, query }: { rows: CustomerRow[]; total: number; query: TableQuery }) {
  return <DataTable<CustomerRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey="customers"
    globalSearch={{ placeholder: 'جستجو: نام، شناسه ملی، کد اقتصادی، تلفن' }} emptyText="مشتری‌ای ثبت نشده است." />;
}
