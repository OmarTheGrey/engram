// `engram review --batch | --source | --facet` (card TW24, over POST
// /approvals/batch): the plan of a batch review of the person's own staged
// candidates, then its act on the plan's code. The plan writes nothing and
// prints its counts, its holds and each request acceptance would admit;
// --confirm acts only while the plan has that code, one promotion per planned
// request, each its own event. A temporary home, project, files store and
// SQLite log only.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cli, logEvents, REPO, tempDir } from "./helpers.ts";

const PI = join(REPO, "fixtures/ingest/sessions/pi");

/** A log and store holding dana's two staged pi prompts, candidates in her person scope. */
async function staged() {
  const home = await tempDir();
  const project = await tempDir();
  mkdirSync(join(home, ".engram"), { recursive: true });
  const db = join(home, ".engram", "engram.db");
  const root = join(project, "mem");
  mkdirSync(root);
  const at = { home, cwd: project };
  const ws = ["--root", root, "--db", db, "--owner", "dana"];
  const stage = await cli(["ingest", "stage", PI, "--allow-outside", ...ws], at);
  expect(stage.code, stage.out + stage.err).toBe(0);
  expect(stage.out).toContain("2 staged as candidates");
  return { db, ws, at };
}

const codeOf = (out: string) => /plan ([0-9a-f]{16})/.exec(out)?.[1] as string;

describe("engram review --source", () => {
  it("prints the plan and writes nothing; --confirm with its code promotes each planned request", async () => {
    const { db, ws, at } = await staged();
    const before = logEvents(db).length;
    const plan = await cli(["review", "approve", "--source", "pi", ...ws], at);
    expect(plan.err).toBe("");
    expect(plan.code).toBe(0);
    expect(plan.out).toMatch(/^source pi of person:dana: plan [0-9a-f]{16}, 2 pending requests$/m);
    expect(plan.out).toContain("by kind: import 2");
    expect(plan.out).toContain("held by no content guard or screen");
    expect(plan.out).toContain(
      "acceptance would admit 2 requests, one promotion and one event each:",
    );
    expect(plan.out).toContain(`--confirm ${codeOf(plan.out)}`);
    expect(logEvents(db)).toHaveLength(before);

    const done = await cli(
      ["review", "approve", "--source", "pi", ...ws, "--confirm", codeOf(plan.out)],
      at,
    );
    expect(done.err).toBe("");
    expect(done.code).toBe(0);
    expect(done.out).toMatch(/^source pi of person:dana: 2 accepted, 0 refused$/m);
    const events = logEvents(db).slice(before);
    expect(events.map((e) => [e.op, e.decision])).toEqual([
      ["promote", "allow"],
      ["promote", "allow"],
    ]);

    // Planned again, nothing is pending: an empty plan, and a code that acts on nothing.
    const again = await cli(["review", "list", "--source", "pi", ...ws], at);
    expect(again.code).toBe(0);
    expect(again.out).toContain("0 pending requests");
  });

  it("refuses a code the plan no longer has, and writes nothing", async () => {
    const { db, ws, at } = await staged();
    const before = logEvents(db).length;
    const done = await cli(
      ["review", "approve", "--source", "pi", ...ws, "--confirm", "0123456789abcdef"],
      at,
    );
    expect(done.code).toBe(1);
    expect(done.out).toContain(
      "nothing was accepted: the plan changed since code 0123456789abcdef",
    );
    expect(logEvents(db)).toHaveLength(before);
  });

  it("a batch of another source or another person's is empty: the filter reads only her own", async () => {
    const { ws, at } = await staged();
    const codex = await cli(["review", "list", "--source", "codex", ...ws], at);
    expect(codex.code).toBe(0);
    expect(codex.out).toContain("0 pending requests");
    const sam = ws.map((a) => (a === "dana" ? "sam" : a));
    const other = await cli(["review", "list", "--source", "pi", ...sam], at);
    expect(other.code).toBe(0);
    expect(other.out).toContain("of person:sam: plan");
    expect(other.out).toContain("0 pending requests");
  });

  it("refuses malformed calls before opening anything", async () => {
    const { ws, at } = await staged();
    for (const [args, words] of [
      [["review", "approve", "x", "--source", "pi"], "not both"],
      [["review", "approve", "--source", "pi", "--to", "team:x"], "a single request's"],
      [["review", "reject", "--source", "pi"], "--note"],
      [["review", "list", "--confirm", "0123456789abcdef"], "--confirm confirms a batch plan"],
      [["review", "approve", "--source", "pi", "--confirm", "nope"], "not a plan code"],
      [["review", "list", "--source", "a/b"], "a plain segment"],
    ] as const) {
      const r = await cli([...args, ...ws], at);
      expect(r.code, args.join(" ")).toBe(2);
      expect(r.err).toContain(words);
    }
  });
});
