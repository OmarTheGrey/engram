// Card TW6 at the CLI: `engram write --facet --key` adds a fact to the
// writer's own twin profile, checked by core's record check before anything
// is sent; `engram twin profile` prints the profile by facet as the actor
// may see it, the owner's with what the budget left out, a colleague's with
// only what was granted to it.
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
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
    expect(r.out).toContain("2 facts (2 confirmed, 0 guessed, 0 external), 1 other item");
    expect(r.out).toContain(`confirmed  name: Dana Ruiz  (user, since`);
    expect(r.out).toContain(`work_skills: TypeScript`);
    expect(r.out).toContain("not facts, by class");
    expect(r.out).toContain("Dana keeps a blue mug.");
    expect(r.out).toContain("nothing left out");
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
