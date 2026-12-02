// Express app (overview SPEC.md §2). createApp() never listens, so tests can use supertest.

import fs from "node:fs/promises";
import path from "node:path";
import express from "express";
import { z } from "zod";
import { ActionTrackError, httpStatusFor, invalidInput } from "../core/errors.js";
import { today as clockToday } from "../core/clock.js";
import { ingestFolder } from "../core/services/ingestService.js";
import { getItem, listItems, markDone, STATUSES } from "../core/services/itemService.js";
import { createFollowup } from "../core/services/followupService.js";
import { createGmailDraftClient } from "../core/gmail.js";

const VERSION = "0.1.0";

class Forbidden extends Error {
  constructor(message) {
    super(message);
    this.code = "FORBIDDEN";
  }
}

/** Validate req[part] with a zod schema; the parsed value replaces req.valid[part]. */
const validate = (part, schema) => (req, _res, next) => {
  const parsed = schema.safeParse(req[part] ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return next(invalidInput(`${issue.path.join(".") || part}: ${issue.message}`));
  }
  req.valid = { ...(req.valid ?? {}), [part]: parsed.data };
  next();
};

/** The folder must be the notes root or inside it, after following symlinks. */
async function checkInsideRoot(root, folder) {
  let realRoot;
  let realFolder;
  try {
    realRoot = await fs.realpath(root);
  } catch {
    throw invalidInput("ACTIONTRACK_NOTES_ROOT does not exist.");
  }
  try {
    realFolder = await fs.realpath(path.resolve(realRoot, folder));
  } catch {
    throw invalidInput(`Folder not found: ${folder}`);
  }
  const rel = path.relative(realRoot, realFolder);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw invalidInput("Folder must be inside ACTIONTRACK_NOTES_ROOT.");
  return realFolder;
}

/**
 * @param {{config: object, store: object, env?: object, gmailClientFactory?: Function}} deps
 */
export function createApp({ config, store, env = process.env, gmailClientFactory = createGmailDraftClient }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));
  const today = () => clockToday(env);

  app.get("/api/health", async (_req, res) => {
    const data = await store.read();
    res.json({ status: "ok", version: VERSION, items: data.items.length });
  });

  app.post(
    "/api/ingest",
    validate("body", z.object({ folder: z.string().min(1) })),
    async (req, res) => {
      if (!config.notesRoot) throw new Forbidden("Ingest over HTTP is disabled. Set ACTIONTRACK_NOTES_ROOT to enable it.");
      const folder = await checkInsideRoot(config.notesRoot, req.valid.body.folder);
      const summary = await ingestFolder(folder, { store, peopleFile: config.peopleFile });
      res.json({ summary });
    },
  );

  app.get(
    "/api/items",
    validate(
      "query",
      z.object({
        owner: z.string().min(1).optional(),
        status: z.enum(STATUSES).optional(),
        dueBefore: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD").optional(),
      }),
    ),
    async (req, res) => {
      const items = await listItems(store, req.valid.query, today());
      res.json({ items, count: items.length });
    },
  );

  app.get("/api/items/:id", async (req, res) => {
    res.json({ item: await getItem(store, req.params.id, today()) });
  });

  app.post("/api/items/:id/done", async (req, res) => {
    res.json(await markDone(store, req.params.id, "api"));
  });

  app.post(
    "/api/followups",
    validate(
      "body",
      z.object({
        owner: z.string().min(1),
        dryRun: z.boolean().optional().default(false),
        to: z.string().email().nullable().optional().default(null),
      }),
    ),
    async (req, res) => {
      const { owner, dryRun, to } = req.valid.body;
      const result = await createFollowup(
        owner,
        { dryRun, to, today: today() },
        { store, peopleFile: config.peopleFile, gmailConfig: config.gmail, gmailClientFactory },
      );
      res.status(result.created ? 201 : 200).json(result);
    },
  );

  app.use((_req, _res, next) => next(new ActionTrackError("NOT_FOUND", "No such endpoint")));

  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") err = invalidInput("Request body is not valid JSON.");
    if (err.type === "entity.too.large") err = invalidInput("Request body is too large.");
    const status = err instanceof Forbidden ? 403 : httpStatusFor(err);
    const code = err.code && typeof err.code === "string" ? err.code : "INTERNAL";
    const message = status === 500 && !(err instanceof ActionTrackError) ? "Internal error" : err.message;
    const body = { error: { code, message } };
    if (err.details?.candidates) body.error.candidates = err.details.candidates;
    res.status(status).json(body);
  });

  return app;
}
