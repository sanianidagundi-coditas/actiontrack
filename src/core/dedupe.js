// De-duplication and merge (spec T1.6). Pure: returns new data, never touches the store.

import { itemId } from "./models.js";

/**
 * Normalise task text for matching. Articles are dropped because the real notes repeat items
 * as "send revised quote to Acme" and "send the revised quote to Acme".
 */
export function taskKey(task) {
  const base = task
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}\p{M}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:please|to)\s+/, "");
  const withoutArticles = base.replace(/\b(?:the|a|an)\b/g, " ").replace(/\s+/g, " ").trim();
  // A task that is nothing but articles ("a") keeps its words rather than becoming empty.
  return withoutArticles || base;
}

const sourceKey = (s) => `${s.file}\n${s.line}`;
const sortSources = (sources) =>
  [...sources].sort(
    (a, b) => a.meetingDate.localeCompare(b.meetingDate) || a.file.localeCompare(b.file) || a.line - b.line,
  );

/** Pick an ID that is not already used by a *different* item. */
function allocateId(byId, ownerKey, tKey) {
  for (const len of [8, 12]) {
    const id = itemId(ownerKey, tKey, len);
    const existing = byId.get(id);
    if (!existing || (existing.owner.key === ownerKey && existing.taskKey === tKey)) return id;
  }
  throw new Error(`ID collision for "${tKey}"`);
}

/**
 * @param {object[]} storeItems  items currently in the store
 * @param {object[]} parsedItems [{ owner, task, due, checked, source }]
 * @param {string} now ISO timestamp
 * @returns {{items: object[], added: number, merged: number, unchanged: number}}
 */
export function mergeIntoStore(storeItems, parsedItems, now) {
  const items = storeItems.map((it) => structuredClone(it));
  const byId = new Map(items.map((it) => [it.id, it]));
  const before = new Map(items.map((it) => [it.id, JSON.stringify(it)]));
  let added = 0;
  let merged = 0; // action lines that matched an existing item and changed it
  let unchanged = 0; // action lines that matched an existing item and changed nothing

  const ordered = [...parsedItems].sort(
    (a, b) =>
      a.source.meetingDate.localeCompare(b.source.meetingDate) ||
      a.source.file.localeCompare(b.source.file) ||
      a.source.line - b.source.line ||
      a.owner.key.localeCompare(b.owner.key),
  );

  for (const p of ordered) {
    const tKey = taskKey(p.task);
    if (!tKey) continue;
    const id = allocateId(byId, p.owner.key, tKey);
    const dueFromNote = p.due.raw !== null;
    let item = byId.get(id);

    if (!item) {
      item = {
        id,
        owner: stripInternal(p.owner),
        task: p.task,
        taskKey: tKey,
        due: { ...p.due, fromMeeting: dueFromNote ? p.source.meetingDate : null },
        status: p.checked ? "done" : "open",
        doneAt: p.checked ? now : null,
        doneBy: p.checked ? "note" : null,
        sources: [p.source],
        createdAt: now,
        updatedAt: now,
      };
      byId.set(id, item);
      items.push(item);
      added++;
      continue;
    }

    const snapshot = JSON.stringify(item);
    const latestSeen = item.sources.reduce((max, s) => (s.meetingDate > max ? s.meetingDate : max), "");

    // Wording and owner details from the most recent meeting.
    if (p.source.meetingDate >= latestSeen) {
      item.task = p.task;
      item.owner = { ...stripInternal(p.owner), email: p.owner.email ?? item.owner.email };
    }

    if (!item.sources.some((s) => sourceKey(s) === sourceKey(p.source))) {
      item.sources = sortSources([...item.sources, p.source]);
    }

    // Due date from the latest meeting that gave one (D5); a note without one never clears it.
    if (dueFromNote && (item.due.fromMeeting == null || p.source.meetingDate >= item.due.fromMeeting)) {
      item.due = { ...p.due, fromMeeting: p.source.meetingDate };
    }

    // open -> done when the note ticks it; done never goes back to open (FR-3.3).
    if (p.checked && item.status === "open") {
      item.status = "done";
      item.doneAt = now;
      item.doneBy = "note";
    }

    if (JSON.stringify(item) === snapshot) unchanged++;
    else merged++;
  }

  // updatedAt only moves for stored items whose content really changed (idempotent re-ingest).
  for (const [id, json] of before) {
    const item = byId.get(id);
    if (JSON.stringify(item) !== json) item.updatedAt = now;
  }

  return { items, added, merged, unchanged };
}

function stripInternal(owner) {
  const { unknown: _unknown, ...rest } = owner;
  return rest;
}
