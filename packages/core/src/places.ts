// Where Engram's own folders lie: path rules only, nothing is read or made.
// Out of ingest.ts since card GV59c, so the hook can ask it before every
// shell command an agent runs without loading the readers' rules; ingest.ts
// exports both as before.
import { basename, dirname, join } from "node:path";

/**
 * The folder in a workspace's `.engram` folder that holds every person's
 * source cache (packages/ingest/src/cache.ts), each in `personFolder(id)`;
 * the offboarding deletes the person's (packages/server/src/erase.ts).
 */
export const INGEST_FOLDER = "ingest";

/**
 * A workspace's `.engram` folder (card E8.20, finding E8.20-3; moved here
 * from packages/cli/src/secret-places.ts by card TW21 so the server's
 * erasure finds the same folder): the SQLite log's folder when that folder
 * is named `.engram`, else `<home>/.engram`; never the log's folder as such
 * (a log at `<home>/engram.db` makes no tool folder of the home). A path
 * rule only: nothing is read or made.
 */
export function workspaceDotEngram(log: string | undefined, home: string): string {
  if (log !== undefined && basename(dirname(log)) === ".engram") return dirname(log);
  return join(home, ".engram");
}
