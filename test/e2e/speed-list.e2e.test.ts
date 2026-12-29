// Card GV59a: the console's part of the inventory, in Chromium. Each page of
// both builds opens on the server its entry names and says what it reads,
// and each control is found once the entry's steps are taken, and changes
// what is drawn when it is acted on. A page that only asked for a viewer or a
// key would be found here, and not timed by card GV59b as a fast one.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "../../packages/perf/src/inventory.ts";
import { wrong } from "../../packages/perf/src/judge.ts";
import { readSources } from "../../packages/perf/src/sources.ts";
import { visit } from "../../packages/perf/test/page.ts";
import { asker, removeWorlds, worlds } from "../../packages/perf/test/world.ts";
import { launch } from "./console.ts";

const started = await launch();
if ("skip" in started) console.info(`[speed list] skipped: ${started.skip}`);

describe.skipIf("skip" in started)("each page and control of the inventory", async () => {
  const { entries } = build(await readSources());
  const pages = entries.filter((e) => e.run.by === "page").map((e) => [e.id, e] as const);
  const a = asker();
  const { on, start } = worlds(() => a.close());
  beforeAll(start, 120_000);
  afterAll(async () => {
    if ("browser" in started) await started.browser.close();
    await a.close();
    await removeWorlds();
  });

  it.each(pages)("%s", async (_id, entry) => {
    if (!("browser" in started)) return;
    const seen = await visit(started.browser, a, await on(entry), entry);
    expect(seen.errors).toEqual([]);
    // One that is refused draws something new too; a page that asks for a key first says so.
    if (seen.refused !== undefined)
      expect(seen.refused).toMatch(new RegExp(entry.answer.fails ?? "nothing is refused here"));
    expect(wrong(entry, seen), seen.text.slice(0, 1500)).toBeUndefined();
    // One that writes says so, or the next is asked of another world.
    if (!entry.fresh) expect(seen.appended).toEqual({});
  });
});
