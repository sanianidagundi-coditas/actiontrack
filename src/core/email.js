// Follow-up email content (spec T2.4). Pure function, plain text.

import { isOverdue } from "./models.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const utc = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
/** "2026-11-27" -> "27 Nov" */
const dayMonth = (iso) => {
  const dt = utc(iso);
  return `${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]}`;
};
/** "2026-11-27" -> "Fri 27 Nov" */
const shortDate = (iso) => `${DAYS[utc(iso).getUTCDay()]} ${dayMonth(iso)}`;
const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** "2026-09-08-quote-portal-weekly.md" -> "Quote portal weekly" */
export function titleFromFile(file) {
  const base = file.replace(/\.md$/i, "").replace(/^\d{4}-\d{2}-\d{2}[-_ ]*/, "");
  const words = base.replace(/[-_]+/g, " ").trim();
  return words ? capitalise(words) : file;
}

const joinAnd = (parts) =>
  parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

/** "(Sales sync, 23 Nov and 30 Nov; Standup, 1 Dec)" */
function meetingsText(sources) {
  const groups = new Map();
  for (const s of sources) {
    const title = s.meetingTitle || titleFromFile(s.file);
    if (!groups.has(title)) groups.set(title, []);
    const d = dayMonth(s.meetingDate);
    if (!groups.get(title).includes(d)) groups.get(title).push(d);
  }
  return [...groups].map(([t, dates]) => `${t}, ${joinAnd(dates)}`).join("; ");
}

function dueText(item, overdue) {
  if (item.due.date) return overdue ? `was due ${shortDate(item.due.date)}` : `due ${shortDate(item.due.date)}`;
  if (item.due.unresolved) return `due "${item.due.raw}" (date unclear)`;
  return "no due date";
}

const byDue = (a, b) => (a.due.date ?? "9999") .localeCompare(b.due.date ?? "9999") || a.task.localeCompare(b.task);

/**
 * @param {{fullName: string, email: string|null}} person
 * @param {object[]} items open items of this person
 * @param {string} today YYYY-MM-DD
 * @param {string|null} to recipient
 */
export function buildFollowupEmail(person, items, today, to = person.email) {
  const overdue = items.filter((it) => isOverdue(it, today)).sort(byDue);
  const open = items.filter((it) => !isOverdue(it, today)).sort(byDue);
  const n = items.length;

  let subject = `Follow-up: ${n} open action item${n === 1 ? "" : "s"}`;
  if (overdue.length > 0) subject += ` (${overdue.length} overdue)`;

  const line = (it, isOver) => `  • ${capitalise(it.task)} — ${dueText(it, isOver)} (${meetingsText(it.sources)})`;
  const firstName = person.fullName.split(" ")[0];

  const parts = [`Hi ${firstName},`, "", "Here are the action items from recent meetings that are still open for you.", ""];
  if (overdue.length > 0) parts.push("Overdue", ...overdue.map((it) => line(it, true)), "");
  if (open.length > 0) parts.push("Open", ...open.map((it) => line(it, false)), "");
  parts.push("Reply if any of these are already done or need a new date.", "", "Thanks", "");

  return { to: to ?? null, subject, body: parts.join("\n") };
}
