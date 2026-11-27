'use client';
export function PrintButton() {
  return <button type="button" className="btn-ghost print:hidden" onClick={() => window.print()}>چاپ / ذخیره PDF</button>;
}
