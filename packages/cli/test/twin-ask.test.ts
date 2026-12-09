// Card TW13 at the CLI: `engram twin ask <person> <question>` is one call of
// POST /twin/ask as the actor, in process. A grantee is shown the item
// granted to it with the grant that admitted it, under the disclosure line,
// and exits 0; a person who shared nothing and one no one holds get the same
// refusal and exit 1; a malformed call is a usage error before the log opens.
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TWIN_STAMP_FORMAT, twinEvidenceAnswer, twinLabel } from "../../tag/src/index.ts";
import { twinAnswerShown } from "../src/twin-label.ts";
import { cli, logEvents, tempDir } from "./helpers.ts";

const SHARED = "01920000-0000-7000-8000-0000000d0001";
const KEPT = "01920000-0000-7000-8000-0000000d0002";

/** Dana's log: one note granted to sam, one kept. */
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
  const shared = await cli([
    "write",
    ...ws,
    "--id",
    SHARED,
    "--content",
    "The deploy runbook is in the wiki.",
    "--file",
    grant,
  ]);
  expect(shared.code, shared.err).toBe(0);
  const kept = await cli(["write", ...ws, "--id", KEPT, "--content", "My deploy password hint."]);
  expect(kept.code, kept.err).toBe(0);
  return { db, as: (who: string) => ["--as", who, "--member", who, "--db", db] };
}

describe("engram twin ask", () => {
  it("shows a grantee the item granted to it, the grant that admitted it and the disclosure", async () => {
    const { db, as } = await asked();
    const r = await cli([
      "twin",
      "ask",
      "dana",
      "Where",
      "is",
      "the",
      "deploy",
      "runbook?",
      ...as("person:sam"),
    ]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(
      /^twin of person:dana asked as person:sam under preset\.medium v1: 1 item of evidence, shared with you by grant until 2027-12-31T00:00:00\.000Z\n/,
    );
    expect(r.out).toContain("Evidence from person:dana's twin, read as person:sam");
    expect(r.out).toContain(`1. ${SHARED} v1 person:dana semantic, confirmed (user)`);
    expect(r.out).toContain("by grants[0]:person:sam until 2027-12-31T00:00:00.000Z");
    expect(r.out).toContain("The deploy runbook is in the wiki.");
    expect(r.out).not.toContain(KEPT);
    expect(r.out).not.toContain("password");
    // One read event, by sam, naming the one item; the question is not in it.
    const last = (await logEvents(db)).at(-1);
    expect(last).toMatchObject({ op: "read", actor: "person:sam", item_ids: [SHARED] });
    expect(JSON.stringify(last)).not.toContain("runbook");
  });

  it("answers --json with the evidence, the read event and the log", async () => {
    const { as } = await asked();
    const r = await cli(["twin", "ask", "person:dana", "deploy", ...as("person:sam"), "--json"]);
    expect(r.code, r.err).toBe(0);
    const a = JSON.parse(r.out);
    expect(a.evidence.items.map((i: { item_id: string }) => i.item_id)).toEqual([SHARED]);
    expect(a.event.id).toBe(a.evidence.read_id);
  });

  it("refuses alike a person who shared nothing and one no one holds, with exit 1", async () => {
    const { as } = await asked();
    const kim = await cli(["twin", "ask", "dana", "deploy", ...as("person:kim")]);
    const nobody = await cli(["twin", "ask", "nobody", "deploy", ...as("person:kim")]);
    expect(kim.code).toBe(1);
    expect(nobody.code).toBe(1);
    expect(kim.out).toContain("does not say whether nothing was shared");
    const neutral = (out: string, who: string) =>
      out
        .replaceAll(who, "<person>")
        // Card TW43: card TW15's label names the person by the id without person:.
        .replaceAll(who.replace(/^person:/, ""), "<name>")
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g, "<id>");
    expect(neutral(kim.out, "person:dana")).toBe(neutral(nobody.out, "person:nobody"));
  });

  it("is a usage error without a question or with a person that is no person scope, before the log opens", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    for (const argv of [
      ["twin", "ask", "dana"],
      ["twin", "ask"],
      ["twin", "ask", "team:x", "deploy"],
      // Card TW13's review: a bare --as would ask as an actor named "sam".
      ["twin", "ask", "dana", "deploy", "--as", "sam"],
    ]) {
      const r = await cli([...argv, "--db", db]);
      expect(r.code, argv.join(" ")).toBe(2);
      if (argv.includes("--as")) expect(r.err).toContain("--as sam is not a principal id");
    }
    expect(existsSync(db)).toBe(false);
  });

  // Card TW43: card TW15's label on the plain command too, as the terminal
  // interface's plain view shows it, and the stamp in --json.
  it("puts card TW15's label first in the answer, and the stamp in --json (card TW43)", async () => {
    const { as } = await asked();
    const r = await cli(["twin", "ask", "dana", "deploy", "runbook", ...as("person:sam")]);
    expect(r.code, r.err).toBe(0);
    expect(r.out.split("\n")[1]).toBe(`  ${twinLabel("evidence", "dana")}`);
    const refused = await cli(["twin", "ask", "nobody", "deploy", ...as("person:sam")]);
    expect(refused.out.split("\n")[1]).toBe(`  ${twinLabel("refusal", "nobody")}`);
    const j = JSON.parse(
      (await cli(["twin", "ask", "dana", "deploy", ...as("person:sam"), "--json"])).out,
    );
    expect(j.label).toBe(twinLabel("evidence", "dana"));
    expect(j.stamp).toMatchObject({
      format: TWIN_STAMP_FORMAT,
      path: "evidence",
      generated: false,
      read_id: j.evidence.read_id,
      cited_item_ids: [SHARED],
    });
  });

  // Card TW43's fix pass, finding 2: the command shows the label the route
  // carries (card TW17) over its own, through @engram/view's twinAnswerOf,
  // and refuses an answer whose label is not its own.
  it("prefers a label the route carries, and refuses one bound to another person (fix pass)", async () => {
    const { as } = await asked();
    const j = JSON.parse(
      (await cli(["twin", "ask", "dana", "deploy", ...as("person:sam"), "--json"])).out,
    );
    const response = { evidence: j.evidence, event: j.event, sync: null, policy: j.policy };
    // A response without the route's own answer (before card TW17): the label is built.
    expect(twinAnswerShown(response as never).label).toBe(twinLabel("evidence", "dana"));
    const carried = { ...twinEvidenceAnswer(j.evidence), label: "the route's label" };
    expect(twinAnswerShown({ ...response, answer: carried } as never).label).toBe(
      "the route's label",
    );
    const elsewhere = twinEvidenceAnswer({ ...j.evidence, person: "person:lee" });
    expect(() => twinAnswerShown({ ...response, answer: elsewhere } as never)).toThrow(
      /on behalf of person:lee/,
    );
  });
});
