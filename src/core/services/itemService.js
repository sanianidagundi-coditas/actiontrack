// List, get and mark-done (specs T2.2, T2.3).

import { isOverdue, normaliseName } from "../models.js";
import { isIsoDate } from "../dates.js";
import { invalidInput, notFound } from "../errors.js";
import { nowIso } from "../clock.js";

export const STATUSES = ["open", "done", "overdue"];

const view = (item, today) => ({ ...item, overdue: isOverdue(item, today) });

/** Does an item's owner match an owner query (full name, first name, email or "unassigned")? */
export function ownerMatches(owner, query) {
  const q = normaliseName(query);
  if (q === "unassigned") return owner.key === "unassigned";
  if (owner.key === "unassigned") return false;
  const name = owner.name ? normaliseName(owner.name) : "";
  return name === q || owner.key === q || (owner.email ?? "") === q || name.split(" ")[0] === q;
}

export function validateFilters({ owner, status, dueBefore } = {}) {
  if (status !== undefined && status !== null && !STATUSES.includes(status)) {
    throw invalidInput(`--status must be one of ${STATUSES.join(", ")}`);
  }
  if (dueBefore !== undefined && dueBefore !== null && !isIsoDate(dueBefore)) {
    throw invalidInput("--due-before must be a date in the form YYYY-MM-DD");
  }
  if (owner !== undefined && owner !== null && String(owner).trim() === "") {
    throw invalidInput("--owner must not be empty");
  }
}

function compare(a, b) {
  if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
  const ad = a.due.date ?? "9999-99-99";
  const bd = b.due.date ?? "9999-99-99";
  if (ad !== bd) return ad < bd ? -1 : 1;
  const an = a.owner.name ?? "~";
  const bn = b.owner.name ?? "~";
  return an.localeCompare(bn) || a.id.localeCompare(b.id);
}

/**
 * @param {object} store
 * @param {{owner?: string, status?: string, dueBefore?: string}} filters
 * @param {string} today YYYY-MM-DD
 */
export async function listItems(store, filters, today) {
  validateFilters(filters);
  const { owner, status, dueBefore } = filters ?? {};
  const data = await store.read();
  return data.items
    .map((it) => view(it, today))
    .filter((it) => !owner || ownerMatches(it.owner, owner))
    .filter((it) => {
      if (!status) return true;
      if (status === "overdue") return it.overdue;
      return it.status === status;
    })
    .filter((it) => !dueBefore || (it.due.date !== null && it.due.date < dueBefore))
    .sort(compare);
}

function findOne(items, idOrPrefix) {
  const q = String(idOrPrefix ?? "").trim().toLowerCase();
  if (q.length < 4) throw invalidInput("ID must be at least 4 characters");
  const exact = items.find((it) => it.id === q);
  if (exact) return exact;
  const hits = items.filter((it) => it.id.startsWith(q));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) {
    throw invalidInput(
      `'${idOrPrefix}' matches ${hits.length} items: ${hits.map((h) => h.id).join(", ")}. Use more characters.`,
    );
  }
  throw notFound(`No item with id '${idOrPrefix}'`);
}

export async function getItem(store, idOrPrefix, today) {
  const data = await store.read();
  return view(findOne(data.items, idOrPrefix), today);
}

/**
 * @param {"cli"|"api"} by
 * @returns {{item: object, alreadyDone: boolean}}
 */
export async function markDone(store, idOrPrefix, by, now = nowIso()) {
  return store.update((data) => {
    const item = findOne(data.items, idOrPrefix);
    if (item.status === "done") return { item: structuredClone(item), alreadyDone: true };
    item.status = "done";
    item.doneAt = now;
    item.doneBy = by;
    item.updatedAt = now;
    return { item: structuredClone(item), alreadyDone: false };
  });
}
