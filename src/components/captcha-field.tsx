'use client';
import { useState } from 'react';

/** Image captcha: the picture comes from /api/captcha (answer stays on the server); the user types the 5 digits. */
export function CaptchaField() {
  const [n, setN] = useState(0);
  return (
    <div>
      <label className="lbl" htmlFor="captcha">کد امنیتی (ارقام تصویر را وارد کنید)</label>
      <div className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/captcha?n=${n}`} alt="کد امنیتی" width={190} height={64} className="rounded-lg border border-slate-300 bg-white" />
        <button type="button" className="btn-ghost" onClick={() => setN((v) => v + 1)} aria-label="تصویر جدید">↻</button>
      </div>
      <input id="captcha" name="captcha" className="inp mt-2" dir="ltr" inputMode="numeric" autoComplete="off" maxLength={8} required />
    </div>
  );
}
