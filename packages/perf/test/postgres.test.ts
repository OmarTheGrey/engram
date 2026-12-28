// Card GV59a: the world is prepared on Postgres, and on a log that is filled
// already, as card GV59b's harness will ask of it: each of its logs in a
// database of its own, seventy items and their reads there first. Then every
// command that uses nothing up is answered on it as on SQLite.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { uuidv7 } from "@engram/cli";
import { openWorkspace } from "@engram/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, postgresTarget } from "../../cli/test/postgres.ts";
import type { Entry } from "../src/entry.ts";
import { build } from "../src/inventory.ts";
import { readSources } from "../src/sources.ts";
import { DANA, itemOf, prepareWorld, type World } from "../src/world.ts";
import { clock, command } from "./world.ts";

const target = postgresTarget();
const url = "url" in target ? target.url : undefined;

/** Commands that need more than the logs: a running server, or a store that is not a folder of files. */
const elsewhere = (e: Entry) => /#(server|letta|mcp-memory)$|^cli\/guard stats/.test(e.id);
const { entries } = build(await readSources());
const commands = entries.filter(
  (e) =>
    e.surface === "cli" &&
    e.run.by === "process" &&
    e.backends.includes("postgres") &&
    !e.fresh &&
    !elsewhere(e),
);

describe.skipIf(url === undefined)(
  "the world on Postgres, on logs that hold something already",
  () => {
    let w: World;
    const dir = mkdtempSync(join(tmpdir(), "engram-perf-"));
    beforeAll(async () => {
      const places = Object.fromEntries(
        ["main", "plain", "shred", "erased"].map((log) => [log, freshDatabase(url as string, log)]),
      );
      // What a harness's loader leaves: items of dana's, and reads of them.
      const seed = openWorkspace({
        ...{ db: places.main as string, policy: "medium", root: join(dir, "seed"), owner: "dana" },
        ...{ cwd: dir, home: dir, env: {} },
        newId: () => uuidv7(),
      });
      seed.open();
      for (let i = 0; i < 70; i++)
        await seed.plane.write(DANA, itemOf(DANA, `Seeded note ${i}.`) as never, clock());
      for (let i = 0; i < 5; i++) await seed.plane.read(DANA, { text: `note ${i}`, at: clock() });
      seed.close();
      w = await prepareWorld(dir, (log) => places[log]);
    }, 180_000);
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it("has commands to run", () => expect(commands.length).toBeGreaterThan(40));

    it.each(commands.map((e) => [e.id, e] as const))("%s", async (_id, entry) => {
      const r = await command(w, entry);
      expect(r.code, `${r.err}\n${r.out.slice(0, 1500)}`).toBe(
        entry.run.by === "process" ? (entry.run.exit ?? 0) : 0,
      );
    });
  },
);
