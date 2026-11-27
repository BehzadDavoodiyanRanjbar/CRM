import '@/components/auth.css';
import { BRAND } from '@/lib/brand';
import { getDb } from '@/db';
import { DalError } from '@/lib/dal/core';
import { publicLinkInfo } from '@/lib/dal/fin-statements';
import { FinUploadForm } from '@/components/fin-upload-form';
import { publicUploadAction } from '../../upload-actions';

export default async function PublicUpload({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { token } = await params; const sp = await searchParams;
  let info: Awaited<ReturnType<typeof publicLinkInfo>> | null = null; let bad = '';
  try { info = (await publicLinkInfo(getDb(), token)); } catch (e) { if (e instanceof DalError) bad = e.message; else throw e; }
  return (
    <div className="au">
      <div className="card w-full max-w-2xl space-y-4 shadow-xl">
        <div className="mx-auto w-fit rounded-xl bg-[#0e2347] px-4 py-2"><img src="/logo-white.png" alt={BRAND.company} width={88} height={58} /></div>
        {!info && !sp.ok ? <p className="text-center text-slate-700">{bad || 'این لینک معتبر نیست.'}<br /><span className="text-sm text-slate-500">برای دریافت لینک تازه با موسسه تماس بگیرید.</span></p> : <>
          <h1 className="text-xl font-bold text-brand text-center">ارسال صورت مالی</h1>
          {info && <p className="text-sm text-slate-600 text-center">{info.firm} — {info.customer} — {info.project}</p>}
          {sp.ok && <div className="rounded-lg bg-green-50 border border-green-300 text-green-800 text-sm p-3 text-center">{sp.ok}</div>}
          {sp.err && <div role="alert" className="rounded-lg bg-red-50 border border-red-300 text-red-800 text-sm p-3 text-center">{sp.err}</div>}
          {info && <FinUploadForm action={publicUploadAction} back="" extra={{ token }} captcha />}</>}
      </div>
    </div>
  );
}
