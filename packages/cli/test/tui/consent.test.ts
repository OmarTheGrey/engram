// What is not recorded, in the TUI (card TW40): the palette opens it; it
// runs `engram consent list` as the person now acting; d declares an
// opt-out from the fields, e marks the selected one seen (card TW40's review,
// F6) and x withdraws it, each through the
// router's confirmation as the plain command; the list is read again after
// either. Each command line the TUI ran prints the same exit codes when run
// plain from the same state.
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

describe("the consent screen", () => {
  it("declares a topic with d and withdraws it with x, each its plain command, the list read again", async () => {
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
    h.app.openCommand(command("consent list") as never, {}, []);
    await h.app.settled();
    expect(h.screen()).toBe("consent");
    let text = await h.text();
    expect(text).toContain("person:dana as person:dana: 0 declared opt-outs");
    expect(text).toContain("Nothing is held back");
    // F7: how a topic matches, on the screen that declares one.
    expect(text).toContain("a topic matches whole words only");

    // d with no field typed runs nothing.
    await h.focusField("declare");
    await h.press("d");
    expect(await h.text()).toContain("type what not to record");
    await h.focusField("topic");
    await h.type("salary");
    await h.focusField("declare");
    await h.press("d");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain('a write naming "salary" is refused, not recorded');
    await h.press("y");
    text = await h.text();
    expect(text).toContain("1 declared opt-out");
    expect(text).toContain('in force  topic "salary"   by you, unverified');

    await h.focusField("declared");
    await h.press("e");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("Marks opt-out");
    await h.press("y");
    expect(await h.text()).toContain("1 declared opt-out");

    await h.press("x");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("Withdraws opt-out");
    await h.press("y");
    text = await h.text();
    expect(text).toContain("0 declared opt-outs");

    const ran = h.ran();
    await h.quit();
    expect(ran.map((a) => a.slice(0, 2).join(" "))).toEqual([
      "consent list",
      "consent declare",
      "consent list",
      "consent seen",
      "consent list",
      "consent withdraw",
      "consent list",
    ]);
    expect(ran[1]?.slice(0, 4)).toEqual(["consent", "declare", "--topic", "salary"]);

    // The same command lines, plain, from the same state: the same exit codes in order.
    rmSync(join(dir, "engram.db"), { force: true });
    const plainIds = { n: 100 };
    const codes: number[] = [];
    for (const argv of ran) codes.push(await run([...argv], io(dir, plainIds)));
    expect(codes).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it("is in the palette and on the policy screen; declare and withdraw are reached from the consent screen", async () => {
    const h = await startHarness({ columns: 120, rows: 40 });
    await h.press(";");
    await h.type("not recorded");
    expect(await h.text()).toContain("What is not recorded");
    await h.quit();
    expect(command("consent list")?.home).toBe(false);
    expect(command("consent declare")?.home).toBe(false);
    expect(command("consent withdraw")?.home).toBe(false);
    expect(command("consent seen")?.home).toBe(false);
  });
});
