'use client';
import { Pagination } from 'antd';
import { PAGE_SIZES } from '@/lib/table-query';

export function DataTablePagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number, size: number) => void }) {
  return (
    <Pagination style={{ marginTop: 12, justifyContent: 'center' }} current={page} pageSize={pageSize} total={total} showSizeChanger pageSizeOptions={[...PAGE_SIZES]}
      showTotal={(t, [a, b]) => `${a.toLocaleString('fa')} تا ${b.toLocaleString('fa')} از ${t.toLocaleString('fa')} مورد`}
      onChange={(p, s) => onChange(s !== pageSize ? 1 : p, s)} />
  );
}
