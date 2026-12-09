// Your voice, in the TUI (card TW19's review): the profile screen's Voice
// button and the palette open it; it runs `engram twin voice` as the person
// now acting and shows the voice a draft uses with each of its lines and the
// lock; l locks through the router's confirmation as the plain command, and
// the voice is read again; b labels the draft typed below, addressed to the
// person, and shows the AI label, the style mark and its gaps.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import { cli, REPO, tempDir, testId } from "../helpers.ts";
import { startHarness } from "./harness.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const SAMPLES = [
  "Hi Sam,\n\nThanks for the draft. I'll have the numbers to you by Thursday.\n\nThanks,\nDana",
  "Hi Priya,\n\nShort one: the review moved to Monday. Shout if that clashes.\n\nThanks,\nDana",
  "Hi Leo,\n\nAgreed. Let's keep the scope as it is and look again in January.\n\nThanks,\nDana",
  "Hi all,\n\nQuick note on the rota: I'm out on Friday, so Sam has the queue.\n\nThanks,\nDana",
  "Hi Mo,\n\nGood catch. I've fixed the table and left the rest alone.\n\nThanks,\nDana",
];

describe("the voice screen", () => {
  it("shows the voice's lines and the lock, locks with l, and labels a draft with b, its style gaps shown", async () => {
    const dir = await tempDir();
    const samples: string[] = [];
    for (const [i, text] of SAMPLES.entries()) {
      const path = join(dir, `s${i + 1}.txt`);
      await writeFile(path, text);
      samples.push("--sample", path);
    }
    const profile = join(dir, "voice.json");
    await writeFile(
      profile,
      JSON.stringify({
        sign_off: "Thanks,\nDana",
        habits: ["Keeps emails short, two or three sentences at most."],
      }),
    );
    const flags = [
      "--root",
      join(dir, "memory"),
      "--owner",
      "dana",
      "--db",
      join(dir, "engram.db"),
      "--policy",
      TWIN,
    ];
    const w = await cli(["twin", "voice", "write", "--file", profile, ...samples, ...flags]);
    expect(w.code, w.out + w.err).toBe(0);

    const ids = { n: 500 };
    const h = await startHarness({
      cwd: dir,
      home: dir,
      columns: 120,
      rows: 40,
      given: { owner: "dana", db: "engram.db", policy: TWIN, root: "memory" },
      newId: () => testId(++ids.n),
    });
    h.app.openCommand(command("twin voice") as never, {}, []);
    await h.app.settled();
    expect(h.screen()).toBe("voice");
    let text = await h.text();
    expect(text).toContain("person:dana: your own voice");
    expect(text).toContain("lock: not locked");
    expect(text).toMatch(/habit\s+Keeps emails short, two or three sentences at most\./);
    expect(text).toMatch(/sign_off\s+Thanks, \/ Dana/);

    await h.focusField("lock");
    await h.press("l");
    expect(h.overlay()).toBe("confirm");
    await h.press("y");
    text = await h.text();
    expect(text).toContain("lock: locked, last changed by you");

    await h.focusField("draft");
    await h.type("HEY SAM!!! LOL the numbers are coming soon... maybe Thursday?? 🎉🎉🎉");
    await h.focusField("model");
    await h.type("scripted/voice");
    await h.focusField("label");
    await h.press("b");
    text = await h.text();
    expect(text).toContain("An AI twin of dana drafted this on dana's behalf.");
    expect(text).toContain("below the bound, marked");
    expect(text).toContain("style gaps:");
    const ran = h.ran();
    await h.quit();
    expect(ran.map((a) => a.slice(0, 3).join(" "))).toEqual([
      "twin voice --db",
      "twin voice lock",
      "twin voice --db",
      "twin voice label",
    ]);
  });
});
