// engagement arrives as a plain number (412) or a string with a thousands
// separator ("1,204", "3,402"). Everything else / missing -> 0.

export function parseEngagement(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.trunc(raw);
  }
  if (typeof raw === 'string') {
    const digits = raw.replace(/[,\s]/g, '');
    const n = Number(digits);
    if (Number.isFinite(n)) return Math.trunc(n);
  }
  return 0;
}
