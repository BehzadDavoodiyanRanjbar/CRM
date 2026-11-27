'use client';
import Link from 'next/link';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface TplItemRow { id: string; code: string; title: string; kind: string; level: string; legalRef: string; ins: string; wp: string }

export function TemplateItemsTable({ rows, total, query, custom, edit, extraParams }: { rows: TplItemRow[]; total: number; query: TableQuery; custom: boolean; edit: boolean; extraParams?: Record<string, string | undefined> }) {
  const columns: DataTableColumn<TplItemRow>[] = [
    { id: 'code', accessorKey: 'code', meta: { title: 'کد', filter: { type: 'text' }, width: 110 } },
    { id: 'title', accessorKey: 'title', meta: { title: 'شرح', filter: { type: 'text' }, width: 340 } },
    ...(custom
      ? [{ id: 'ins', accessorKey: 'ins', meta: { title: 'دستورالعمل' }, enableSorting: false }, { id: 'wp', accessorKey: 'wp', meta: { title: 'ستون ورودی' }, enableSorting: false }] as DataTableColumn<TplItemRow>[]
      : [{ id: 'kind', accessorKey: 'kind', meta: { title: 'نوع', filter: { type: 'text' } } }, { id: 'level', accessorKey: 'level', meta: { title: 'سطح' } }, { id: 'legalRef', accessorKey: 'legalRef', meta: { title: 'مرجع قانونی', filter: { type: 'text' } } }] as DataTableColumn<TplItemRow>[]),
    ...(edit ? [{ id: 'edit', meta: { title: '', fixed: 'end', width: 90 }, enableSorting: false, cell: (c) => <Link href={`/templates/item/${c.row.original.id}`}>ویرایش</Link> }] as DataTableColumn<TplItemRow>[] : []),
  ];
  return <DataTable<TplItemRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} extraParams={extraParams} defaultPageSize={50} storageKey={custom ? 'tpl-items-custom' : 'tpl-items'} emptyText="آیتمی وجود ندارد." />;
}
