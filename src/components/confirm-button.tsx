'use client';
/** Submit button that asks for confirmation first (used before deleting). */
export function ConfirmButton({ msg, children, className = 'btn-danger' }: { msg: string; children: React.ReactNode; className?: string }) {
  return <button className={className} onClick={(e) => { if (!window.confirm(msg)) e.preventDefault(); }}>{children}</button>;
}
