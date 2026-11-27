'use server';
import { redirect } from 'next/navigation';
import { act } from '@/lib/session';
import { createReconRun, deleteReconRun } from '@/lib/dal/recon';
import { DATASETS, type Dataset } from '@/lib/recon/types';

const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

export async function createReconAction(fd: FormData) {
  const pid = s(fd, 'projectId'); const here = `/projects/${encodeURIComponent(pid)}/reconcile`;
  const files: { dataset: Dataset; name: string; bytes: Buffer }[] = [];
  for (const d of DATASETS) { const f = fd.get(`file_${d}`); if (f instanceof File && f.size > 0) files.push({ dataset: d, name: f.name, bytes: Buffer.from(await f.arrayBuffer()) }); }
  const r = await act(here, async (c) => await createReconRun(c, pid, { title: s(fd, 'title'), year: s(fd, 'year'), quarter: s(fd, 'quarter'), toleranceRial: s(fd, 'toleranceRial'), dateDays: s(fd, 'dateDays') }, files));
  redirect(`${here}/${r.id}`);
}
export async function deleteReconAction(fd: FormData) {
  const pid = s(fd, 'projectId');
  await act(`/projects/${encodeURIComponent(pid)}/reconcile`, async (c) => await deleteReconRun(c, pid, s(fd, 'id')), 'مغایرت‌گیری حذف شد');
}
