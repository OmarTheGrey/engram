// Card TW14 at the CLI: `engram twin disclosures [--item <id>]` is one call
// of POST /twin/disclosures as the actor, in process. Dana's record shows
// sam's read and sam's ask of her twin, with who, how verified, when, the
// item and the grant, and nothing of the question or of the item she kept;
// nothing is appended; one item's record answers alike for an item that is
// not hers and one never held; a role context is answered nothing (exit 1).
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cli, logEvents, tempDir } from "./helpers.ts";

const SHARED = "01920000-0000-7000-8000-0000000e0001";
const KEPT = "01920000-0000-7000-8000-0000000e0002";
const NEVER = "01920000-0000-7000-8000-0000000e0777";

/** Dana's log: one note granted to sam, one kept; sam reads and asks her twin. */
async function told() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const root = await tempDir();
  const ws = ["--root", root, "--owner", "dana", "--db", db];
  const grant = join(dir, "grant.json");
  await writeFile(
    grant,
    JSON.stringify({
      grants: [
        { to: "person:sam", class: "semantic", mode: "read", expires: "2027-12-31T00:00:00.000Z" },
      ],
    }),
  );
  const write = async (argv: string[]) => {
    const r = await cli(["write", ...ws, ...argv]);
    expect(r.code, r.err).toBe(0);
  };
  await write(["--id", SHARED, "--content", "The deploy runbook is in the wiki.", "--file", grant]);
  await write(["--id", KEPT, "--content", "My deploy password hint."]);
  const as = (who: string) => ["--as", who, "--member", who, "--db", db];
  // A read of her profile through her grant (a read narrowed to her items; no store folder).
  const read = await cli(["twin", "profile", "--person", "person:dana", ...as("person:sam")]);
  expect(read.code, read.err).toBe(0);
  const ask = await cli([
    "twin",
    "ask",
    "dana",
    "Where",
    "is",
    "the",
    "runbook?",
    ...as("person:sam"),
  ]);
  expect(ask.code, ask.err).toBe(0);
  return { db, as };
}

describe("engram twin disclosures", () => {
  it("shows the owner who was told what, how verified, when and under which grant; never the question", async () => {
    const { db, as } = await told();
    const before = (await logEvents(db)).length;
    const r = await cli(["twin", "disclosures", ...as("person:dana")]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(
      /^person:dana's record of what was told to whom: 1 read through your grants and 1 ask of your twin \(0 refused\), by 1 reader\n/,
    );
    expect(r.out).toContain("person:sam read 1 of your items (unattested; read ");
    expect(r.out).toContain(
      "person:sam asked your twin and was given 1 of your items (unattested; ask ",
    );
    expect(r.out).toContain(
      `${SHARED} v1 person:dana semantic, by your grant to person:sam until 2027-12-31T00:00:00.000Z, still shared: The deploy runbook is in the wiki.`,
    );
    expect(r.out).not.toContain(KEPT);
    expect(r.out).not.toContain("password");
    expect(r.out).not.toContain("Where");
    // Viewing the record appends nothing.
    expect(await logEvents(db)).toHaveLength(before);
  });

  it("answers --json with the record, and one item's record alike for an item that is not hers and one never held", async () => {
    const { as } = await told();
    const all = JSON.parse(
      (await cli(["twin", "disclosures", ...as("person:dana"), "--json"])).out,
    );
    expect(all.answered).toBe(true);
    expect(all.entries.map((e: { kind: string }) => e.kind)).toEqual(["read", "ask"]);
    const one = async (id: string) =>
      (await cli(["twin", "disclosures", "--item", id, ...as("person:sam"), "--json"])).out
        .replaceAll(id, "<id>")
        .replace(/"log":.*$/s, "");
    expect(await one(SHARED)).toBe(await one(NEVER));
  });

  it("answers nothing, with exit 1, outside the actor's own person context", async () => {
    const { db } = await told();
    const r = await cli([
      "twin",
      "disclosures",
      "--as",
      "person:dana",
      "--level",
      "role",
      "--member",
      "role:rm",
      "--db",
      db,
    ]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("only from its own person context");
    expect(r.out).not.toContain(SHARED);
  });

  it("is a usage error for a bare --as, before the log opens", async () => {
    const dir = await tempDir();
    const r = await cli(["twin", "disclosures", "--as", "dana", "--db", join(dir, "engram.db")]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--as dana is not a principal id");
  });
});
