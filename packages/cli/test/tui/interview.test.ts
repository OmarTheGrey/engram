// Card TW9 in the terminal interface: the interview screen reads the
// interview as the actor (`engram twin interview --list`), asks the first
// question with no answer, and saves each typed answer by running its plain
// command (`engram twin interview --question <id> --answer <text>`), asked
// about once a session; a list question takes a line at a time, an empty
// line saving it. The profile it builds grows below, by facet, with the
// finish line. The profile screen's Interview button opens it.
import { join } from "node:path";
import { allEvents, INTERVIEW, openSqlite } from "@engram/core";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import { REPO, tempDir } from "../helpers.ts";
import { startHarness } from "./harness.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");

async function open() {
  const dir = await tempDir();
  const h = await startHarness({
    cwd: dir,
    home: dir,
    columns: 120,
    rows: 40,
    given: { owner: "dana", db: "engram.db", root: "mem", policy: TWIN },
  });
  return { h, db: join(dir, "engram.db") };
}

const writes = (db: string) => {
  const log = openSqlite(db);
  try {
    return allEvents(log).filter((e) => e.op === "write" && e.decision === "allow");
  } finally {
    log.close();
  }
};

describe("the twin interview screen", () => {
  it("asks one question at a time, saves each answer as its plain command, and grows the profile below", async () => {
    const { h, db } = await open();
    h.app.openCommand(command("twin interview") as never, {}, []);
    await h.app.settled();
    expect(h.screen()).toBe("interview");
    expect(await h.text()).toContain("Enter starts your interview");
    // Enter reads the interview; the list reads the store folder first, so it asks as a read does.
    await h.press("\r");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("This read also changes the log");
    await h.press("y");
    let text = await h.text();
    const [role, team] = INTERVIEW.questions;
    const skills = INTERVIEW.questions.find((q) => q.id === "skills");
    if (role === undefined || team === undefined || skills === undefined) throw new Error("script");
    expect(text).toContain("0 of 13 answered");
    expect(text).toContain(role.question);
    expect(h.focused()).toBe("answer");
    // A one-line answer: enter saves it, asked about once.
    await h.type("Staff engineer; I own billing.");
    await h.press("\r");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("Answer the twin interview?");
    await h.press("y");
    text = await h.text();
    expect(text).toContain("1 of 13 answered");
    expect(text).toContain("role: Staff engineer; I own billing.");
    expect(text).toContain("your twin now knows 1 thing about you in 1 facet");
    // The command line row shows the answer's own plain command.
    expect(text).toMatch(/\$ engram twin interview --question role --answer /);
    expect(text).toContain(team.question);
    // An empty enter skips; the list question takes a line at a time, an empty line saving it,
    // with no second confirmation.
    // The end of the interview's grant line names the answer just written (card TW9's review).
    expect(text).toContain("share your identity.role with a colleague: engram grants");
    // The team, then the title, skipped.
    await h.press("\r", "\r");
    expect(await h.text()).toContain(skills.question);
    await h.type("TypeScript");
    await h.press("\r");
    await h.type("Postgres");
    await h.press("\r");
    expect(await h.text()).toContain("1. TypeScript");
    await h.press("\r");
    expect(h.overlay()).toBeUndefined();
    text = await h.text();
    expect(text).toContain("work_skills: TypeScript; Postgres");
    expect(text).toContain("your twin now knows 2 things about you in 2 facets");
    const ran = h.ran().map((a) => a.slice(0, 4).join(" "));
    await h.quit();
    expect(ran).toEqual([
      "twin interview --list --db",
      "twin interview --question role",
      "twin interview --question skills",
    ]);
    const written = writes(db);
    expect(written.map((e) => e.item?.content)).toEqual([
      { facet: "identity", key: "role", value: "Staff engineer; I own billing." },
      { facet: "expertise", key: "work_skills", value: ["TypeScript", "Postgres"] },
    ]);
    for (const e of written) expect(e.item?.provenance.kind).toBe("user");
  });

  it("is opened by the profile screen's Interview button", async () => {
    const { h } = await open();
    h.app.openCommand(command("twin profile") as never, {}, []);
    await h.app.settled();
    await h.focusField("button:interview");
    await h.press("\r");
    expect(h.screen()).toBe("interview");
    await h.press("\r");
    if (h.overlay() === "confirm") await h.press("y");
    expect(await h.text()).toContain("0 of 13 answered");
    await h.quit();
  });
});
