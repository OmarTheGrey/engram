// `engram grants --facet` (card TW12, over POST /twin/grants): the plan of a
// facet grant, then its act on the plan's code. The plan writes nothing and
// prints each of the person's facts it will change and each it cannot with
// the rule, and its code; --confirm acts only while the plan has that code,
// one grant change per planned fact, each its own event.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Fetch } from "../src/connect.ts";
import { cli, logEvents, tempDir } from "./helpers.ts";

const SAM = "person:sam,mode=read,expires=2026-12-01";

/** A log and store holding two expertise facts dana stated herself, and one preference. */
async function stated() {
  const root = await tempDir();
  const db = join(await tempDir(), "engram.db");
  const ws = ["--root", root, "--owner", "dana", "--db", db];
  for (const [facet, key, value] of [
    ["expertise", "languages", "TypeScript"],
    ["expertise", "databases", "Postgres"],
    ["preferences", "meetings", "mornings"],
  ] as const) {
    const w = await cli(["write", ...ws, "--facet", facet, "--key", key, "--content", value]);
    expect(w.code, w.err).toBe(0);
  }
  return { db, ws };
}

const codeOf = (out: string) => /plan ([0-9a-f]{16})/.exec(out)?.[1] as string;

describe("engram grants --facet", () => {
  it("prints the plan and writes nothing; --confirm with its code makes one grant event per fact", async () => {
    const { db, ws } = await stated();
    const before = logEvents(db).length;
    const plan = await cli(["grants", "--facet", "expertise", ...ws, "--add", SAM]);
    expect(plan.err).toBe("");
    expect(plan.code).toBe(0);
    expect(plan.out).toMatch(/^facet expertise of person:dana: plan [0-9a-f]{16}$/m);
    expect(plan.out).toContain(
      "change on each fact: add grant to person:sam (class semantic, mode read, expires 2026-12-01T00:00:00Z)",
    );
    expect(plan.out).toContain("will change 2 facts, one grant change and one event each:");
    expect(plan.out).toMatch(/ v1 languages \(person:dana, user\): TypeScript$/m);
    expect(plan.out).not.toContain("meetings");
    expect(plan.out).toContain(`--confirm ${codeOf(plan.out)}`);
    expect(logEvents(db)).toHaveLength(before);

    const done = await cli([
      ...["grants", "--facet", "expertise", ...ws, "--add", SAM],
      ...["--confirm", codeOf(plan.out)],
    ]);
    expect(done.err).toBe("");
    expect(done.code).toBe(0);
    expect(done.out).toMatch(/^facet expertise of person:dana: 2 granted, 0 refused$/m);
    const grants = logEvents(db).slice(before);
    expect(grants.map((e) => [e.op, e.decision, e.policy_id])).toEqual([
      ["update", "allow", "engram/grant/change"],
      ["update", "allow", "engram/grant/change"],
    ]);

    // Planned again, both are granted already: nothing to change, and the plan says why.
    const again = await cli(["grants", "--facet", "expertise", ...ws, "--add", SAM]);
    expect(again.code).toBe(0);
    expect(again.out).toContain("will change: no fact");
    expect(again.out).toContain("engram/grant/unchanged");
    expect(again.out).toContain("nothing to change");
  });

  it("refuses a code the plan no longer has: a fact filed since changes the plan, and nothing is granted", async () => {
    const { db, ws } = await stated();
    const plan = await cli(["grants", "--facet", "expertise", ...ws, "--add", SAM]);
    const w = await cli([
      ...["write", ...ws, "--facet", "expertise", "--key", "tools"],
      ...["--content", "Grafana"],
    ]);
    expect(w.code).toBe(0);
    const before = logEvents(db).length;
    const done = await cli([
      ...["grants", "--facet", "expertise", ...ws, "--add", SAM],
      ...["--confirm", codeOf(plan.out)],
    ]);
    expect(done.code).toBe(1);
    expect(done.out).toContain(
      `nothing was granted: the plan changed since code ${codeOf(plan.out)} was printed`,
    );
    expect(done.out).toContain("will change 3 facts");
    expect(logEvents(db)).toHaveLength(before);
  });

  it("answers JSON with the plan, and after --confirm the act item by item", async () => {
    const { ws } = await stated();
    const plan = JSON.parse(
      (await cli(["grants", "--facet", "expertise", ...ws, "--add", SAM, "--json"])).out,
    );
    expect(Object.keys(plan).sort()).toEqual(["changed", "done", "plan"]);
    expect(plan.done).toBeNull();
    expect(plan.plan.counts).toEqual({ will: 2, cannot: 0, by_rule: {} });
    const done = JSON.parse(
      (
        await cli([
          ...["grants", "--facet", "expertise", ...ws, "--add", SAM, "--json"],
          ...["--confirm", plan.plan.digest],
        ])
      ).out,
    );
    expect(done.done.entries.map((e: { outcome: string }) => e.outcome)).toEqual([
      "granted",
      "granted",
    ]);
  });

  it("is one request for a plan, and two for an act: the plan again, then the act", async () => {
    const { ws } = await stated();
    const paths: string[] = [];
    const transport =
      (next: Fetch): Fetch =>
      async (request) => {
        paths.push(`${request.method} ${new URL(request.url).pathname}`);
        return next(request);
      };
    const plan = await cli(["grants", "--facet", "expertise", ...ws, "--add", SAM], { transport });
    expect(paths).toEqual(["POST /api/v1/twin/grants"]);
    paths.length = 0;
    await cli(
      [
        ...["grants", "--facet", "expertise", ...ws, "--add", SAM],
        ...["--confirm", codeOf(plan.out)],
      ],
      { transport },
    );
    expect(paths).toEqual(["POST /api/v1/twin/grants", "POST /api/v1/twin/grants"]);
  });

  it("refuses an item id with --facet, --confirm without --facet, an unknown facet and a malformed code", async () => {
    const { ws } = await stated();
    const ITEM = "01920000-0000-7000-8000-00000000e815";
    for (const [args, message] of [
      [[ITEM, "--facet", "expertise", "--add", SAM], "give an item id or --facet, not both"],
      [[ITEM, "--confirm", "0123456789abcdef", "--add", SAM], "--confirm confirms a facet plan"],
      [["--facet", "hobbies", "--add", SAM], "--facet hobbies: not a facet"],
      [["--facet", "expertise", "--confirm", "abc", "--add", SAM], "not a plan code"],
      [["--facet", "expertise"], "give a change"],
    ] as const) {
      const r = await cli(["grants", ...args, ...ws]);
      expect(r.code, r.err).toBe(2);
      expect(r.err).toContain(message);
    }
  });

  it("takes only the facet as it stands; --include-closed takes a replaced value too, marked closed", async () => {
    const root = await tempDir();
    const db = join(await tempDir(), "engram.db");
    const ws = ["--root", root, "--owner", "dana", "--db", db];
    // The first value from October, replaced by the second as of now (card TW7's close).
    for (const [value, from] of [
      ["engineer", ["--valid-from", "2026-10-01T00:00:00Z"]],
      ["staff engineer", []],
    ] as const) {
      const w = await cli([
        ...["write", ...ws, "--facet", "employment", "--key", "title", "--content", value],
        ...from,
      ]);
      expect(w.code, w.err).toBe(0);
    }
    const now = await cli(["grants", "--facet", "employment", ...ws, "--add", SAM]);
    expect(now.out).toContain("will change 1 fact,");
    expect(now.out).not.toContain("(closed ");
    expect(now.out).toContain("closed facts are left out (--include-closed takes them too)");
    const both = await cli([
      ...["grants", "--facet", "employment", ...ws, "--add", SAM, "--include-closed"],
    ]);
    expect(both.out).toContain("will change 2 facts,");
    expect(both.out).toMatch(/ v2 title \(person:dana, user\) \(closed \S+\): engineer$/m);
    expect(codeOf(both.out)).not.toBe(codeOf(now.out));
    const before = logEvents(db).length;
    const done = await cli([
      ...["grants", "--facet", "employment", ...ws, "--add", SAM, "--include-closed"],
      ...["--confirm", codeOf(both.out)],
    ]);
    expect(done.code, done.out).toBe(0);
    expect(
      logEvents(db)
        .slice(before)
        .filter((e) => e.decision === "allow"),
    ).toHaveLength(2);
  });

  it("--revoke removes every grant to a holder from the facet, one event per fact", async () => {
    const { db, ws } = await stated();
    const plan = await cli(["grants", "--facet", "expertise", ...ws, "--add", SAM]);
    await cli([
      ...["grants", "--facet", "expertise", ...ws, "--add", SAM],
      ...["--confirm", codeOf(plan.out)],
    ]);
    const revoke = await cli(["grants", "--facet", "expertise", ...ws, "--revoke", "person:sam"]);
    expect(revoke.code).toBe(0);
    expect(revoke.out).toContain("change on each fact: remove every grant to person:sam");
    expect(revoke.out).toContain("will change 2 facts");
    const before = logEvents(db).length;
    const done = await cli([
      ...["grants", "--facet", "expertise", ...ws, "--revoke", "person:sam"],
      ...["--confirm", codeOf(revoke.out)],
    ]);
    expect(done.code, done.out).toBe(0);
    expect(done.out).toMatch(/^facet expertise of person:dana: 2 granted, 0 refused$/m);
    expect(
      logEvents(db)
        .slice(before)
        .map((e) => [e.op, e.decision]),
    ).toEqual([
      ["update", "allow"],
      ["update", "allow"],
    ]);
    const bad = await cli([
      ...["grants", "--facet", "expertise", ...ws, "--revoke", "person:sam", "--add", SAM],
    ]);
    expect(bad.code).toBe(2);
    expect(bad.err).toContain("given alone");
  });

  it("a plan code printed for dana does not confirm as sam: sam's plan is of sam's own facts, and nothing is granted", async () => {
    const { db, ws } = await stated();
    const plan = await cli(["grants", "--facet", "expertise", ...ws, "--add", SAM]);
    const before = logEvents(db).length;
    const asSam = await cli([
      ...["grants", "--facet", "expertise", ...ws, "--add", SAM, "--as", "person:sam"],
      ...["--confirm", codeOf(plan.out)],
    ]);
    expect(asSam.code).toBe(1);
    expect(asSam.out).toContain("nothing was granted");
    expect(logEvents(db)).toHaveLength(before);
  });
});
