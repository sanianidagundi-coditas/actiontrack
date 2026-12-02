// Meeting note parser (spec T1.3). Pure: takes text, never reads files, never throws.

import matter from "gray-matter";
import { parseMeetingDate, isResolvable } from "./dates.js";

const ACTION_RE = /^\s*[-*+]\s+\[( |x|X)\]\s+(.+?)\s*$/;
const DATE_LINE_RE = /^\s*\*{0,2}date\*{0,2}\s*:\s*\*{0,2}\s*(.+?)\s*$/i;
const ATTENDEES_LINE_RE = /^\s*\*{0,2}attendees\*{0,2}\s*:\s*\*{0,2}\s*(.*?)\s*$/i;
const TITLE_RE = /^#\s+(?:meeting\s*:\s*)?(.+?)\s*$/i;
const FENCE_RE = /^\s*(```|~~~)/;
// A name word starts with a capital letter, or with a letter from a script that has no case
// (\p{Lo}, e.g. Devanagari). \p{M} covers combining marks such as Devanagari vowel signs.
const OWNER_WORD_RE = /^[\p{Lu}\p{Lo}][\p{L}\p{M}'’-]*\.?$/u;
const HANDLE_RE = /^@[\p{L}\p{M}\d._-]+$/u;

/** One name: 1–3 capitalised words ("Priya", "Priya N.", "Priya Shah") or an @handle. */
function isOwnerName(s) {
  if (HANDLE_RE.test(s)) return true;
  const words = s.split(/\s+/);
  return words.length >= 1 && words.length <= 3 && words.every((w) => OWNER_WORD_RE.test(w));
}

/**
 * Split "<Owner> to <task>" into owners and task.
 * Supports "@anita: task", "Anita & Rahul to ...", "Lena (with Priya) to ...".
 * @returns {{owners: string[], rest: string}}
 */
export function splitOwner(text) {
  const handle = /^(@[\p{L}\p{M}\d._-]+)\s*:\s*(?:to\s+)?(.+)$/iu.exec(text);
  if (handle) return { owners: [handle[1]], rest: handle[2] };

  const m = /^(.+?)\s*:?\s+(?:to|will|should)\s+(.+)$/i.exec(text);
  if (m) {
    const ownerPart = m[1].replace(/\s*\([^)]*\)\s*/g, " ").trim();
    const names = ownerPart.split(/\s*(?:&|\+|,|\band\b)\s*/).filter(Boolean);
    if (names.length > 0 && names.every(isOwnerName)) return { owners: names, rest: m[2] };
  }
  return { owners: [], rest: text };
}

const cleanTask = (s) => s.replace(/[\s,;:—–-]+$/u, "").replace(/\.+$/, "").trim();

/**
 * Cut a trailing due phrase off the task text.
 * "by" and "due" always mark a due date. "on" and "before" only do when the phrase is a
 * real date, so "work on the API" or "before cutover" stay part of the task.
 */
export function splitDue(task, meetingDate) {
  const m = /^(.*\S)\s+(by|due|before|on)\s+(.+?)[.\s]*$/i.exec(task);
  if (!m) return { task: cleanTask(task), dueRaw: null };
  const keyword = m[2].toLowerCase();
  const phrase = m[3].trim();
  if ((keyword === "on" || keyword === "before") && !isResolvable(phrase, meetingDate)) {
    return { task: cleanTask(task), dueRaw: null };
  }
  return { task: cleanTask(m[1]), dueRaw: phrase };
}

function splitAttendees(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === "string") return value.split(",").map((v) => v.trim()).filter(Boolean);
  return [];
}

/**
 * @param {string} fileName
 * @param {string} text
 * @returns {{ok: true, note: object} | {ok: false, reason: string}}
 */
export function parseNote(fileName, text) {
  try {
    return parseNoteUnsafe(fileName, text);
  } catch (e) {
    return { ok: false, reason: `could not parse: ${e.message}` };
  }
}

function parseNoteUnsafe(fileName, text) {
  if (typeof text !== "string") return { ok: false, reason: "file is not text" };
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (clean.trim() === "") return { ok: false, reason: "file is empty" };
  if (clean.includes("\u0000")) return { ok: false, reason: "file is not text" };

  // Front matter only counts when the file starts with "---".
  let data = {};
  let frontMatterLines = 0;
  if (/^---\s*\n/.test(clean)) {
    let parsed;
    try {
      parsed = matter(clean);
    } catch (e) {
      return { ok: false, reason: `invalid front matter: ${e.reason ?? e.message.split("\n")[0]}` };
    }
    data = parsed.data ?? {};
    const end = clean.indexOf("\n---", 3);
    frontMatterLines = end === -1 ? 0 : clean.slice(0, end + 4).split("\n").length;
  }

  const lines = clean.split("\n");
  const body = lines.slice(frontMatterLines);

  // Title
  let title = typeof data.title === "string" ? data.title.trim() : null;
  if (!title) {
    const h = body.map((l) => TITLE_RE.exec(l)).find(Boolean);
    title = h ? h[1] : null;
  }

  // Meeting date
  let dateValue = data.date ?? null;
  if (dateValue === null) {
    const line = body.map((l) => DATE_LINE_RE.exec(l)).find(Boolean);
    dateValue = line ? line[1] : null;
  }
  if (dateValue === null || dateValue === "") return { ok: false, reason: "no meeting date" };
  const meetingDate = parseMeetingDate(dateValue);
  if (!meetingDate) {
    const shown = dateValue instanceof Date ? dateValue.toISOString() : String(dateValue);
    return { ok: false, reason: `meeting date '${shown}' is not a valid date` };
  }

  // Attendees (optional)
  let attendees = splitAttendees(data.attendees);
  if (attendees.length === 0) {
    const line = body.map((l) => ATTENDEES_LINE_RE.exec(l)).find(Boolean);
    if (line) attendees = splitAttendees(line[1]);
  }

  // Action lines: skip fenced code, HTML comments and block quotes.
  const actions = [];
  let inFence = false;
  let inComment = false;
  for (let i = frontMatterLines; i < lines.length; i++) {
    let line = lines[i];
    if (inComment) {
      const close = line.indexOf("-->");
      if (close === -1) continue;
      inComment = false;
      line = line.slice(close + 3);
    }
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    line = line.replace(/<!--.*?-->/g, "");
    const open = line.indexOf("<!--");
    if (open !== -1) {
      inComment = true;
      line = line.slice(0, open);
    }
    const m = ACTION_RE.exec(line);
    if (!m) continue;

    const checked = m[1] !== " ";
    const { owners, rest } = splitOwner(m[2]);
    const { task, dueRaw } = splitDue(rest, meetingDate);
    if (!task) continue;
    const ownerList = owners.length > 0 ? owners : [null];
    for (const ownerRaw of ownerList) {
      actions.push({ line: i + 1, checked, ownerRaw, task, dueRaw });
    }
  }

  return { ok: true, note: { file: fileName, title, meetingDate, attendees, actions } };
}
