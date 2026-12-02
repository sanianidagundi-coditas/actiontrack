import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const FIXTURE_NOTES = path.join(ROOT, "tests", "fixtures", "notes");
export const FIXTURE_PEOPLE = path.join(ROOT, "tests", "fixtures", "people.json");
export const REAL_NOTES = path.join(ROOT, "notes");
export const TODAY = "2026-12-02";
export const NOW = "2026-12-02T09:00:00.000Z";

/** A fresh temporary folder; call cleanup() when done. */
export async function tempDir(prefix = "actiontrack-") {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  // Windows can briefly refuse to delete a folder that was just written to; retry.
  return { dir, cleanup: () => fs.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
}

/** Copy a notes folder so tests never change the fixtures. */
export async function copyNotes(src = FIXTURE_NOTES) {
  const t = await tempDir("actiontrack-notes-");
  await fs.cp(src, t.dir, { recursive: true });
  return t;
}
