// Card TW17's review, its first improvement, in the terminal interface:
// Answer an ask (`engram twin answer`, its own screen) has a picker. Asks
// waiting lists the asks of dana's twin no answer was given to yet, never
// their questions; enter on the list fills the picked read id; dana types the
// colleague's question, the prose and the model, and the answer is recorded
// and drawn, its label first. (Control characters in prose are dropped by
// core's check, packages/core/test/unit/twin/citations-review.test.ts; a
// terminal cannot type one into a field.)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Actor, type MemoryItem, twinEvidence } from "@engram/core";
import { openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import type { TwinAnswerScreen } from "../../src/tui/screens/twin-answer.ts";
import { REPO, tempDir, testId } from "../helpers.ts";
import { startHarness } from "./harness.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const ROTA = id(1);
const ENTER = "\r";
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};

/** Dana's note shared with sam; sam asks her twin. */
async function seed(dir: string): Promise<string> {
  mkdirSync(join(dir, "mem"), { recursive: true });
  writeFileSync(join(dir, "policy.yaml"), readFileSync(TWIN, "utf8"));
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
  const note = {
    id: ROTA,
    class: "semantic",
    scope: "person:dana",
    owner: "person:dana",
    content: "Dana keeps the deploy rota in the team wiki.",
    provenance: {
      kind: "user",
      ref: "tw17",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:dana",
    },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [
      { to: "person:sam", class: "semantic", mode: "read", expires: "2026-12-31T00:00:00Z" },
    ],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
  const w = await workspace.plane.write(DANA, note, "2026-10-20T00:00:00Z");
  if (w.event.decision !== "allow") throw new Error(w.event.reason);
  const ask = await twinEvidence(
    workspace.plane,
    SAM,
    "person:dana",
    "Where is the deploy rota?",
    "2026-10-21T00:00:00Z",
  );
  workspace.close();
  return ask.evidence.read_id;
}

describe("Answer an ask, with its picker (card TW17's review)", () => {
  it("lists the asks waiting, fills the picked read id, and answers it, its label first", async () => {
    const dir = await tempDir();
    const readId = await seed(dir);
    const ids = { n: 100 };
    const h = await startHarness({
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
    h.app.openCommand(command("twin answer") as never, {});
    await h.app.settled();
    expect(h.screen()).toBe("twin-answer");
    await h.focusField("button:asks");
    await h.press(ENTER);
    const listed = await h.text();
    expect(listed).toContain(readId);
    expect(listed).toContain("person:sam");
    expect(listed).not.toContain("deploy rota?");
    // Enter on the list fills the picked read id.
    await h.focusField("asks");
    await h.press(ENTER);
    const screen = h.app.top() as unknown as TwinAnswerScreen;
    expect(
      (screen as unknown as { form: { get(id: string): unknown } }).form.get("pos:read-id"),
    ).toBe(readId);
    await h.focusField("pos:question");
    await h.type("Where is the deploy rota?");
    await h.focusField("reply");
    await h.type(`Dana's twin: the rota is in the team wiki [${ROTA}].`);
    await h.focusField("model");
    await h.type("local/qwen3");
    await h.press("\x13");
    if (h.overlay() === "confirm") await h.press("y");
    const answered = await h.text();
    expect(answered).toContain("An AI twin of dana wrote this from what dana shared with you.");
    await h.quit();
  }, 60_000);
});
