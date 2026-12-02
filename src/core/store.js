// JSON store with a lock, atomic writes and validation (spec T1.2).

import fs from "node:fs/promises";
import path from "node:path";
import lockfile from "proper-lockfile";
import { z } from "zod";
import { ActionItemSchema } from "./models.js";
import { storeError } from "./errors.js";

export const STORE_VERSION = 1;

const StoreSchema = z.object({
  version: z.number().int(),
  items: z.array(ActionItemSchema),
  lastIngest: z.object({ at: z.string(), folder: z.string() }).nullable(),
});

// Upgrades from older versions, keyed by the version they upgrade FROM. Empty in v1.
const migrations = {};

const emptyStore = () => ({ version: STORE_VERSION, items: [], lastIngest: null });

function describeIssue(issue) {
  const where = issue.path.reduce(
    (acc, p) => (typeof p === "number" ? `${acc}[${p}]` : acc ? `${acc}.${p}` : String(p)),
    "",
  );
  return `${where || "(root)"}: ${issue.message}`;
}

export async function openStore({ home }) {
  const file = path.join(home, "store.json");
  const tmp = `${file}.tmp`;

  try {
    await fs.mkdir(home, { recursive: true });
  } catch (e) {
    throw storeError(`Cannot create data folder ${home}: ${e.message}`);
  }

  async function exists() {
    try {
      await fs.access(file);
      return true;
    } catch {
      return false;
    }
  }

  async function writeAtomic(data) {
    const json = `${JSON.stringify(data, null, 2)}\n`;
    let fh;
    try {
      fh = await fs.open(tmp, "w");
      await fh.writeFile(json, "utf8");
      await fh.sync();
    } catch (e) {
      throw storeError(`Cannot write ${tmp}: ${e.message}`);
    } finally {
      await fh?.close();
    }
    try {
      await fs.rename(tmp, file);
    } catch (e) {
      throw storeError(`Cannot replace ${file}: ${e.message}`);
    }
  }

  if (!(await exists())) await writeAtomic(emptyStore());

  async function read() {
    let text;
    try {
      text = await fs.readFile(file, "utf8");
    } catch (e) {
      throw storeError(`Cannot read ${file}: ${e.message}`);
    }
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      throw storeError(`${file} is corrupt: ${e.message}`);
    }
    if (typeof json?.version === "number" && json.version > STORE_VERSION) {
      throw storeError(`${file} was written by a newer version of actiontrack`);
    }
    while (typeof json?.version === "number" && json.version < STORE_VERSION) {
      const migrate = migrations[json.version];
      if (!migrate) throw storeError(`${file} has unsupported version ${json.version}`);
      json = migrate(json);
    }
    const parsed = StoreSchema.safeParse(json);
    if (!parsed.success) {
      throw storeError(`${file} is corrupt: ${describeIssue(parsed.error.issues[0])}`);
    }
    return parsed.data;
  }

  /**
   * Lock -> read -> mutate -> validate -> atomic write -> unlock.
   * The callback may change `data` in place or return { data, result }.
   */
  async function update(fn) {
    let release;
    try {
      release = await lockfile.lock(file, {
        stale: 10_000,
        retries: { retries: 5, minTimeout: 100, maxTimeout: 100 },
        realpath: false,
      });
    } catch (e) {
      if (e.code === "ELOCKED") throw storeError("Store is busy; try again.");
      throw storeError(`Cannot lock ${file}: ${e.message}`);
    }
    try {
      const data = await read();
      const result = await fn(data);
      const parsed = StoreSchema.safeParse(data);
      if (!parsed.success) {
        throw storeError(`Refusing to save an invalid store: ${describeIssue(parsed.error.issues[0])}`);
      }
      await writeAtomic(parsed.data);
      return result;
    } finally {
      await release().catch(() => {});
    }
  }

  return { file, read, update };
}
