'use client';
import Link from 'next/link';
import { Tag } from 'antd';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface TicketRow { id: string; subject: string; customerName: string; status: string; statusLabel: string; updatedText: string }
const TONE: Record<string, string> = { OPEN: 'blue', IN_PROGRESS: 'gold', CLOSED: 'default' };

export function TicketsTable({ rows, total, query, statusOptions }: { rows: TicketRow[]; total: number; query: TableQuery; statusOptions: { value: string; label: string }[] }) {
  const columns: DataTableColumn<TicketRow>[] = [
    { id: 'subject', accessorKey: 'subject', meta: { title: 'موضوع', filter: { type: 'text' } }, cell: (c) => <Link href={`/tickets/${c.row.original.id}`}>{c.row.original.subject}</Link> },
    { id: 'customer', accessorKey: 'customerName', meta: { title: 'مشتری', filter: { type: 'text' } } },
    { id: 'status', accessorKey: 'statusLabel', meta: { title: 'وضعیت', filter: { type: 'multiselect', options: statusOptions } }, cell: (c) => <Tag color={TONE[c.row.original.status]}>{c.row.original.statusLabel}</Tag> },
    { id: 'updated', accessorKey: 'updatedText', meta: { title: 'آخرین تغییر', filter: { type: 'date' } } },
  ];
  return <DataTable<TicketRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey="tickets"
    globalSearch={{ placeholder: 'جستجو: موضوع یا مشتری' }} emptyText="تیکتی وجود ندارد." />;
}
