// Card TW9's review fix pass at the CLI, each finding as a test written
// before its fix: a command typed partway through a list is a command, and a
// list is saved only when it is finished (3); a re-answer of the same words
// writes nothing, and other words say who stops reading it before and after
// (1); --seen refuses an answer whose earlier answer moved (4); the
// interview ends with a grant line naming a real item (7).
import { join } from "node:path";
import { Readable } from "node:stream";
import type { MemoryEvent } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cli, logEvents, REPO, tempDir } from "./helpers.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");

async function workspace() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const ws = ["--root", await tempDir(), "--owner", "dana", "--db", db, "--policy", TWIN];
  return { db, ws };
}

const interview = (args: string[], typed: string[]) =>
  cli(["twin", "interview", ...args], { stdin: Readable.from(typed.map((l) => `${l}\n`)) });

const writes = (db: string): MemoryEvent[] =>
  logEvents(db).filter((e) => e.op === "write" && e.decision === "allow");

/** Skips to the skills question (the fourth), a list. */
const toSkills = ["", "", ""];

describe("finding 3: commands partway through a list", () => {
  for (const [command, then] of [
    ["/quit", [] as string[]],
    ["/back", ["/quit"]],
    ["/skip", ["/quit"]],
  ] as const)
    it(`${command} on the second line of a list is a command: the half-typed list is not saved, and the person is told`, async () => {
      const { db, ws } = await workspace();
      const r = await interview(ws, [...toSkills, "TypeScript", command, ...then]);
      expect(r.code, r.err).toBe(0);
      expect(writes(db)).toHaveLength(0);
      expect(r.out).toContain(
        "the line of this list was not saved: a list is saved only when an empty line ends it",
      );
      expect(r.out).not.toContain(`"${command}"`);
    });

  it("the end of the input partway through a list saves none of it, and says so", async () => {
    const { db, ws } = await workspace();
    const r = await interview(ws, [...toSkills, "TypeScript", "Postgres"]);
    expect(r.code, r.err).toBe(0);
    expect(writes(db)).toHaveLength(0);
    expect(r.out).toContain("the 2 lines of this list were not saved");
  });
});

describe("finding 1 at the CLI: a re-answer and who reads the earlier answer", () => {
  it("the same words write nothing and say unchanged; other words name the grantee before and after", async () => {
    const { db, ws } = await workspace();
    expect((await interview(ws, ["I own billing.", "/quit"])).code).toBe(0);
    const [w] = writes(db);
    const id = w?.item?.id as string;
    const g = await cli([
      ...[
        "grants",
        id,
        "--add",
        "person:sam,class=semantic,mode=read,expires=2027-01-01T00:00:00Z",
      ],
      ...ws,
    ]);
    expect(g.code, g.err).toBe(0);
    const same = await interview([...ws, "--again"], ["I own billing.", "/quit"]);
    expect(same.out).toContain(
      "read by 1 grantee (person:sam) now, who stop reading it if you answer with other words",
    );
    expect(same.out).toMatch(
      /identity\.role: unchanged: .* nothing was written, and its grant stands/,
    );
    const before = writes(db).length;
    expect(before).toBe(1);
    const other = await interview([...ws, "--again"], ["I own billing and payouts.", "/quit"]);
    expect(other.out).toMatch(
      /the earlier answer's grant \(person:sam\) not carried: a grant was consent to the old wording/,
    );
    const last = writes(db).at(-1);
    expect(last?.reason).toMatch(/does not carry the 1 live grant of version 2/);
  });
});

describe("finding 4 at the CLI: --seen", () => {
  it("writes only while the earlier answer is the one seen, else exits 1 with nothing written", async () => {
    const { db, ws } = await workspace();
    const one = ["twin", "interview", ...ws, "--question", "team", "--answer"];
    expect((await cli([...one, "Billing", "--seen", "none"])).code).toBe(0);
    const id = writes(db)[0]?.item?.id as string;
    const stale = await cli([...one, "Payments", "--seen", "none"]);
    expect(stale.code).toBe(1);
    expect(stale.out).toMatch(/was answered in another session since you read the interview/);
    const fresh = await cli([...one, "Payments", "--seen", `${id}@1`]);
    expect(fresh.code, fresh.err).toBe(0);
    expect(writes(db)).toHaveLength(2);
    const bad = await cli([...one, "x", "--seen", "nonsense"]);
    expect(bad.code).toBe(2);
  });
});

describe("finding 7: the finish", () => {
  it("ends with a grant line naming the item just written and its facet", async () => {
    const { db, ws } = await workspace();
    const r = await interview(ws, ["I own billing.", "/quit"]);
    const id = writes(db)[0]?.item?.id as string;
    expect(r.out).toMatch(
      new RegExp(
        `share your identity\\.role with a colleague: engram grants ${id} --add person:<colleague>,class=semantic,mode=read,expires=\\S+ \\(put their person id in place of <colleague>\\); nothing is shared until you do`,
      ),
    );
    expect(r.out).not.toContain("<item-id>");
    // The line runs as printed once the colleague is named.
    const [, item, grant] = /engram grants (\S+) --add (\S+) /.exec(r.out) ?? [];
    if (item === undefined || grant === undefined) throw new Error("no grant line");
    const g = await cli(["grants", item, "--add", grant.replace("<colleague>", "sam"), ...ws]);
    expect(g.code, g.err).toBe(0);
  });
});
