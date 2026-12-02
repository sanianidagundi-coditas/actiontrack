// Follow-up drafts for one owner (specs T2.4, T2.5).

import { ActionTrackError, invalidInput, notFound } from "../errors.js";
import { normaliseName } from "../models.js";
import { loadPeopleFile } from "../people.js";
import { buildFollowupEmail } from "../email.js";
import { createGmailDraftClient } from "../gmail.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Everyone who owns an item (not ambiguous, not unassigned), plus people.json. */
function collectPeople(items, fromFile) {
  const byKey = new Map();
  for (const it of items) {
    const o = it.owner;
    if (o.key === "unassigned" || o.ambiguous || !o.name) continue;
    if (!byKey.has(o.key)) byKey.set(o.key, { key: o.key, fullName: o.name, email: o.email ?? null });
  }
  for (const p of fromFile) {
    const existing = byKey.get(p.key);
    if (existing) existing.email = p.email ?? existing.email;
    else byKey.set(p.key, { key: p.key, fullName: p.fullName, email: p.email });
  }
  return [...byKey.values()];
}

/** Resolve an owner query to exactly one person. */
export function findPerson(query, people) {
  const q = normaliseName(String(query ?? ""));
  if (!q) throw invalidInput("An owner name is required.");
  if (q === "unassigned") throw invalidInput("Unassigned items have no one to email.");

  let hits = people.filter((p) => p.key === q || normaliseName(p.fullName) === q || (p.email ?? "") === q);
  if (hits.length === 0) {
    const initial = /^(\S+)\s+(\p{L})\.?$/u.exec(q);
    hits = people.filter((p) => {
      const parts = normaliseName(p.fullName).split(" ");
      if (initial) return parts[0] === initial[1] && parts.length > 1 && parts[parts.length - 1].startsWith(initial[2]);
      return parts[0] === q;
    });
  }
  if (hits.length === 1) return hits[0];
  if (hits.length === 0) throw notFound(`No owner matching '${query}'`);
  const list = hits.map((p) => (p.email ? `${p.fullName} <${p.email}>` : p.fullName)).join(", ");
  throw new ActionTrackError(
    "AMBIGUOUS_OWNER",
    `"${query}" matches ${list}. Use the full name or email.`,
    { candidates: hits.map((p) => ({ name: p.fullName, email: p.email })) },
  );
}

/**
 * @param {string} ownerQuery
 * @param {{dryRun?: boolean, to?: string|null, today: string}} opts
 * @param {{store: object, peopleFile?: string, gmailConfig?: object, gmailClientFactory?: Function}} deps
 */
export async function createFollowup(ownerQuery, opts, deps) {
  const { dryRun = false, to = null, today } = opts;
  const { store, peopleFile, gmailConfig, gmailClientFactory = createGmailDraftClient } = deps;

  if (to !== null && to !== undefined && !EMAIL_RE.test(to)) throw invalidInput(`'${to}' is not a valid email address.`);

  const data = await store.read();
  const person = findPerson(ownerQuery, collectPeople(data.items, loadPeopleFile(peopleFile)));

  const items = data.items.filter((it) => it.status === "open" && it.owner.key === person.key);
  const excluded = data.items.filter(
    (it) => it.status === "open" && it.owner.ambiguous && it.owner.candidates.includes(person.key),
  );

  const base = { person, items, excluded };
  if (items.length === 0) return { ...base, created: false, reason: "no open items", draft: null };

  const recipient = to ?? person.email ?? null;
  if (!recipient && !dryRun) {
    throw invalidInput(`No email address for ${person.fullName}. Add it to people.json or pass --to.`);
  }
  const draft = buildFollowupEmail(person, items, today, recipient);
  if (dryRun) return { ...base, draft, created: false };

  const client = await gmailClientFactory(gmailConfig ?? {});
  try {
    const { draftId, link } = await client.createDraft(draft);
    return { ...base, draft, created: true, draftId, link };
  } finally {
    await client.close();
  }
}
