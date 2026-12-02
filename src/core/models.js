// Data model, stable IDs and the overdue rule (spec T1.1).

import crypto from "node:crypto";
import { z } from "zod";

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const OwnerSchema = z.object({
  key: z.string().min(1),
  name: z.string().nullable(),
  email: z.string().nullable(),
  raw: z.string().nullable(),
  ambiguous: z.boolean(),
  candidates: z.array(z.string()),
});

export const SourceSchema = z.object({
  file: z.string(),
  meetingDate: IsoDate,
  meetingTitle: z.string().nullable().optional(),
  line: z.number().int().positive(),
});

export const ActionItemSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{8,12}$/),
  owner: OwnerSchema,
  task: z.string().min(1),
  taskKey: z.string().min(1),
  due: z.object({
    date: IsoDate.nullable(),
    raw: z.string().nullable(),
    unresolved: z.boolean(),
    // Meeting date of the source that set the due date; the most recent meeting wins (D5).
    fromMeeting: IsoDate.nullable().optional(),
  }),
  status: z.enum(["open", "done"]),
  doneAt: z.string().nullable(),
  doneBy: z.enum(["note", "cli", "api"]).nullable(),
  sources: z.array(SourceSchema).min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const PersonSchema = z.object({
  key: z.string(),
  fullName: z.string(),
  firstName: z.string(),
  email: z.string().nullable(),
  aliases: z.array(z.string()),
});

export function normaliseName(name) {
  return name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Person key: the normalised full name. Not the email: the real notes carry no emails, and
 * emails added later through people.json must not change the key (and so every item ID).
 */
export function personKey({ fullName }) {
  return normaliseName(fullName);
}

/** Stable item ID: first `length` hex chars of sha256(ownerKey + "\n" + taskKey). */
export function itemId(ownerKey, taskKey, length = 8) {
  return crypto.createHash("sha256").update(`${ownerKey}\n${taskKey}`).digest("hex").slice(0, length);
}

/** Overdue is never stored; it is worked out at read time. */
export function isOverdue(item, today) {
  return item.status === "open" && item.due.date !== null && item.due.date < today;
}

export const UNASSIGNED = Object.freeze({
  key: "unassigned",
  name: null,
  email: null,
  raw: null,
  ambiguous: false,
  candidates: [],
});
