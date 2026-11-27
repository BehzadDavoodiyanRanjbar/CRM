'use client';
import { useEffect, useMemo, useState } from 'react';
import { Table } from 'antd';
import type { TableColumnsType } from 'antd';
import { FilterFilled } from '@ant-design/icons';
import { flexRender, getCoreRowModel, useReactTable, type ColumnFiltersState, type RowSelectionState, type SortingState, type VisibilityState } from '@tanstack/react-table';
import { DEFAULT_PAGE_SIZE } from '@/lib/table-query';
import type { DataTableProps } from './types';
import { useDataTable } from './hooks/useDataTable';
import { DataTableToolbar } from './DataTableToolbar';
import { DataTablePagination } from './DataTablePagination';
import { DataTableFilter } from './DataTableFilters';
import { DataTableEmptyState, DataTableError } from './DataTableEmptyState';

/**
 * جدول استاندارد برنامه: موتور حالت = TanStack Table (حالت دستی/سمت‌سرور)، نمایش = Ant Design.
 * منطق کسب‌وکار در صفحه می‌ماند؛ این کامپوننت فقط TableQuery را از آدرس می‌خواند و تغییرها را به آدرس برمی‌گرداند.
 */
export function DataTable<T>(p: DataTableProps<T>) {
  const { query, total, data, columns } = p;
  const { pending, update, reset, refresh } = useDataTable(query, p.extraParams, p.defaultPageSize);
  const [visibility, setVisibility] = useState<VisibilityState>(() => Object.fromEntries(columns.filter((c) => c.meta.hiddenByDefault).map((c) => [String(c.id ?? ('accessorKey' in c ? c.accessorKey : '')), false])));
  const [selection, setSelection] = useState<RowSelectionState>({});
  // ستون‌های دیده‌شده در مرورگر ذخیره می‌شوند (اگر در دسترس بود)
  useEffect(() => { if (!p.storageKey) return; try { const s = localStorage.getItem('dt:' + p.storageKey); if (s) setVisibility(JSON.parse(s)); } catch { /* ignore */ } }, [p.storageKey]);
  useEffect(() => { setSelection({}); }, [data]);

  const sorting: SortingState = query.sorting;
  const columnFilters: ColumnFiltersState = query.filters.map((f) => ({ id: f.id, value: f.value }));
  const pageSize = query.pageSize || p.defaultPageSize || DEFAULT_PAGE_SIZE;

  const table = useReactTable<T>({
    data, columns: columns as never, getRowId: p.getRowId, getCoreRowModel: getCoreRowModel(),
    manualPagination: true, manualSorting: true, manualFiltering: true, enableMultiSort: !!p.multiSort,
    pageCount: Math.max(1, Math.ceil(total / pageSize)), rowCount: total,
    state: { sorting, columnFilters, globalFilter: query.globalFilter ?? '', pagination: { pageIndex: query.page - 1, pageSize }, columnVisibility: visibility, rowSelection: selection },
    onColumnVisibilityChange: (u) => setVisibility((prev) => { const n = typeof u === 'function' ? u(prev) : u; if (p.storageKey) { try { localStorage.setItem('dt:' + p.storageKey, JSON.stringify(n)); } catch { /* ignore */ } } return n; }),
    onRowSelectionChange: setSelection,
  });

  const titleOf = (id: string) => columns.find((c) => (c.id ?? ('accessorKey' in c ? String(c.accessorKey) : '')) === id)?.meta.title ?? id;
  const filterValue = (id: string) => String(query.filters.find((f) => f.id === id)?.value ?? '');
  const setFilter = (id: string, v: string) => update({ filters: [...query.filters.filter((f) => f.id !== id), ...(v ? [{ id, value: v }] : [])] });

  const antColumns: TableColumnsType<T> = table.getVisibleLeafColumns().map((col) => {
    const m = col.columnDef.meta!;
    const s = query.sorting.findIndex((x) => x.id === col.id);
    return {
      key: col.id, title: m.title, width: m.width, align: m.align === 'center' ? 'center' : m.align === 'end' ? 'end' : undefined,
      fixed: m.fixed === 'start' ? 'start' : m.fixed === 'end' ? 'end' : undefined,
      sorter: col.getCanSort() ? (p.multiSort ? { multiple: 3 - Math.max(0, s) } : true) : undefined,
      sortOrder: s >= 0 ? (query.sorting[s].desc ? 'descend' : 'ascend') : null,
      filtered: !!filterValue(col.id), filterIcon: <FilterFilled />,
      filterDropdown: m.filter ? ({ close }) => (
        <DataTableFilter type={m.filter!.type} options={m.filter!.options} value={filterValue(col.id)}
          onApply={(v) => { setFilter(col.id, v); close(); }} onClear={() => { setFilter(col.id, ''); close(); }} />) : undefined,
      render: (_: unknown, __: T, i: number) => { const cell = table.getRowModel().rows[i]?.getVisibleCells().find((c) => c.column.id === col.id); return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null; },
    };
  });

  const tags = query.filters.map((f) => {
    const m = columns.find((c) => (c.id ?? ('accessorKey' in c ? String(c.accessorKey) : '')) === f.id)?.meta;
    const raw = String(f.value);
    const label = (v: string) => m?.filter?.options?.find((o) => o.value === v)?.label ?? v;
    return { id: f.id, title: titleOf(f.id), text: raw.includes('~') ? raw.replace('~', ' تا ') : raw.split('|').map(label).join('، ') };
  });
  const selected = table.getSelectedRowModel().rows.map((r) => r.original);

  if (p.error) return <DataTableError message={p.error} onRetry={refresh} />;
  return (
    <div>
      <DataTableToolbar table={table} search={p.globalSearch} globalValue={query.globalFilter ?? ''} onSearch={(v) => update({ globalFilter: v || undefined })}
        filterTags={tags} onClearFilter={(id) => setFilter(id, '')} onResetAll={reset} loading={pending} onReload={refresh} extra={p.toolbarExtra}
        selectedCount={selected.length} bulk={p.bulkActions?.(selected, () => setSelection({}))} />
      <Table<T> rowKey={p.getRowId} columns={antColumns} dataSource={data} loading={pending} pagination={false} scroll={{ x: 'max-content' }} size="middle"
        rowSelection={p.bulkActions ? { selectedRowKeys: Object.keys(selection).filter((k) => selection[k]), onChange: (keys) => setSelection(Object.fromEntries(keys.map((k) => [String(k), true]))) } : undefined}
        sortDirections={['ascend', 'descend']}
        locale={{ emptyText: <DataTableEmptyState text={p.emptyText ?? 'موردی ثبت نشده است.'} filtered={tags.length > 0 || !!query.globalFilter} onReset={reset} /> }}
        onChange={(_pg, _f, sorter) => {
          const arr = (Array.isArray(sorter) ? sorter : [sorter]).filter((x) => x.order && x.columnKey);
          update({ sorting: arr.map((x) => ({ id: String(x.columnKey), desc: x.order === 'descend' })) }, false);
        }} />
      <DataTablePagination page={query.page} pageSize={pageSize} total={total} onChange={(page, size) => update({ page, pageSize: size }, false)} />
    </div>
  );
}
