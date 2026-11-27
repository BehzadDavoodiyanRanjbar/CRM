export const nf = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('fa-IR'));
