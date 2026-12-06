// What is held back, in the TUI (card TW11): the palette opens it; it runs
// `engram withhold list` as the person now acting; w withholds a facet typed
// in the fields, x releases the selected withhold, p pauses the twin and u
// resumes it, each through the router's confirmation as the plain command;
// the list is read again after each. Each command line the TUI ran prints the
// same exit codes when run plain from the same state.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import { type Io, run } from "../../src/run.ts";
import { HOME, NOW, REPO, tempDir, testId } from "../helpers.ts";
import { startHarness } from "./harness.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");

function io(cwd: string, ids: { n: number }): Io {
  return {
    out: () => undefined,
    err: () => undefined,
    cwd,
    home: HOME,
    now: () => NOW,
    newId: () => testId(++ids.n),
    env: {},
    nodeVersion: process.versions.node,
    repo: REPO,
  };
}

describe("the withhold screen", () => {
  it("withholds a facet with w, pauses with p, resumes with u and releases with x, each its plain command, the list read again", async () => {
    const dir = await tempDir();
    const ids = { n: 100 };
    const h = await startHarness({
      cwd: dir,
      home: dir,
      columns: 120,
      rows: 40,
      given: { owner: "dana", db: "engram.db", policy: TWIN },
      newId: () => testId(++ids.n),
    });
    h.app.openCommand(command("withhold list") as never, {}, []);
    await h.app.settled();
    expect(h.screen()).toBe("withhold");
    let text = await h.text();
    expect(text).toContain("person:dana as person:dana: 0 withholds");
    expect(text).toContain("Nothing is held back");

    // w with no field typed runs nothing.
    await h.focusField("withhold");
    await h.press("w");
    expect(await h.text()).toContain("type what to keep back");
    await h.focusField("facet");
    await h.type("expertise");
    await h.focusField("withhold");
    await h.press("w");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain(
      "Keeps every item of facet expertise from every reader but you",
    );
    await h.press("y");
    text = await h.text();
    expect(text).toContain("1 withhold");
    expect(text).toContain(
      "in force  facet expertise: each of its items, level private, until lifted",
    );

    await h.focusField("pause");
    await h.press("p");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("Pauses your twin");
    await h.press("y");
    text = await h.text();
    expect(text).toContain("Your twin is paused");
    expect(text).toContain("2 withholds");

    await h.focusField("resume");
    await h.press("u");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("Resumes your twin");
    await h.press("y");
    text = await h.text();
    expect(text).not.toContain("Your twin is paused");
    expect(text).toContain("1 withhold");

    await h.focusField("held");
    await h.press("x");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("Releases withhold");
    await h.press("y");
    expect(await h.text()).toContain("0 withholds");

    const ran = h.ran();
    await h.quit();
    expect(ran.map((a) => a.slice(0, 2).join(" "))).toEqual([
      "withhold list",
      "withhold set",
      "withhold list",
      "pause --db",
      "withhold list",
      "resume --db",
      "withhold list",
      "withhold release",
      "withhold list",
    ]);
    expect(ran[1]?.slice(0, 4)).toEqual(["withhold", "set", "--facet", "expertise"]);

    // The same command lines, plain, from the same state: the same exit codes in order.
    rmSync(join(dir, "engram.db"), { force: true });
    const plainIds = { n: 100 };
    const codes: number[] = [];
    for (const argv of ran) codes.push(await run([...argv], io(dir, plainIds)));
    expect(codes).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("is in the palette and on the policy screen; its acts are reached from the withhold screen", async () => {
    const h = await startHarness({ columns: 120, rows: 40 });
    await h.press(";");
    await h.type("held back");
    expect(await h.text()).toContain("What is held back");
    await h.quit();
    for (const name of ["withhold list", "withhold set", "withhold release", "pause", "resume"])
      expect(command(name)?.home, name).toBe(false);
  });
});
