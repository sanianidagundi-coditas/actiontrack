// Ingest a folder of meeting notes (spec T2.1).

import fs from "node:fs/promises";
import path from "node:path";
import { parseNote } from "../parser.js";
import { resolveDue } from "../dates.js";
import { buildDirectory, loadPeopleFile, mergePeople, parseAttendee, resolveOwner } from "../people.js";
import { mergeIntoStore } from "../dedupe.js";
import { invalidInput } from "../errors.js";
import { nowIso } from "../clock.js";

export const MAX_NOTE_BYTES = 5 * 1024 * 1024;

/** Decode file bytes; UTF-16 with a BOM is supported, anything else is read as UTF-8. */
function decode(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString("utf16le");
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    swapped.swap16();
    return swapped.toString("utf16le");
  }
  return buf.toString("utf8");
}

function readError(e) {
  if (e.code === "EACCES" || e.code === "EPERM") return "permission denied";
  return `could not read file: ${e.code ?? e.message}`;
}

/**
 * @param {string} folder
 * @param {{store: object, peopleFile?: string, now?: string}} deps
 */
export async function ingestFolder(folder, { store, peopleFile, now = nowIso() }) {
  if (!folder || typeof folder !== "string") throw invalidInput("A folder path is required.");
  const abs = path.resolve(folder);
  let stat;
  try {
    stat = await fs.stat(abs);
  } catch {
    throw invalidInput(`Folder not found: ${abs}`);
  }
  if (!stat.isDirectory()) throw invalidInput(`Not a folder: ${abs}`);

  const entries = await fs.readdir(abs, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile() && /\.md$/i.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  const summary = {
    folder: abs,
    filesProcessed: 0,
    itemsFound: 0,
    itemsAdded: 0,
    itemsMerged: 0,
    itemsUnchanged: 0,
    unassigned: 0,
    ambiguousOwners: 0,
    unknownOwners: 0,
    unresolvedDueDates: 0,
    skipped: [],
    warnings: [],
  };
  if (files.length === 0) summary.warnings.push("no .md files found");

  // 1. Read and parse every note.
  const notes = [];
  for (const name of files) {
    const full = path.join(abs, name);
    let buf;
    try {
      const st = await fs.stat(full);
      if (st.size > MAX_NOTE_BYTES) {
        summary.skipped.push({ file: name, reason: "file too large" });
        continue;
      }
      buf = await fs.readFile(full);
    } catch (e) {
      summary.skipped.push({ file: name, reason: readError(e) });
      continue;
    }
    const result = parseNote(name, decode(buf));
    if (!result.ok) {
      summary.skipped.push({ file: name, reason: result.reason });
      continue;
    }
    notes.push(result.note);
  }
  summary.filesProcessed = notes.length;

  // 2. Resolve owners and due dates. Everyone seen in this ingest is the fallback directory
  //    for notes whose attendee list does not name the owner.
  const fromFile = loadPeopleFile(peopleFile);
  const known = mergePeople(...notes.map((n) => n.attendees.map(parseAttendee)), fromFile);

  const parsedItems = [];
  for (const note of notes) {
    const dir = buildDirectory(note.attendees, fromFile, known);
    for (const a of note.actions) {
      const owner = resolveOwner(a.ownerRaw, dir);
      const due = resolveDue(a.dueRaw, note.meetingDate);
      summary.itemsFound++;
      if (owner.key === "unassigned") summary.unassigned++;
      if (owner.ambiguous) summary.ambiguousOwners++;
      if (owner.unknown) summary.unknownOwners++;
      if (due.unresolved) summary.unresolvedDueDates++;
      parsedItems.push({
        owner,
        task: a.task,
        due,
        checked: a.checked,
        source: { file: note.file, meetingDate: note.meetingDate, meetingTitle: note.title, line: a.line },
      });
    }
  }

  // 3. Merge and save in ONE store update.
  await store.update((data) => {
    const result = mergeIntoStore(data.items, parsedItems, now);
    data.items = result.items;
    data.lastIngest = { at: now, folder: abs };
    summary.itemsAdded = result.added;
    summary.itemsMerged = result.merged;
    summary.itemsUnchanged = result.unchanged;
  });

  return summary;
}
