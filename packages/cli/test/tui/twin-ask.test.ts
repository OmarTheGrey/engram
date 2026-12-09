// Card TW43 in the terminal interface: the colleague's side of a twin. Dana
// opens Ask a twin (`engram twin ask`, its own screen now) and asks Sam's
// twin; the screen shows card TW15's label first (@engram/tag's functions,
// through @engram/view's twinAskView), then each cited item with the rule
// that admitted it and how far it is to be trusted, and the stamp. A question
// about what Sam kept and one about a person no one holds draw the same
// frame, but for the name. From the refusal, Ask the person opens `engram
// twin ask-person` with the person and the question filled in, asked about
// before it runs; Sam's queue then holds it. Every string from the log
// reaches the terminal with no control sequence and no bidirectional
// control (TW10's review found OSC injection through a grant's `to`).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Actor, Grant, MemoryItem } from "@engram/core";
import { openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
import { twinLabel } from "../../../tag/src/index.ts";
import { command } from "../../src/registry.ts";
import { type TwinAskScreen, twinAskLines } from "../../src/tui/screens/twin-ask.ts";
import { makeTheme } from "../../src/tui/theme.ts";
import { twinLabelling } from "../../src/twin-label.ts";
import { NOW, REPO, tempDir, testId } from "../helpers.ts";
import { type Harness, startHarness } from "./harness.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [ROTA, DENTIST, HOSTILE] = [1, 2, 3].map(id) as [string, string, string];
const toDana: Grant = {
  to: "person:dana",
  class: "semantic",
  mode: "read",
  expires: "2026-12-31T00:00:00Z",
};
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};

const note = (n: number, content: string, grants: Grant[] = []): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: "person:sam",
    owner: "person:sam",
    content,
    provenance: {
      kind: "user",
      ref: "fixture/tw43",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:sam",
    },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants,
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

/**
 * Sam's notes in a log dana's terminal opens, under the twin profile with an
 * approval route for person scopes to their owner (the profile itself is not
 * edited): one shared with dana, one kept, one shared whose words carry a
 * terminal hyperlink and a right-to-left override.
 */
async function seed(dir: string) {
  mkdirSync(join(dir, "mem"), { recursive: true });
  writeFileSync(
    join(dir, "policy.yaml"),
    `${readFileSync(TWIN, "utf8")}\napproval:\n  routes:\n    - scope: person\n      approvers: [owner]\n      expires_after: 604800\n`,
  );
  let n = 0;
  const workspace = openWorkspace({
    root: "mem",
    owner: "dana",
    db: "engram.db",
    policy: "policy.yaml",
    cwd: dir,
    home: dir,
    env: {},
    newId: () => id(900 + ++n),
  });
  workspace.open();
  for (const item of [
    note(1, "Sam keeps the deploy rota in the team wiki.", [toDana]),
    note(2, "Sam's dentist appointment is on Tuesday."),
    note(3, "Deploy rota link: \u001b]8;;http://evil.example/\u0007click\u001b]8;;\u0007 ‮edoc", [
      toDana,
    ]),
  ]) {
    const r = await workspace.plane.write(SAM, item, "2026-10-20T00:00:00Z");
    if (r.event.decision !== "allow") throw new Error(`seed ${item.id}: ${r.event.reason}`);
  }
  return workspace;
}

async function yesIfAsked(h: Harness) {
  if (h.overlay() === "confirm") await h.press("y");
}

/** Opens Ask a twin for `person`, types `question`, and runs it. */
async function ask(h: Harness, person: string, question: string): Promise<string> {
  h.app.openCommand(command("twin ask") as never, {}, [person]);
  await h.app.settled();
  expect(h.screen()).toBe("twin-ask");
  await h.focusField("pos:question");
  await h.type(question);
  await h.press("\x13");
  await yesIfAsked(h);
  return h.text();
}

async function start(dir: string) {
  const ids = { n: 100 };
  return startHarness({
    cwd: dir,
    home: dir,
    columns: 120,
    rows: 40,
    given: {
      owner: "dana",
      root: "mem",
      db: "engram.db",
      policy: "policy.yaml",
      member: ["person:dana"],
    },
    newId: () => testId(++ids.n),
  });
}

