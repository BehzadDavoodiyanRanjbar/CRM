'use client';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { TableQuery } from '@/lib/table-query';
import type { ReportColumn } from '@/lib/dal/reports';
import { cellText } from '@/lib/report-format';

type Row = Record<string, string | number | null> & { _i: number };

export function ReportDataTable({ columns, rows, total, query, extraParams }: { columns: ReportColumn[]; rows: Row[]; total: number; query: TableQuery; extraParams: Record<string, string | undefined> }) {
  const cols: DataTableColumn<Row>[] = columns.map((c, i) => ({
    id: c.key, accessorKey: c.key,
    meta: { title: c.label, align: c.kind === 'text' ? undefined : 'end', fixed: i === 0 ? 'start' : undefined, filter: c.kind === 'text' ? { type: 'text' } : undefined },
    cell: (x) => cellText(c, x.row.original[c.key]),
  }));
  return <DataTable<Row> columns={cols} data={rows} total={total} query={query} getRowId={(r) => String(r._i)} extraParams={extraParams} defaultPageSize={50}
    emptyText="داده‌ای برای نمایش وجود ندارد." />;
}
