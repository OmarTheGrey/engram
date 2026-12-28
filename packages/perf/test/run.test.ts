// Card GV59a: every example of the inventory is one that is answered, and
// answered rightly. Each command, hook call, route, MCP request and call in
// process runs in this process on a prepared world (./world.ts), on the
// server or session its entry names, and must give the exit code or the
// status and the answer the entry says is right (../src/judge.ts): how many
// items, which events the log gained, what it says. One that uses something
// up is asked once; any other twice, so that a harness may sample it on one
// world. The terminal's keys are ./tui-*.test.ts, the console's pages
// test/e2e/speed-list.e2e.test.ts; the Makefile's targets are not run here.
// No timing.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepareCall } from "../src/calls.ts";
import type { Entry } from "../src/entry.ts";
import { build } from "../src/inventory.ts";
import { type Got, wrong } from "../src/judge.ts";
import { readSources } from "../src/sources.ts";
import { fill, REPO } from "../src/world.ts";
import { asker, denied, gained, removeWorlds, started, worlds } from "./world.ts";

const { entries } = build(await readSources());
const by = (...kinds: Entry["run"]["by"][]) =>
  entries.filter((e) => kinds.includes(e.run.by)).map((e) => [e.id, e] as const);

const a = asker();
const { on, start } = worlds(() => a.close());
beforeAll(start, 120_000);
afterAll(async () => {
  await a.close();
  await removeWorlds();
});

/** An entry that uses nothing up is asked twice, and must be answered twice: what `fresh` says is so. */
const times = (entry: Entry) => (entry.fresh ? [1] : [1, 2]);
const say = (got: Got) => `${got.text.slice(0, 1500)}\n${JSON.stringify(got.appended)}`;

describe("every command, hook call, route and MCP request is answered as its entry says is right", () => {
  // The console's files are there once make ui has built them.
  const built = existsSync(join(REPO, "packages/ui/dist/index.html"));
  const asked = by("process", "request", "mcp");
  it.each(asked)("%s", async (id, entry) => {
    if (id.startsWith("http/serve on ") && !built) return;
    const w = await on(entry);
    for (const time of times(entry)) {
      const got = await a.ask(w, entry);
      const said = `time ${time}: ${say(got)}`;
      if (entry.run.by === "process") expect(got.code, said).toBe(entry.run.exit ?? 0);
      if (entry.run.by === "request") expect(got.code, said).toBe(entry.run.status ?? 200);
      if (entry.run.by !== "process") expect(got.refused, said).toBe(entry.refused);
      expect(wrong(entry, got), said).toBeUndefined();
    }
  });
});

describe("every call in process: the Plane, the kit, the AI SDK adapter, pi, the stores and the tasks", () => {
  it.each(by("call"))("%s", async (_id, entry) => {
    const w = await on(entry);
    const prepared = await prepareCall(entry, w, 3);
    try {
      for (const time of times(entry)) {
        await prepared.ready?.();
        const { value, appended } = await gained(w, entry, async () => {
          try {
            return { answer: await prepared.call(), thrown: false };
          } catch (e) {
            return { answer: (e as Error).message, thrown: true };
          }
        });
        const data = prepared.after === undefined ? value.answer : prepared.after();
        const got = { text: JSON.stringify(data) ?? "", data, appended };
        expect(value.thrown || denied(value.answer), say(got)).toBe(entry.refused);
        expect(wrong(entry, got), `time ${time}: ${say(got)}`).toBeUndefined();
      }
    } finally {
      await prepared.close();
    }
  });
});

describe("each server and session starts as its entry says, and stops when it is told to", () => {
  // The terminal interface needs a terminal: test/e2e/tui.e2e.test.ts starts it in one.
  it.each(by("lifecycle").filter(([id]) => !id.includes("/tui#")))("%s", async (_id, entry) => {
    if (entry.run.by !== "lifecycle") return;
    const w = await on(entry);
    await a.close();
    const { argv, flight } = entry.run;
    const served = !argv.includes("mcp") || argv.includes("--http");
    const values = await a.values(w, { ...entry, server: null });
    const running = await started(w, fill(argv, values), served ? " on http" : undefined);
    // What is in flight when it is told: sent, and not waited for.
    const sent = entries.find((e) => e.id === flight?.entry)?.run;
    const pending =
      sent?.by !== "request"
        ? []
        : Array.from({ length: flight?.requests ?? 0 }, () => {
            const { method, path, body } = fill(sent, values);
            return fetch(`${new URL(running.url).origin}${path}`, {
              method,
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }).then(
              (r) => r.text(),
              () => undefined,
            );
          });
    // One has been answered, so the rest have reached it.
    if (pending.length > 0) await Promise.race(pending);
    expect(await running.stop(), running.said()).toBe(0);
    await Promise.all(pending);
    await a.close();
  });

  it("has the entry each start is timed to, and each busy stop sends", () => {
    const ids = new Set(entries.map((e) => e.id));
    for (const e of entries) {
      if (e.run.by !== "lifecycle" || e.name.startsWith("tui")) continue;
      if (e.run.phase === "start") expect(ids, e.id).toContain(e.run.probe);
      if (e.run.flight !== undefined) expect(ids, e.id).toContain(e.run.flight.entry);
    }
  });
});
