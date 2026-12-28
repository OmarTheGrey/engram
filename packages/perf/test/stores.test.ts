// Card GV59a: which commands and routes are refused in a workspace with no
// store is as the inventory says (../src/spec/stores.ts), each run with none:
// what is not refused is measured with no store too.
import { uuidv7 } from "@engram/cli";
import { createApp, openWorkspace } from "@engram/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Entry } from "../src/entry.ts";
import { build } from "../src/inventory.ts";
import { readSources } from "../src/sources.ts";
import { fill, LOGS } from "../src/world.ts";
import { asker, clock, command, removeWorlds, worlds } from "./world.ts";

const { entries } = build(await readSources());
const of = (surface: Entry["surface"], by: Entry["run"]["by"]) =>
  entries.filter((e) => e.surface === surface && e.run.by === by).map((e) => [e.id, e] as const);
const a = asker();
const { on, start } = worlds();
beforeAll(start, 120_000);
afterAll(async () => {
  await a.close();
  await removeWorlds();
});

describe("which commands and routes are refused with no store is as the inventory says", () => {
  const over = (e: Entry) =>
    e.stores.includes("files") && !JSON.stringify(e.run).includes("$server");
  it.each(of("cli", "process").filter(([, e]) => over(e)))("%s", async (_id, entry) => {
    if (entry.run.by !== "process") return;
    const w = await on(entry);
    const argv = [...entry.run.argv];
    argv.splice(argv.indexOf("--root"), 2);
    const without = { ...entry, run: { ...entry.run, argv } };
    const r = await command(w, without, await a.values(w, without));
    expect(r.code === (entry.run.exit ?? 0), r.err).toBe(entry.stores.includes("none"));
    if (!entry.stores.includes("none"))
      expect(`${r.err}${r.out}`).toMatch(/needs --root|no store is open|: unchecked/);
  });
  it.each(of("http", "request").filter(([, e]) => over(e) && e.name.includes(" /")))(
    "%s",
    async (_id, entry) => {
      if (entry.run.by !== "request") return;
      const w = await on(entry);
      const { root: _root, ...log } = fill(LOGS[entry.log], w.values);
      const workspace = openWorkspace({
        ...{ ...log, cwd: w.dir, home: String(w.values.home), env: w.env },
        ...{
          newId: () => uuidv7(),
          audienceKeys: String(w.values.keys),
          governance: { now: clock },
        },
      });
      workspace.open();
      try {
        const app = createApp(workspace, { port: 7313, now: clock });
        const { method, path, body, status } = fill(entry.run, w.values);
        const r = await app.fetch(
          new Request(`http://127.0.0.1:7313${path}`, {
            method,
            headers: { host: "127.0.0.1:7313", "content-type": "application/json" },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          }),
        );
        const said = await r.text();
        // An act on several says of each what became of it, and answers.
        const refused = r.status === 503 || /no store is open/.test(said);
        expect(refused, said.slice(0, 500)).toBe(!entry.stores.includes("none"));
        if (!refused) expect(r.status, said.slice(0, 500)).toBe(status ?? 200);
      } finally {
        // One left open keeps the world's files, and every test after waits for them.
        workspace.close();
      }
    },
  );
});
