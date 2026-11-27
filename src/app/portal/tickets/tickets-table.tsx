'use client';
import Link from 'next/link';
import { Tag } from 'antd';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface PortalTicketRow { id: string; subject: string; status: string; statusLabel: string; updatedText: string }
const TONE: Record<string, string> = { OPEN: 'blue', IN_PROGRESS: 'gold', CLOSED: 'default' };

export function PortalTicketsTable({ rows, total, query, statusOptions }: { rows: PortalTicketRow[]; total: number; query: TableQuery; statusOptions: { value: string; label: string }[] }) {
  const columns: DataTableColumn<PortalTicketRow>[] = [
    { id: 'subject', accessorKey: 'subject', meta: { title: 'موضوع', filter: { type: 'text' } }, cell: (c) => <Link href={`/portal/tickets/${c.row.original.id}`}>{c.row.original.subject}</Link> },
    { id: 'status', accessorKey: 'statusLabel', meta: { title: 'وضعیت', filter: { type: 'multiselect', options: statusOptions } }, cell: (c) => <Tag color={TONE[c.row.original.status]}>{c.row.original.statusLabel}</Tag> },
    { id: 'updated', accessorKey: 'updatedText', meta: { title: 'آخرین تغییر', filter: { type: 'date' } } },
  ];
  return <DataTable<PortalTicketRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey="portal-tickets"
    globalSearch={{ placeholder: 'جستجو در موضوع تیکت‌ها' }} emptyText="تیکتی ثبت نشده است." />;
}
