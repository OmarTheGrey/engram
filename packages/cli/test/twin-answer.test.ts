// Card TW17 at the CLI: `engram twin answer <read-id> [<question>]` is one
// call of POST /twin/answer/evidence as the actor, in process: the evidence a
// colleague's ask of the actor's twin was given, and with the question the
// answer contract to compose under; nothing is appended. With --reply and
// --model it is one call of POST /twin/answer: core's citation check, the AI
// label and the stamp, and the answer given recorded as model content of the
// actor's own scope (exit 0), or, with --check, nothing recorded. Any read id
// that is no ask of the actor's twin by another is refused alike (exit 1).
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cli, logEvents, tempDir } from "./helpers.ts";

const SHARED = "01920000-0000-7000-8000-0000000e0001";
const KEPT = "01920000-0000-7000-8000-0000000e0002";
const QUESTION = ["Where", "is", "the", "deploy", "runbook", "for", "the", "zanzibar", "launch?"];

/** Dana's log: one note granted to sam, one kept; sam asks her twin. */
async function asked() {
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
  for (const [id, content, extra] of [
    [SHARED, "The deploy runbook is in the wiki.", ["--file", grant]],
    [KEPT, "My deploy password hint.", []],
  ] as const) {
    const w = await cli(["write", ...ws, "--id", id, "--content", content, ...extra]);
    expect(w.code, w.err).toBe(0);
  }
  const as = (who: string) => ["--as", who, "--member", who, "--db", db];
  const ask = await cli(["twin", "ask", "dana", ...QUESTION, ...as("person:sam"), "--json"]);
  expect(ask.code, ask.err).toBe(0);
  const readId = JSON.parse(ask.out).evidence.read_id as string;
  /** Dana answering: the record is written to her store, so her store's flags too. */
  const dana = () => [...ws, "--as", "person:dana", "--member", "person:dana"];
  return { db, as, readId, dana };
}

describe("engram twin answer", () => {
  it("shows dana the evidence sam's ask was given, and the contract with the question; nothing appended", async () => {
    const { db, as, readId } = await asked();
    const before = (await logEvents(db)).length;
    const r = await cli(["twin", "answer", readId, ...QUESTION, ...as("person:dana")]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain(`the evidence of person:sam's ask ${readId} of person:dana's twin`);
    expect(r.out).toContain("The deploy runbook is in the wiki.");
    expect(r.out).not.toContain("password");
    expect(r.out).toContain("The answer contract:");
    expect(r.out).toContain("Cite every claim");
    expect(r.out).toContain(`then: engram twin answer ${readId} --reply`);
    expect(await logEvents(db)).toHaveLength(before);
  });

  it("records cited prose as dana's twin's answer, labelled, and prints the text to give", async () => {
    const { db, readId, dana } = await asked();
    const check = await cli([
      ...[
        "twin",
        "answer",
        readId,
        "--reply",
        `Dana's twin: the runbook is in the wiki [${SHARED}].`,
      ],
      ...["--model", "local/qwen3", "--check", ...dana()],
    ]);
    expect(check.code, check.err).toBe(0);
    expect(check.out).toMatch(/^checked: /);
    const before = (await logEvents(db)).length;
    const r = await cli([
      ...[
        "twin",
        "answer",
        readId,
        "--reply",
        `Dana's twin: the runbook is in the wiki [${SHARED}].`,
      ],
      ...["--model", "local/qwen3", ...dana()],
    ]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(/^answered: /);
    expect(r.out).toContain(`cited ${SHARED}`);
    expect(r.out).toContain(
      "An AI twin of dana wrote this from what dana shared with you. dana has not reviewed it.",
    );
    const events = await logEvents(db);
    expect(events).toHaveLength(before + 1);
    const recorded = events.at(-1) as { op: string; item: { provenance: { kind: string } } };
    expect(recorded.op).toBe("write");
    expect(recorded.item.provenance.kind).toBe("model");
    expect(JSON.stringify(events)).not.toContain("zanzibar");
  });

  it("gives the one refusal for prose that cites nothing, and refuses alike an ask that is not dana's to answer", async () => {
    const { as, readId, dana } = await asked();
    const uncited = await cli([
      ...["twin", "answer", readId, "--reply", "Dana's twin thinks it moved."],
      ...["--model", "m/x", ...dana()],
    ]);
    expect(uncited.code, uncited.err).toBe(0);
    expect(uncited.out).toMatch(/^refused: /);
    expect(uncited.out).toContain("An AI system sent this reply about dana.");
    // Sam's own ask is not his to answer; neither is a read id no ask holds.
    const sams = await cli(["twin", "answer", readId, ...as("person:sam")]);
    const none = await cli([
      ...["twin", "answer", "01920000-0000-7000-8000-0000000e0999"],
      ...as("person:dana"),
    ]);
    expect(sams.code).toBe(1);
    expect(none.code).toBe(1);
    expect(sams.out).toContain(`no ask ${readId} of person:sam's twin to answer`);
  });

  // Card TW17's review: with no read id, the asks waiting; one answer per ask unless it supersedes.
  it("lists the asks waiting with no read id, refuses a second answer, and supersedes the first", async () => {
    const { as, readId, dana } = await asked();
    const listed = await cli(["twin", "answer", ...as("person:dana")]);
    expect(listed.code, listed.err).toBe(0);
    expect(listed.out).toContain(`${readId}  person:sam at`);
    expect(listed.out).not.toContain("zanzibar");
    const answer = [
      ...["twin", "answer", readId, ...QUESTION, "--reply", `Dana's twin: the wiki [${SHARED}].`],
      ...["--model", "m/x"],
    ];
    const first = await cli([...answer, ...dana(), "--json"]);
    expect(first.code, first.err).toBe(0);
    const firstId = JSON.parse(first.out).item_id as string;
    const again = await cli([...answer, ...dana()]);
    expect(again.code).toBe(1);
    expect(again.out).toContain(firstId);
    const next = await cli([...answer, "--supersedes", firstId, ...dana()]);
    expect(next.code, next.err).toBe(0);
    expect(next.out).toMatch(/^answered: /);
    const none = await cli(["twin", "answer", ...as("person:dana")]);
    expect(none.out).not.toContain(readId);
  });

  it("is a usage error with --model but no --reply, or a bare --as", async () => {
    for (const args of [
      ["twin", "answer", "01920000-0000-7000-8000-0000000e0999", "--model", "m/x"],
      ["twin", "answer", "01920000-0000-7000-8000-0000000e0999", "--reply", "x"],
      ["twin", "answer", "01920000-0000-7000-8000-0000000e0999", "--as", "dana"],
    ]) {
      const r = await cli(args);
      expect(r.code, args.join(" ")).toBe(2);
    }
  });
});
