// `engram guard <question>` (card GV1, over POST /guard): one client call,
// the first k of what `engram read` returns for the same words, each
// explained, the id of the one read event recorded and each stage's time;
// no sweep and no adoption run first. A purpose or a deadline is refused,
// exit 2, naming the card that builds it.
import { join } from "node:path";
import { readGuard } from "@engram/core";
import { describe, expect, it } from "vitest";
import type { Fetch } from "../src/connect.ts";
import { cli, logEvents, readArgs, tempDir, VALID_FROM } from "./helpers.ts";

/** A log holding the Claude Code memory fixture, adopted by dana's read. */
async function adopted() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const r = await cli(readArgs(db, undefined, "release"));
  expect(r.code, r.err).toBe(0);
  return { db };
}

function counting() {
  const paths: string[] = [];
  const transport =
    (next: Fetch): Fetch =>
    async (request) => {
      paths.push(`${request.method} ${new URL(request.url).pathname}`);
      return next(request);
    };
  return { paths, transport };
}

const guardArgs = (db: string, ...more: string[]) => [
  "guard",
  ...more,
  "--owner",
  "dana",
  "--db",
  db,
];

describe("engram guard", () => {
  it("answers the first k of what engram read answers, in one call to POST /guard, with one read event", async () => {
    const { db } = await adopted();
    const read = await cli([...readArgs(db, undefined, "the", "--json")]);
    const readItems = (JSON.parse(read.out) as { items: { item: { id: string } }[] }).items;
    expect(readItems.length).toBeGreaterThan(1);
    const before = logEvents(db).length;
    const c = counting();
    const g = await cli(guardArgs(db, "the", "--k", "1", "--json"), { transport: c.transport });
    expect(g.err).toBe("");
    expect(g.code).toBe(0);
    expect(c.paths).toEqual(["POST /api/v1/guard"]);
    const answer = JSON.parse(g.out) as {
      question: string;
      items: { id: string }[];
      decision_id: string;
      timings: Record<string, number> | null;
      complete: boolean;
      adoption: unknown;
    };
    expect(answer.question).toBe("the");
    expect(answer.items.map((i) => i.id)).toEqual([readItems[0]?.item.id]);
    expect(answer.complete).toBe(true);
    // The opener injects the process's timer: five real stage times.
    expect(Object.keys(answer.timings ?? {})).toEqual([
      "resolve",
      "fetch",
      "filter",
      "rank",
      "record",
    ]);
    // In process no background adoption runs.
    expect(answer.adoption).toBeNull();
    expect(answer).not.toHaveProperty("event");
    const appended = logEvents(db).slice(before);
    expect(appended.map((e) => [e.op, e.id])).toEqual([["read", answer.decision_id]]);
    expect(readGuard(appended[0] as (typeof appended)[number])).toEqual({
      cut: { k: 1, of: readItems.length },
    });
  });

  it("prints the context, its timings, its adoption and the explain command that finds it", async () => {
    const { db } = await adopted();
    const g = await cli(guardArgs(db, "release", "freeze"));
    expect(g.code, g.err).toBe(0);
    const lines = g.out.split("\n");
    expect(lines[0]).toMatch(
      /^guard \S+ as person:dana \(person\) under preset\.medium v\d+, rule preset\.medium\/read\/person$/,
    );
    expect(lines[1]).toBe("1 item returned, 0 filtered");
    expect(lines[2]).toMatch(
      /^timings: resolve \S+ ms, fetch \S+ ms, filter \S+ ms, rank \S+ ms, record \S+ ms \(\S+ ms in all\)$/,
    );
    expect(lines[3]).toBe(
      "store adoption: none runs here; engram read adopts a store folder at once",
    );
    expect(g.out).toContain("Lantern release freezes merges");
    expect(g.out).toMatch(/engram explain \S+ --db /);
  });

  it("adopts nothing, even with a store folder named", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const g = await cli([
      "guard",
      "release",
      ...["--store", "files", "--root", join(dir, "nowhere"), "--owner", "dana"],
      ...["--import-valid-from", VALID_FROM, "--db", db],
    ]);
    expect(g.code, g.err).toBe(0);
    expect(g.out.split("\n")[1]).toBe("0 items returned, 0 filtered");
    expect(logEvents(db).map((e) => e.op)).toEqual(["read"]);
  });

  it("refuses a missing question, a bad k, and a purpose or deadline naming their cards, exit 2", async () => {
    const { db } = await adopted();
    const missing = await cli(guardArgs(db));
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("give the question");
    for (const k of ["0", "101", "1.5", "ten"]) {
      const bad = await cli(guardArgs(db, "release", "--k", k));
      expect(bad.code, k).toBe(2);
      expect(bad.err, k).toContain(`--k ${k}`);
    }
    const deadline = await cli(guardArgs(db, "release", "--deadline-ms", "20"));
    expect(deadline.code).toBe(2);
    expect(deadline.err).toContain("card GV7");
    const purpose = await cli(guardArgs(db, "release", "--purpose", "audit"));
    expect(purpose.code).toBe(2);
    expect(purpose.err).toContain("card GV10");
  });
});
