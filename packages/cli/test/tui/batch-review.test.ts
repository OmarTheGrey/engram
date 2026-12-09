// Card TW24's review in the TUI: the form of `engram review approve` takes a
// batch filter in place of an item, runs the batch's plan (nothing written),
// and its result offers the confirm step: A runs the same command line with
// --confirm and the plan's code, through the router's confirmation, and the
// plane accepts each planned request. Two staged pi prompts in a temporary
// home and project; the command lines the TUI ran exit alike when run plain.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import { cli, logEvents, REPO, tempDir } from "../helpers.ts";
import { startHarness } from "./harness.ts";

const PI = join(REPO, "fixtures/ingest/sessions/pi");

describe("a batch's plan and its confirm step in the TUI", () => {
  it("plans from the form, then A accepts the plan it printed after asking", async () => {
    const home = await tempDir();
    const project = await tempDir();
    mkdirSync(join(home, ".engram"), { recursive: true });
    const db = join(home, ".engram", "engram.db");
    const root = join(project, "mem");
    mkdirSync(root);
    const stage = await cli(
      ["ingest", "stage", PI, "--allow-outside", "--root", root, "--db", db, "--owner", "dana"],
      { home, cwd: project },
    );
    expect(stage.code, stage.out + stage.err).toBe(0);
    const before = logEvents(db).length;

    const h = await startHarness({
      cwd: project,
      home,
      columns: 120,
      rows: 40,
      given: { owner: "dana", db, root },
    });
    h.app.openCommand(command("review approve") as never, { source: "pi" }, []);
    await h.app.settled();
    await h.press("\x13");
    expect(h.screen(), await h.text()).toBe("result");
    let text = await h.text();
    expect(text).toContain("acceptance would admit 2 requests");
    expect(text).toContain("A act on this plan");
    // The plan wrote nothing.
    expect(logEvents(db)).toHaveLength(before);

    await h.press("A");
    expect(h.overlay()).toBe("confirm");
    const asked = await h.text();
    expect(asked).toContain("This accepts every request plan");
    expect(asked).toContain("(source pi)");
    await h.press("y");
    text = await h.text();
    expect(text).toContain("2 accepted, 0 refused");
    const ran = h.ran();
    await h.quit();
    expect(ran.map((a) => a.slice(0, 2).join(" "))).toEqual(["review approve", "review approve"]);
    expect(ran[1]).toContain("--confirm");
    const added = logEvents(db).slice(before);
    expect(added.map((e) => [e.op, e.decision])).toEqual([
      ["promote", "allow"],
      ["promote", "allow"],
    ]);
  });
});
