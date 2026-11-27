'use client';
import Link from 'next/link';
import { Tag } from 'antd';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface ContractRow { id: string; number: string; title: string; customerId: string; customer: string; project: string; startDate: string; endDate: string; amount: number | null; status: string; statusLabel: string; daysLeft: number | null }
const COLOR: Record<string, string> = { ACTIVE: 'green', ENDED: 'default', CANCELLED: 'red' };
const nf = (n: number | null) => (n === null ? '—' : n.toLocaleString('fa-IR'));

export function ContractsTable({ rows, total, query, statusOptions }: { rows: ContractRow[]; total: number; query: TableQuery; statusOptions: { value: string; label: string }[] }) {
  const columns: DataTableColumn<ContractRow>[] = [
    { id: 'number', accessorKey: 'number', meta: { title: 'شماره', filter: { type: 'text' }, fixed: 'start', width: 120 }, cell: (c) => <Link href={`/contracts/${c.row.original.id}`}>{c.row.original.number}</Link> },
    { id: 'title', accessorKey: 'title', meta: { title: 'موضوع', filter: { type: 'text' }, width: 240 } },
    { id: 'customer', accessorKey: 'customer', meta: { title: 'مشتری', filter: { type: 'text' }, width: 190 }, cell: (c) => <Link href={`/customers/${c.row.original.customerId}`}>{c.row.original.customer}</Link> },
    { id: 'project', accessorKey: 'project', meta: { title: 'پروژه', filter: { type: 'text' } }, cell: (c) => c.row.original.project || '—' },
    { id: 'start', accessorKey: 'startDate', meta: { title: 'شروع' } },
    { id: 'end', accessorKey: 'endDate', meta: { title: 'پایان' }, cell: (c) => <>{c.row.original.endDate || '—'}{c.row.original.daysLeft !== null && c.row.original.daysLeft <= 30 && <Tag color={c.row.original.daysLeft < 0 ? 'red' : 'orange'} style={{ marginInlineStart: 6 }}>{c.row.original.daysLeft < 0 ? 'منقضی' : `${c.row.original.daysLeft.toLocaleString('fa-IR')} روز مانده`}</Tag>}</> },
    { id: 'amount', accessorKey: 'amount', meta: { title: 'مبلغ (ریال)', align: 'end', filter: { type: 'number' } }, cell: (c) => nf(c.row.original.amount) },
    { id: 'status', accessorKey: 'statusLabel', meta: { title: 'وضعیت', filter: { type: 'multiselect', options: statusOptions } }, cell: (c) => <Tag color={COLOR[c.row.original.status]}>{c.row.original.statusLabel}</Tag> },
  ];
  return <DataTable<ContractRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey="contracts"
    globalSearch={{ placeholder: 'جستجو: شماره، موضوع، مشتری یا پروژه' }} emptyText="هنوز قراردادی ثبت نشده است." />;
}
