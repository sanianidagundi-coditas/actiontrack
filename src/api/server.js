// `actiontrack serve`: the local API, bound to 127.0.0.1 only.

import { createApp } from "./app.js";
import { openStore } from "../core/store.js";

export async function startServer(config, { log = console.log } = {}) {
  const store = await openStore({ home: config.home });
  const app = createApp({ config, store });
  return new Promise((resolve, reject) => {
    const server = app.listen(config.port, "127.0.0.1", () => {
      log(`actiontrack API listening on http://127.0.0.1:${config.port}`);
      if (!config.notesRoot) log("POST /api/ingest is disabled (set ACTIONTRACK_NOTES_ROOT to enable it).");
      resolve(server);
    });
    server.on("error", reject);
  });
}
