'use client';
import { Tag } from 'antd';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';
import { setTenantActiveAction, setTrialAction } from '../actions';

export interface TenantRow { id: string; name: string; slug: string; active: boolean; phone: string; email: string; trialEnd: number | null; trialText: string }

export function TenantsTable({ rows, total, query }: { rows: TenantRow[]; total: number; query: TableQuery }) {
  const columns: DataTableColumn<TenantRow>[] = [
    { id: 'name', accessorKey: 'name', meta: { title: 'نام', filter: { type: 'text' }, fixed: 'start' } },
    { id: 'slug', accessorKey: 'slug', meta: { title: 'شناسه', filter: { type: 'text' } }, cell: (c) => <span dir="ltr">{c.row.original.slug}</span> },
    { id: 'active', accessorKey: 'active', meta: { title: 'وضعیت', filter: { type: 'multiselect', options: [{ value: '1', label: 'فعال' }, { value: '0', label: 'غیرفعال' }] } }, cell: (c) => <Tag color={c.row.original.active ? 'green' : 'default'}>{c.row.original.active ? 'فعال' : 'غیرفعال'}</Tag> },
    { id: 'contact', accessorKey: 'phone', meta: { title: 'تماس ثبت‌نام' }, enableSorting: false, cell: (c) => <span dir="ltr" style={{ fontSize: 12 }}>{c.row.original.phone || '—'}<br />{c.row.original.email}</span> },
    { id: 'trial', accessorKey: 'trialText', meta: { title: 'دوره‌ی آزمایشی', width: 230 }, cell: (c) => { const t = c.row.original; return (<div style={{ fontSize: 12 }}>
      {t.trialEnd ? (t.trialEnd <= Date.now() ? <b style={{ color: '#b91c1c' }}>تمام شده</b> : t.trialText) : 'دائمی'}
      <form action={setTrialAction} className="flex gap-1 mt-1"><input type="hidden" name="id" value={t.id} /><input name="days" defaultValue="15" className="inp" style={{ width: 56, minHeight: 28 }} dir="ltr" /><button className="btn-ghost" style={{ minHeight: 28 }}>تمدید (روز)</button></form>
      {t.trialEnd && <form action={setTrialAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="days" value="" /><button className="btn-ghost mt-1" style={{ minHeight: 28 }}>دائمی کردن</button></form>}</div>); } },
    { id: 'toggle', meta: { title: '', fixed: 'end', width: 130 }, enableSorting: false, cell: (c) => <form action={setTenantActiveAction}><input type="hidden" name="id" value={c.row.original.id} /><input type="hidden" name="active" value={c.row.original.active ? '0' : '1'} /><button className="btn-ghost" style={{ minHeight: 30 }}>{c.row.original.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</button></form> },
  ];
  return <DataTable<TenantRow> columns={columns} data={rows} total={total} query={query} getRowId={(r) => r.id} storageKey="tenants"
    globalSearch={{ placeholder: 'جستجو: نام یا شناسه موسسه' }} emptyText="موسسه‌ای ثبت نشده است." />;
}