describe("Ask a twin, the colleague's side (card TW43)", () => {
  it("shows dana card TW15's label first, then each item sam shared with the rule that admitted it", async () => {
    const dir = await tempDir();
    (await seed(dir)).close();
    const h = await start(dir);
    const text = await ask(h, "person:sam", "deploy rota");
    const label = twinLabel("evidence", "sam");
    expect(text).toContain(label);
    const lines = text.split("\n");
    const at = lines.findIndex((l) => l.includes(label));
    const heading = lines.findIndex((l) => l.includes("person:sam's twin, asked as person:dana"));
    expect(at).toBeGreaterThan(-1);
    expect(heading).toBeGreaterThan(at);
    expect(text).toContain("Sam keeps the deploy rota in the team wiki.");
    expect(text).toContain(ROTA);
    expect(text).toContain("by person:sam's grant to person:dana until 2026-12-31T00:00:00Z");
    expect(text).toContain("sam's own words");
    expect(text).toMatch(
      /stamp engram\.twin\.stamp\/1: evidence, read \S+, cites 2 items, no model/,
    );
    expect(text).not.toContain("dentist");
    expect(text).not.toContain(DENTIST);
    // The hyperlink's target and the override never reach the terminal.
    expect(text).toContain(HOSTILE);
    expect(text).not.toContain("evil.example");
    expect(text).not.toContain("‮");
    expect(text).not.toContain("\u001b");
    expect(h.ran().map((a) => a.slice(0, 2).join(" "))).toEqual(["twin ask"]);
    await h.quit();
  }, 60_000);

  it("draws the same refusal for what sam kept and for a person no one holds, but for the name", async () => {
    // Each on a fresh copy of the same log, so the two sessions' ids are the same.
    const frame = async (person: string, name: string) => {
      const dir = await tempDir();
      (await seed(dir)).close();
      const h = await start(dir);
      const text = await ask(h, person, "dentist appointment");
      await h.quit();
      return text
        .replaceAll(person, "<person>")
        .replace(new RegExp(String.raw`\b${name}\b`, "g"), "<name>")
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>");
    };
    const kept = await frame("person:sam", "sam");
    expect(kept).toContain(twinLabel("refusal", "<name>"));
    expect(kept).toContain("does not say whether");
    expect(kept).toContain("Ask the person");
    const nobody = await frame("person:kit", "kit");
    expect(nobody).toBe(kept);
  }, 60_000);

  it("opens engram twin ask-person from the refusal, with the person and the question, and sam's queue holds it", async () => {
    const dir = await tempDir();
    (await seed(dir)).close();
    const h = await start(dir);
    await ask(h, "person:sam", "dentist appointment");
    await h.focusField("button:ask-person");
    await h.press("\r");
    expect(h.screen()).toBe("form");
    await h.press("\x13");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain('engram twin ask-person person:sam "dentist appointment"');
    await h.press("y");
    expect(await h.text()).toContain("sent as question");
    expect(h.ran().map((a) => a.slice(0, 2).join(" "))).toEqual(["twin ask", "twin ask-person"]);
    await h.quit();
    const again = openWorkspace({
      root: "mem",
      owner: "dana",
      db: "engram.db",
      policy: "policy.yaml",
      cwd: dir,
      home: dir,
      env: {},
      newId: () => testId(9_999),
    });
    again.open();
    const dana: Actor = { ...SAM, id: "person:dana", memberships: ["person:dana"] };
    const asked = await again.plane.asks(dana, NOW);
    again.close();
    expect(asked.map((a) => [a.person, a.state])).toEqual([["person:sam", "pending"]]);
  }, 60_000);

  // Card TW43's fix pass, finding 4: when the view refuses an answer (its
  // label is not its own), the screen says why, as the inspector does.
  // Since card TW17 the route carries its own labelled answer, which the
  // screen prefers, so a faulty built label is never reached: the route's is
  // shown. A carried label bound to another answer is refused by
  // @engram/view's twinAnswerOf (packages/view/test/twin-ask.test.ts, and
  // the command's packages/cli/test/twin-ask.test.ts).
  it("shows the route's own label over a faulty built one (fix pass, 4, after card TW17)", async () => {
    const dir = await tempDir();
    (await seed(dir)).close();
    const h = await start(dir);
    h.app.openCommand(command("twin ask") as never, {}, ["person:sam"]);
    await h.app.settled();
    const screen = h.app.top() as unknown as TwinAskScreen;
    screen.labelling = {
      ...twinLabelling,
      answer: (e) => twinLabelling.answer({ ...e, person: "person:lee" }),
    };
    await h.focusField("pos:question");
    await h.type("deploy rota");
    await h.press("\x13");
    await yesIfAsked(h);
    const text = await h.text();
    expect(text).toContain("An AI twin of sam gathered this");
    expect(text).not.toContain("not shown: the label is not this answer's");
    expect(text).not.toContain("person:lee");
    await h.quit();
  }, 60_000);

  // Finding 6: a responder's prose under its own label, each citation a
  // reference to its evidence row's number.
  it("draws a responder's prose under its label, each citation a reference to its row (fix pass, 6)", () => {
    const theme = makeTheme("none", "unicode");
    const view = {
      outcome: "evidence",
      person: "person:sam",
      asker: "person:dana",
      readId: "r",
      label: "An AI twin of sam gathered this.",
      heading: "person:sam's twin, asked as person:dana: 1 item of evidence",
      disclosure: null,
      rows: [],
      refusal: null,
      stamp: "stamp",
      prose: {
        label: "An AI twin of sam wrote this.",
        body: `Sam keeps it [${ROTA}].`,
        cited: [ROTA],
        model: "scripted/model",
        parts: [{ text: "Sam keeps it " }, { cite: ROTA, rank: 1 }, { text: "." }],
      },
      askPerson: null,
    } as const;
    const lines = twinAskLines(theme, view as never, 100).join("\n");
    expect(lines).toContain("An AI twin of sam wrote this.");
    expect(lines).toContain("Sam keeps it [1].");
    expect(lines).toContain(`[1] ${ROTA}`);
    expect(lines.indexOf("An AI twin of sam wrote this.")).toBeLessThan(
      lines.indexOf("Sam keeps it"),
    );
  });
});
