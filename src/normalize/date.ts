// published_at arrives in several shapes:
//   "2026-08-10T08:15:00Z"        ISO with Z
//   "2026-08-11T14:02:33+08:00"   ISO with offset
//   "2026-08-10 08:20:00"         naive (no timezone)  -> assumed UTC
//   1786435200                    unix epoch SECONDS
//   "11/08/2026"                  DD/MM/YYYY (Malaysian convention)
//   null                          genuinely missing    -> null
//
// Assumption worth defending: naive datetimes are treated as UTC. It keeps
// parsing deterministic; a real system would confirm the pipeline's timezone.

export function parsePublishedAt(raw: unknown): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;

  // Unix epoch seconds.
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return new Date(raw * 1000);
  }

  if (typeof raw !== 'string') return null;
  const s = raw.trim();

  // DD/MM/YYYY (day-first, not month-first).
  const dmy = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return safeDate(`${yyyy}-${mm}-${dd}T00:00:00Z`);
  }

  // "YYYY-MM-DD HH:MM:SS" with a space and no timezone -> treat as UTC.
  const naive = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/);
  if (naive) {
    return safeDate(`${naive[1]}T${naive[2]}Z`);
  }

  // Anything already ISO-8601 (Z or +08:00) is parsed natively.
  return safeDate(s);
}

function safeDate(s: string): Date | null {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
