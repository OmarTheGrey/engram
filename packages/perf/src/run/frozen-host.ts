// The frozen products' console served for the harness (card GV59b), as
// test/page.ts serves it for the tests: no command serves its folder, so this
// hands it to the server's own `listen`. Started by ./console.ts alone.
import { join } from "node:path";
import { uuidv7 } from "@engram/cli";
import { listen, openCredentials, openWorkspace } from "@engram/server";
import { DANA, REPO } from "../world.ts";

const [access, db, policy, root, keys, shredDb, shredPolicy, shredMem, log] = process.argv.slice(
  2,
) as [...[string, string, string, string, string, string, string, string, string]];
const now = () => new Date().toISOString();
const workspace = openWorkspace({
  ...(log === "shred" ? { db: shredDb, policy: shredPolicy } : { db, policy }),
  // No store beside the log when it is given none.
  ...(root === "" ? {} : { root: log === "shred" ? shredMem : root }),
  ...{ owner: "dana", cwd: process.cwd(), home: String(process.env.HOME), env: process.env },
  newId: () => uuidv7(),
  ...{ viewer: DANA, audienceKeys: keys, governance: { now } },
});
workspace.open();
const credentials = openCredentials({ keys }, (p) => p);
const server = await listen(workspace, {
  ...{ port: 0, now, ui: join(REPO, "packages/ui/dist-frozen") },
  auth:
    access === "keys" && credentials !== undefined ? { credentials } : { insecureLoopback: true },
});
process.once("SIGTERM", () => {
  void server.close().then(() => {
    workspace.close();
    process.exit(0);
  });
});
process.stdout.write(`frozen console on ${server.url}\n`);
