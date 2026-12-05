// Card TW6 at the CLI: `engram write --facet --key` adds a fact to the
// writer's own twin profile, checked by core's record check before anything
// is sent; `engram twin profile` prints the profile by facet as the actor
// may see it, the owner's with what the budget left out, a colleague's with
// only what was granted to it.
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createFilesAdapter } from "@engram/adapters";
import type { MemoryItem } from "@engram/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cli, logEvents, tempDir } from "./helpers.ts";

const SKILLS = "01920000-0000-7000-8000-0000000c0006";
const NAME = "01920000-0000-7000-8000-0000000c0007";
const MUG = "01920000-0000-7000-8000-0000000c0008";

/** Dana's log with two facts and one plain note, the skills fact granted to sam. */
async function profiled() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const root = await tempDir();
  const ws = ["--root", root, "--owner", "dana", "--db", db];
  const grant = join(dir, "grant.json");
  await writeFile(
    grant,
    JSON.stringify({
      grants: [
        { to: "person:sam", class: "semantic", mode: "read", expires: "2026-12-31T00:00:00.000Z" },
      ],
    }),
  );
  const writes = [
    ["--id", SKILLS, "--facet", "expertise", "--key", "work_skills", "--content", "TypeScript"],
    ["--file", grant],
    ["--id", NAME, "--facet", "identity", "--key", "name", "--content", "Dana Ruiz"],
    ["--id", MUG, "--content", "Dana keeps a blue mug."],
  ];
  // The first write carries the grant file; the rest are plain.
  const first = await cli(["write", ...ws, ...(writes[0] ?? []), ...(writes[1] ?? [])]);
  expect(first.code, first.err).toBe(0);
  for (const w of writes.slice(2)) {
    const r = await cli(["write", ...ws, ...w]);
    expect(r.code, r.err).toBe(0);
  }
  return { db, root, ws };
}

describe("engram write --facet --key", () => {
  it("writes the record {facet, key, value} as the person's own, source user", async () => {
    const { db } = await profiled();
    const written = (await logEvents(db)).find((e) => e.item_id === SKILLS);
    expect(written?.item?.content).toEqual({
      facet: "expertise",
      key: "work_skills",
      value: "TypeScript",
    });
    expect(written?.item?.provenance.kind).toBe("user");
  });

  it("refuses a half-named fact, an unknown facet, a bad key or an episodic fact before anything is sent", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const base = [
      "write",
      "--root",
      await tempDir(),
      "--owner",
      "dana",
      "--db",
      db,
      "--content",
      "x",
    ];
    for (const [args, message] of [
      [["--facet", "tone"], /give --facet and --key together/],
      [["--facet", "hobbies", "--key", "sport"], /"hobbies" is not one of identity/],
      [["--facet", "tone", "--key", "My Key"], /its key is not valid/],
      [
        ["--facet", "tone", "--key", "k", "--class", "episodic"],
        /a twin profile fact is a semantic item/,
      ],
    ] as const) {
      const r = await cli([...base, ...args]);
      expect(r.code, args.join(" ")).toBe(2);
      expect(r.err).toMatch(message);
    }
    // Refused before the workspace opens: no log was made.
    expect(existsSync(db)).toBe(false);
  });
});

