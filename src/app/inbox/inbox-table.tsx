'use client';
import Link from 'next/link';
import { Tag } from 'antd';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface InboxRow { id: string; customerName: string; projectTitle: string; title: string; plannedText: string; lateDays: number; status: string; statusLabel: string; qcLabel: string }
const COLOR: Record<string, string> = { DONE: 'green', OVERDUE: 'orange', CRITICAL: 'red', NEEDS_DOCS: 'gold', HAS_MISMATCH: 'volcano', FOLLOW_UP: 'gold', IN_PROGRESS: 'blue', OUT_OF_CONTRACT: 'default' };

export function InboxTable({ rows, total, query, statusOptions }: { rows: InboxRow[]; total: number; query: TableQuery; statusOptions: { value: string; label: string }[] }) {
  const columns: DataTableColumn<InboxRow>[] = [
    { id: 'project', accessorKey: 'customerName', meta: { title: 'پروژه', filter: { type: 'text' }, width: 220 }, cell: (c) => <div>{c.row.original.customerName}<div style={{ fontSize: 12, opacity: .6 }}>{c.row.original.projectTitle}</div></div> },
    { id: 'title', accessorKey: 'title', meta: { title: 'شرح', filter: { type: 'text' }, width: 260 }, cell: (c) => <Link href={`/items/${c.row.original.id}`}>{c.row.original.title}</Link> },
    { id: 'planned', accessorKey: 'plannedText', meta: { title: 'تاریخ برنامه' } },
    { id: 'late', accessorKey: 'lateDays', meta: { title: 'تأخیر (روز)', align: 'end', filter: { type: 'number' } }, cell: (c) => c.row.original.lateDays || '—' },
    { id: 'status', accessorKey: 'statusLabel', meta: { title: 'وضعیت', filter: { type: 'multiselect', options: statusOptions } }, cell: (c) => <Tag color={COLOR[c.row.original.status]}>{c.row.original.statusLabel}</Tag> },
    { id: 'qc', accessorKey: 'qcLabel', meta: { title: 'کنترل کیفیت' } },
  ];
  return <DataTable<InboxRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey="inbox"
    globalSearch={{ placeholder: 'جستجو: مشتری، پروژه یا شرح آیتم' }} emptyText="فعلاً آیتمی به شما ارجاع نشده است." />;
}
