'use client';
import Link from 'next/link';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface ProjectRow { id: string; year: number; yearText: string; customerName: string; dossier: string; dossierType: string; title: string; teamName: string | null }

export function ProjectsTable({ rows, total, query, dossierOptions }: { rows: ProjectRow[]; total: number; query: TableQuery; dossierOptions: { value: string; label: string }[] }) {
  const columns: DataTableColumn<ProjectRow>[] = [
    { id: 'year', accessorKey: 'yearText', meta: { title: 'سال', filter: { type: 'number' }, width: 100 } },
    { id: 'customer', accessorKey: 'customerName', meta: { title: 'مشتری', filter: { type: 'text' } } },
    { id: 'dossier', accessorKey: 'dossier', meta: { title: 'پرونده', filter: { type: 'multiselect', options: dossierOptions } } },
    { id: 'title', accessorKey: 'title', meta: { title: 'پروژه', filter: { type: 'text' } }, cell: (c) => <Link href={`/projects/${c.row.original.id}`}>{c.row.original.title}</Link> },
    { id: 'team', accessorKey: 'teamName', meta: { title: 'تیم', filter: { type: 'text' } }, cell: (c) => c.row.original.teamName ?? '—' },
  ];
  return <DataTable<ProjectRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey="projects"
    globalSearch={{ placeholder: 'جستجو: مشتری، پروژه، تیم' }} emptyText="پروژه‌ای برای شما وجود ندارد. پروژه‌ها از صفحه‌ی مشتری ساخته می‌شوند." />;
}
