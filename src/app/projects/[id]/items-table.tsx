'use client';
import Link from 'next/link';
import { Tag } from 'antd';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface ItemRow { id: string; code: string; title: string; published: boolean; assignee: string; status: string; statusLabel: string; qcLabel: string; plannedText: string }
const COLOR: Record<string, string> = { DONE: 'green', OVERDUE: 'orange', CRITICAL: 'red', NEEDS_DOCS: 'gold', HAS_MISMATCH: 'volcano', FOLLOW_UP: 'gold', IN_PROGRESS: 'blue', OUT_OF_CONTRACT: 'default' };

export function ItemsTable({ rows, total, query, statusOptions, assigneeOptions }: { rows: ItemRow[]; total: number; query: TableQuery; statusOptions: { value: string; label: string }[]; assigneeOptions: { value: string; label: string }[] }) {
  const columns: DataTableColumn<ItemRow>[] = [
    { id: 'code', accessorKey: 'code', meta: { title: 'کد', filter: { type: 'text' }, width: 110 } },
    { id: 'title', accessorKey: 'title', meta: { title: 'شرح', filter: { type: 'text' }, width: 320 }, cell: (c) => <><Link href={`/items/${c.row.original.id}`}>{c.row.original.title}</Link>{!c.row.original.published && <span style={{ marginInlineStart: 8, fontSize: 12, opacity: .6 }}>(پیش‌نویس)</span>}</> },
    { id: 'assignee', accessorKey: 'assignee', meta: { title: 'مجری', filter: { type: 'multiselect', options: assigneeOptions } }, cell: (c) => c.row.original.assignee || '—' },
    { id: 'status', accessorKey: 'statusLabel', meta: { title: 'وضعیت', filter: { type: 'multiselect', options: statusOptions } }, cell: (c) => c.row.original.status ? <Tag color={COLOR[c.row.original.status]}>{c.row.original.statusLabel}</Tag> : '—' },
    { id: 'qc', accessorKey: 'qcLabel', meta: { title: 'کنترل کیفیت' } },
    { id: 'planned', accessorKey: 'plannedText', meta: { title: 'تاریخ برنامه' } },
  ];
  return <DataTable<ItemRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey="project-items" defaultPageSize={50}
    globalSearch={{ placeholder: 'جستجو در کد یا شرح آیتم' }} emptyText="چک‌لیستی ساخته نشده است. از «چک‌لیست‌ساز» شروع کنید." />;
}