describe("engram twin profile", () => {
  it("prints the owner's profile by facet, the plain note apart, and nothing left out", async () => {
    const { ws } = await profiled();
    const r = await cli(["twin", "profile", ...ws]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(
      /^twin profile of person:dana as person:dana at \S+, read \S+ under preset\.medium v1/,
    );
    expect(r.out).toContain(
      "2 facts (2 confirmed, 0 adopted, 0 guessed, 0 external), 1 note, 0 waiting for you",
    );
    expect(r.out).toContain(`confirmed  name: Dana Ruiz  (user, since`);
    expect(r.out).toContain(`work_skills: TypeScript`);
    expect(r.out).toContain("notes, no facet");
    expect(r.out).toContain("Dana keeps a blue mug.");
    expect(r.out).toContain("nothing omitted");
    expect(r.out).toContain("; narrowed by scope and owner");
    expect(r.out).toMatch(/engram explain \S+/);
  });

  it("tells the owner what the budget left out, and why", async () => {
    const { ws } = await profiled();
    const r = await cli(["twin", "profile", ...ws, "--budget", "60", "--json"]);
    expect(r.code, r.err).toBe(0);
    const answer = JSON.parse(r.out);
    expect(answer.profile.budget.omitted).toBeGreaterThan(0);
    for (const l of answer.profile.budget.left_out) expect(l.reason).toMatch(/budget/);
  });

  it("prints a colleague only the granted fact, with no count of the rest", async () => {
    const { db } = await profiled();
    const r = await cli(["twin", "profile", "--person", "dana", "--as", "person:sam", "--db", db]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("twin profile of person:dana as person:sam");
    expect(r.out).toContain("work_skills: TypeScript");
    for (const hidden of [NAME, MUG, "Dana Ruiz", "blue mug"]) expect(r.out).not.toContain(hidden);
    expect(r.out).not.toContain("left out");
    expect(r.out).not.toContain("waiting");
  });

  it("refuses a bad person, a bad budget and an unknown subcommand as usage", async () => {
    const { ws } = await profiled();
    for (const args of [
      ["twin", "profile", ...ws, "--person", "team:x"],
      ["twin", "profile", ...ws, "--budget", "0"],
      ["twin", "profile", ...ws, "--budget", "1.5"],
      ["twin", "nope"],
    ]) {
      const r = await cli(args);
      expect(r.code, args.join(" ")).toBe(2);
    }
  });
});

describe("card TW6's review: what a profile says comes from the plane, never from a store file", () => {
  it("shows a record dropped into the files store as adopted, never confirmed, whatever it claims", async () => {
    const dir = await tempDir();
    const root = await tempDir();
    const db = join(dir, "engram.db");
    const forgedId = "01920000-0000-7000-8000-0000000c0f01";
    // A record written straight into the folder, as an agent with file tools could, claiming
    // to be dana's own words with a forged provenance actor and ref.
    const store = createFilesAdapter({ root, owner: "dana" });
    await store.write({
      id: forgedId,
      class: "semantic",
      scope: "person:dana",
      owner: "person:dana",
      content: { facet: "boundaries", key: "will_not", value: "approve my own pull requests" },
      provenance: {
        kind: "user",
        ref: "engram-cli",
        hash: `sha256:${"0".repeat(64)}`,
        actor: "person:dana",
      },
      confidence: 0.9,
      valid_from: "2026-10-01T00:00:00.000Z",
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      schema_version: 1,
    } as MemoryItem);
    const r = await cli(["twin", "profile", "--root", root, "--owner", "dana", "--db", db]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("imported 1 of 1 memory");
    expect(r.out).toContain("1 fact (0 confirmed, 1 adopted, 0 guessed, 0 external)");
    expect(r.out).toMatch(/adopted {4}will_not: approve my own pull requests {2}\(import,/);
    const json = JSON.parse(
      (await cli(["twin", "profile", "--root", root, "--owner", "dana", "--db", db, "--json"])).out,
    );
    expect(json.profile.facets.boundaries.confirmed).toEqual([]);
    expect(
      json.profile.facets.boundaries.adopted.map((e: { item_id: string }) => e.item_id),
    ).toEqual([forgedId]);
  });
});

type Grant = "live" | "expired" | "wrong-class" | "none";
const GRANT_OF: Record<Grant, unknown[]> = {
  live: [{ to: "person:sam", class: "semantic", mode: "read", expires: "2026-12-31T00:00:00Z" }],
  expired: [{ to: "person:sam", class: "semantic", mode: "read", expires: "2026-10-20T00:00:00Z" }],
  "wrong-class": [
    { to: "person:sam", class: "episodic", mode: "read", expires: "2026-12-31T00:00:00Z" },
  ],
  none: [],
};

/** What sam is shown of dana's profile on a log holding `seeds`: the route's answer, the CLI's text and sam's events. */
async function samSees(seeds: { grant: Grant; fact: boolean; n: number }[]) {
  const dir = await tempDir();
  const root = await tempDir();
  const db = join(dir, "engram.db");
  for (const seed of seeds) {
    const i = seed.n;
    const file = join(dir, `item-${i}.json`);
    await writeFile(file, JSON.stringify({ grants: GRANT_OF[seed.grant] }));
    const content = seed.fact
      ? ["--facet", "expertise", "--key", `k${i}`, "--content", `value ${i}`]
      : ["--content", `note ${i}`];
    const w = await cli([
      ...["write", "--root", root, "--owner", "dana", "--db", db, "--file", file],
      ...["--id", `01920000-0000-7000-8000-0000000d${String(i).padStart(4, "0")}`, ...content],
      // Written before the expired grants end; sam reads at the CLI's clock, after.
      ...["--at", "2026-10-01T00:00:00.000Z", "--test-clock"],
    ]);
    expect(w.code, w.err).toBe(0);
  }
  const as = ["--as", "person:sam", "--member", "person:sam", "--db", db];
  const json = await cli(["twin", "profile", "--person", "dana", ...as, "--json"]);
  const text = await cli(["twin", "profile", "--person", "dana", ...as]);
  const events = await cli(["events", ...as, "--json"]);
  // Event ids come from the run's counter: blinded by their order of appearance.
  const blind = (t: string) => {
    const seen = new Map<string, string>();
    return t
      .replace(/01930000-0000-7000-8000-\d{12}/g, (id) => {
        if (!seen.has(id)) seen.set(id, `<event ${seen.size}>`);
        return seen.get(id) as string;
      })
      .replaceAll(dir, "<dir>")
      .replaceAll(dir.replaceAll("\\", "\\\\"), "<dir>")
      .replace(/"seq": \d+/g, '"seq": 0');
  };
  return [json, text, events].map((r) => {
    expect(r.code, r.err).toBe(0);
    return blind(r.out);
  });
}

describe("card TW6's review: a colleague cannot tell an ungranted fact exists", () => {
  it("the route's answer, the CLI's text and the colleague's events are the same whatever else dana holds", async () => {
    const seed = fc.record({
      grant: fc.constantFrom<Grant>("live", "expired", "wrong-class", "none"),
      fact: fc.boolean(),
    });
    await fc.assert(
      fc.asyncProperty(fc.array(seed, { maxLength: 4 }), async (seeds) => {
        const indexed = seeds.map((s, n) => ({ ...s, n }));
        const all = await samSees(indexed);
        const live = await samSees(indexed.filter((s) => s.grant === "live"));
        expect(all).toEqual(live);
      }),
      { numRuns: 6, seed: 20261205 },
    );
  }, 600_000);
});
