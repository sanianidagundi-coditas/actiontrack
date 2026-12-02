// People directory and owner resolution (spec T1.5).

import fs from "node:fs";
import { z } from "zod";
import { normaliseName, personKey, UNASSIGNED } from "./models.js";
import { invalidInput } from "./errors.js";

// Owner words that do not name a person: the item is treated as unassigned (EC-2).
export const PLACEHOLDER_OWNERS = new Set([
  "everyone", "everybody", "all", "team", "the team", "tbd", "tba", "someone", "somebody",
  "anyone", "anybody", "nobody", "owner", "unassigned",
]);

const PeopleFileSchema = z.array(
  z.object({
    fullName: z.string().min(1),
    email: z.string().email().optional().nullable(),
    aliases: z.array(z.string()).optional(),
  }),
);

function makePerson(fullName, email = null, aliases = []) {
  const clean = fullName.replace(/\s+/g, " ").trim();
  return {
    key: personKey({ fullName: clean }),
    fullName: clean,
    firstName: normaliseName(clean.split(" ")[0]),
    email: email ? email.trim().toLowerCase() : null,
    aliases: aliases.map((a) => normaliseName(a.replace(/^@/, ""))),
  };
}

/** Parse "Full Name <email>", "Full Name" or "email@domain". */
export function parseAttendee(entry) {
  const s = String(entry).trim();
  let m = /^(.+?)\s*<\s*([^>\s]+@[^>\s]+)\s*>$/.exec(s);
  if (m) return makePerson(m[1], m[2]);
  m = /^([^\s@]+)@[^\s@]+$/.exec(s);
  if (m) return makePerson(m[1].replace(/[._-]+/g, " ").replace(/\b\p{Ll}/gu, (c) => c.toUpperCase()), s);
  return makePerson(s);
}

/** Load people.json; [] when the file does not exist. */
export function loadPeopleFile(path) {
  if (!path || !fs.existsSync(path)) return [];
  let json;
  try {
    json = JSON.parse(fs.readFileSync(path, "utf8"));
  } catch (e) {
    throw invalidInput(`${path} is not valid JSON: ${e.message}`);
  }
  const parsed = PeopleFileSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw invalidInput(`${path} is invalid at [${issue.path.join(".")}]: ${issue.message}`);
  }
  return parsed.data.map((p) => makePerson(p.fullName, p.email ?? null, p.aliases ?? []));
}

/** Merge person lists by key; later entries fill in missing email and aliases. */
export function mergePeople(...lists) {
  const byKey = new Map();
  for (const list of lists) {
    for (const p of list) {
      const existing = byKey.get(p.key);
      if (!existing) {
        byKey.set(p.key, { ...p, aliases: [...p.aliases] });
      } else {
        existing.email ??= p.email;
        for (const a of p.aliases) if (!existing.aliases.includes(a)) existing.aliases.push(a);
      }
    }
  }
  return [...byKey.values()];
}

/**
 * Directory for one meeting.
 * @param {string[]} attendees  raw attendee strings from the note
 * @param {object[]} peopleFromFile  people.json
 * @param {object[]} known  everyone seen in this ingest (fallback when the note has no match)
 */
export function buildDirectory(attendees, peopleFromFile = [], known = []) {
  const fileByKey = new Map(peopleFromFile.map((p) => [p.key, p]));
  const meeting = attendees.map(parseAttendee).map((p) => {
    const extra = fileByKey.get(p.key);
    return extra ? mergePeople([p], [extra])[0] : p;
  });
  return { meeting, known: mergePeople(meeting, peopleFromFile, known) };
}

const toOwner = (person, raw) => ({
  key: person.key,
  name: person.fullName,
  email: person.email,
  raw,
  ambiguous: false,
  candidates: [],
});

function ambiguousOwner(firstName, raw, people) {
  const display = firstName.charAt(0).toUpperCase() + firstName.slice(1);
  return {
    key: `ambiguous:${firstName}`,
    name: display,
    email: null,
    raw,
    ambiguous: true,
    candidates: people.map((p) => p.key).sort(),
  };
}

/** Find matches in the meeting first, then in everyone known. */
function lookup(dir, predicate) {
  const inMeeting = dir.meeting.filter(predicate);
  if (inMeeting.length > 0) return inMeeting;
  return dir.known.filter(predicate);
}

/**
 * Resolve the owner text of an action line to an Owner.
 * Rules (first match wins): unassigned/placeholder -> email/@handle -> full name -> alias ->
 * "First L." -> first name (one match = that person, several = ambiguous) -> new person.
 * @returns {object} Owner (see models.js) plus `unknown: true` for rule 6.
 */
export function resolveOwner(ownerRaw, dir) {
  if (ownerRaw === null || ownerRaw === undefined) return { ...UNASSIGNED };
  const raw = String(ownerRaw).trim();
  const isHandle = raw.startsWith("@");
  const text = normaliseName(raw.replace(/^@/, ""));
  if (PLACEHOLDER_OWNERS.has(text)) return { ...UNASSIGNED, raw };

  const one = (list) => (list.length === 1 ? list[0] : null);

  // Email or @handle (alias or local part of the email)
  let hits = lookup(dir, (p) => p.email === text || (p.email && p.email.split("@")[0] === text));
  if (isHandle) hits = hits.concat(lookup(dir, (p) => p.aliases.includes(text)));
  if (one(dedupe(hits))) return toOwner(one(dedupe(hits)), raw);

  // Full name
  hits = lookup(dir, (p) => normaliseName(p.fullName) === text);
  if (one(hits)) return toOwner(hits[0], raw);

  // Alias from people.json
  hits = lookup(dir, (p) => p.aliases.includes(text));
  if (one(hits)) return toOwner(hits[0], raw);

  // "Priya N." -> first name + initial of last name
  const initial = /^(\S+)\s+(\p{L})\.?$/u.exec(text);
  if (initial) {
    const [, first, ini] = initial;
    hits = lookup(dir, (p) => {
      const parts = normaliseName(p.fullName).split(" ");
      return parts[0] === first && parts.length > 1 && parts[parts.length - 1].startsWith(ini);
    });
    if (one(hits)) return toOwner(hits[0], raw);
    if (hits.length > 1) return ambiguousOwner(first, raw, hits);
  }

  // First name (also the handle text, e.g. "@anita")
  const first = text.split(" ")[0];
  if (!text.includes(" ") || isHandle) {
    hits = lookup(dir, (p) => p.firstName === first);
    if (one(hits)) return toOwner(hits[0], raw);
    if (hits.length > 1) return ambiguousOwner(first, raw, hits);
  }

  // Not found: a new person from the raw text, no email.
  const pretty = raw.replace(/^@/, "");
  return { ...toOwner(makePerson(pretty), raw), unknown: true };
}

function dedupe(people) {
  return [...new Map(people.map((p) => [p.key, p])).values()];
}
