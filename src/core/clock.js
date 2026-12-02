// Every "today" in the code comes from here so tests are predictable (spec T0.2).

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Format a Date as YYYY-MM-DD using its local calendar parts. */
export function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Today as YYYY-MM-DD, honouring ACTIONTRACK_TODAY. */
export function today(env = process.env) {
  const fixed = env.ACTIONTRACK_TODAY;
  if (fixed && ISO_DATE.test(fixed)) return fixed;
  return toIsoDate(new Date());
}

/** Current timestamp as ISO string. */
export function nowIso() {
  return new Date().toISOString();
}
