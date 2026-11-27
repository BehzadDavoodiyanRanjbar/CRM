'use client';
import Link from 'next/link';
import { Tag } from 'antd';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';

export interface UserRow { id: string; fullName: string; username: string; role: string; roleLabel: string; jobRole: string; email: string; active: boolean }

export function UsersTable({ rows, total, query, roleOptions }: { rows: UserRow[]; total: number; query: TableQuery; roleOptions: { value: string; label: string }[] }) {
  const columns: DataTableColumn<UserRow>[] = [
    { id: 'fullName', accessorKey: 'fullName', meta: { title: 'نام', filter: { type: 'text' }, fixed: 'start' } },
    { id: 'username', accessorKey: 'username', meta: { title: 'نام کاربری', filter: { type: 'text' } }, cell: (c) => <span dir="ltr">{c.row.original.username}</span> },
    { id: 'role', accessorKey: 'roleLabel', meta: { title: 'نقش', filter: { type: 'multiselect', options: roleOptions } } },
    { id: 'jobRole', accessorKey: 'jobRole', meta: { title: 'سمت کاری', filter: { type: 'text' } }, cell: (c) => c.row.original.jobRole || '—' },
    { id: 'email', accessorKey: 'email', meta: { title: 'ایمیل' }, cell: (c) => <span dir="ltr">{c.row.original.email || '—'}</span> },
    { id: 'active', accessorKey: 'active', meta: { title: 'وضعیت', filter: { type: 'multiselect', options: [{ value: '1', label: 'فعال' }, { value: '0', label: 'غیرفعال' }] } }, cell: (c) => <Tag color={c.row.original.active ? 'green' : 'default'}>{c.row.original.active ? 'فعال' : 'غیرفعال'}</Tag> },
    { id: 'edit', meta: { title: '', fixed: 'end', width: 90 }, enableSorting: false, cell: (c) => <Link href={`?edit=${c.row.original.id}#edit`}>ویرایش</Link> },
  ];
  return <DataTable<UserRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey="users"
    globalSearch={{ placeholder: 'جستجو: نام، نام کاربری، سمت، ایمیل' }} emptyText="کاربری ثبت نشده است." />;
}
