// Meeting-date parsing and due-date resolution (spec T1.4).
// All dates are plain calendar dates (YYYY-MM-DD). Arithmetic is done in UTC so the
// result never depends on the machine's time zone.

import { createRequire } from "node:module";

// chrono-node is only the fallback for written dates and is slow to load, so it is loaded
// on first use (English locale only) instead of on every CLI start.
const require = createRequire(import.meta.url);
let chronoEn;
const chrono = () => (chronoEn ??= require("chrono-node/en"));

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5,
  jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

// 0 = Monday ... 6 = Sunday
const WEEKDAYS = {
  mon: 0, monday: 0, tue: 1, tues: 1, tuesday: 1, wed: 2, weds: 2, wednesday: 2,
  thu: 3, thur: 3, thurs: 3, thursday: 3, fri: 4, friday: 4, sat: 5, saturday: 5,
  sun: 6, sunday: 6,
};
const WEEKDAY_RE = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join("|");

const pad = (n) => String(n).padStart(2, "0");

function makeDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

const fmt = (dt) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;

function parseIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? makeDate(+m[1], +m[2], +m[3]) : null;
}

const addDays = (dt, n) => new Date(dt.getTime() + n * 86_400_000);
const weekdayIndex = (dt) => (dt.getUTCDay() + 6) % 7; // Monday = 0
const mondayOf = (dt) => addDays(dt, -weekdayIndex(dt));

/** Is `s` a real YYYY-MM-DD calendar date? */
export function isIsoDate(s) {
  return typeof s === "string" && parseIso(s) !== null;
}

/**
 * Parse a meeting date. Accepts a Date (from YAML front matter), ISO dates, and written dates
 * with an explicit year: "9 September 2026", "Monday, 14 September 2026", "September 9, 2026".
 * Vague text ("sometime last week") returns null: a meeting date must never be guessed.
 * @returns {string|null} YYYY-MM-DD
 */
export function parseMeetingDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return fmt(makeDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()));
  }
  if (typeof value !== "string") return null;
  let s = value.trim().replace(/\s+/g, " ");
  const iso = parseIso(s);
  if (iso) return fmt(iso);

  s = s.replace(new RegExp(`^(?:${WEEKDAY_RE})\\.?,?\\s+`, "i"), "");
  let m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\.?,?\s+(\d{4})$/.exec(s);
  if (m && MONTHS[m[2].toLowerCase()]) {
    const dt = makeDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
    return dt ? fmt(dt) : null;
  }
  m = /^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) {
    const dt = makeDate(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
    return dt ? fmt(dt) : null;
  }
  return null;
}

function normalisePhrase(raw) {
  return raw
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .replace(/[.,;:!]+$/, "")
    .trim();
}

function resolveWithRules(p, meeting) {
  if (/^(?:today|eod|cob|end of (?:the )?day|end of today)$/.test(p)) return meeting;
  if (/^(?:tomorrow|eod tomorrow|tomorrow eod|end of (?:the )?day tomorrow|cob tomorrow)$/.test(p)) {
    return addDays(meeting, 1);
  }
  if (/^(?:eow|end of (?:the )?week|this week)$/.test(p)) return addDays(mondayOf(meeting), 4);
  if (/^(?:next week|end of next week|end of the next week)$/.test(p)) return addDays(mondayOf(meeting), 11);
  if (/^(?:eom|end of (?:the )?month)$/.test(p)) {
    return new Date(Date.UTC(meeting.getUTCFullYear(), meeting.getUTCMonth() + 1, 0));
  }

  let m = new RegExp(`^next (${WEEKDAY_RE})$`).exec(p);
  if (m) return addDays(mondayOf(meeting), 7 + WEEKDAYS[m[1]]);

  m = new RegExp(`^(?:this )?(${WEEKDAY_RE})$`).exec(p);
  if (m) {
    const diff = (WEEKDAYS[m[1]] - weekdayIndex(meeting) + 7) % 7 || 7;
    return addDays(meeting, diff);
  }

  const iso = parseIso(p);
  if (iso) return iso;
  if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return "invalid";
  return null;
}

function resolveWithChrono(p, meetingIso) {
  // "wed 16 sep" -> the explicit date decides; drop the weekday.
  const phrase = p.replace(new RegExp(`^(?:${WEEKDAY_RE})\\.?,?\\s+(?=\\d|[a-z]{3})`), "");
  const [y, mo, d] = meetingIso.split("-").map(Number);
  const ref = new Date(y, mo - 1, d, 12, 0, 0);
  const results = chrono().parse(phrase, ref, { forwardDate: true });
  if (results.length !== 1) return null;
  const r = results[0];
  // Only accept a parse of the whole phrase with a definite day and month.
  if (r.index !== 0 || r.text.length !== phrase.length) return null;
  if (!r.start.isCertain("day") || !r.start.isCertain("month")) return null;
  return makeDate(r.start.get("year"), r.start.get("month"), r.start.get("day"));
}

/**
 * Resolve a due-date phrase relative to the meeting date.
 * @param {string|null} dueRaw
 * @param {string} meetingDate YYYY-MM-DD
 * @returns {{date: string|null, raw: string|null, unresolved: boolean}}
 */
export function resolveDue(dueRaw, meetingDate) {
  if (dueRaw === null || dueRaw === undefined || String(dueRaw).trim() === "") {
    return { date: null, raw: null, unresolved: false };
  }
  const raw = String(dueRaw).trim();
  const meeting = parseIso(meetingDate);
  if (!meeting) return { date: null, raw, unresolved: true };

  const p = normalisePhrase(raw);
  let dt = resolveWithRules(p, meeting);
  if (dt === "invalid") dt = null;
  else if (!dt) dt = resolveWithChrono(p, meetingDate);

  return dt ? { date: fmt(dt), raw, unresolved: false } : { date: null, raw, unresolved: true };
}

/** True when the phrase resolves to a date (used by the parser for "on"/"before"). */
export function isResolvable(phrase, meetingDate) {
  return resolveDue(phrase, meetingDate).date !== null;
}
