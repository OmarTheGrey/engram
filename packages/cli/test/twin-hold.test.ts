// Card TW18 at the CLI: `engram twin hold [list] | mark | unmark` (the
// person's review-first marks), `engram twin held [list] | release | edit |
// decline` (the answers held for the person) and `engram twin delivered`
// (the asker's deliveries), each one call of the generated client in
// process, and `engram review list` showing a held answer. Under a policy
// whose approval block routes person scopes to their owner, dana marks
// sam's asks review-first; her twin's answer to sam's ask then waits in her
// queue; she edits and releases it, and sam is given the text; a second is
// declined, and sam is given the one refusal, never dana's reason. Anyone
// else's act is refused as for an id the log never held (exit 1).
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadPreset, twinRefusal } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cli, logEvents, tempDir } from "./helpers.ts";

const SHARED = "01920000-0000-7000-8000-0000000f0001";
const QUESTION = ["Where", "is", "the", "deploy", "runbook?"];

/** Dana's log under medium with an approval route for person scopes; one note granted to sam. */
async function routed(withRoute = true) {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const root = await tempDir();
  const policy = join(dir, "policy.json");
  const medium = loadPreset("medium");
  await writeFile(
    policy,
    JSON.stringify({
      ...medium,
      id: "fixture.holds",
      ...(withRoute
        ? {
            approval: {
              routes: [{ scope: "person", approvers: ["owner"], expires_after: 7 * 86_400 }],
            },
          }
        : {}),
    }),
  );
  const ws = ["--root", root, "--owner", "dana", "--db", db, "--policy", policy];
  const grant = join(dir, "grant.json");
  await writeFile(
    grant,
    JSON.stringify({
      grants: [
        { to: "person:sam", class: "semantic", mode: "read", expires: "2027-12-31T00:00:00.000Z" },
      ],
    }),
  );
  const w = await cli([
    ...["write", ...ws, "--id", SHARED, "--content", "The deploy runbook is in the wiki."],
    ...["--file", grant],
  ]);
  expect(w.code, w.err).toBe(0);
  const as = (who: string) => ["--as", who, "--member", who, "--db", db, "--policy", policy];
  /** Dana deciding: her twin's record is written to her store, so her store's flags too. */
  const dana = () => [...ws, "--as", "person:dana", "--member", "person:dana"];
  /** Sam asks dana's twin; dana's twin answers in prose citing the shared note. */
  const askAndAnswer = async () => {
    const ask = await cli(["twin", "ask", "dana", ...QUESTION, ...as("person:sam"), "--json"]);
    expect(ask.code, ask.err).toBe(0);
    const readId = JSON.parse(ask.out).evidence.read_id as string;
    const answer = await cli([
      ...[
        "twin",
        "answer",
        readId,
        "--reply",
        `Dana's twin: the runbook is in the wiki [${SHARED}].`,
      ],
      ...["--model", "local/qwen3", ...dana(), "--json"],
    ]);
    return { readId, answer };
  };
  return { db, as, dana, askAndAnswer };
}

/** The held answer dana's queue lists last. */
async function lastHeld(dana: string[]) {
  const r = await cli(["twin", "held", ...dana, "--json"]);
  expect(r.code, r.err).toBe(0);
  const held = JSON.parse(r.out).held as { item_id: string; version: number; state: string }[];
  return held.at(-1) as { item_id: string; version: number; state: string };
}

describe("engram twin hold", () => {
  it("lists no marks, marks sam's asks review-first once, and answers a second mark unchanged", async () => {
    const { db, dana } = await routed();
    const none = await cli(["twin", "hold", ...dana()]);
    expect(none.code, none.err).toBe(0);
    expect(none.out).toContain("review-first marks of person:dana's twin: 0 marks");
    const before = (await logEvents(db)).length;
    const mark = await cli(["twin", "hold", "mark", "--asker", "person:sam", ...dana()]);
    expect(mark.code, mark.err).toBe(0);
    expect(mark.out).toContain("policy engram/hold/mark");
    expect(mark.out).toMatch(/mark [0-9a-f-]{36}: asker person:sam/);
    expect(await logEvents(db)).toHaveLength(before + 1);
    const again = await cli(["twin", "hold", "--asker", "person:sam", ...dana()]);
    expect(again.code, again.err).toBe(0);
    expect(again.out).toMatch(/^unchanged: /);
    expect(await logEvents(db)).toHaveLength(before + 1);
    const listed = await cli(["twin", "hold", "list", ...dana(), "--json"]);
    const marks = JSON.parse(listed.out).marks as { id: string; asker: string }[];
    expect(marks.map((m) => m.asker)).toEqual(["person:sam"]);
  });

  it("is refused without an approval route, and another's clearing is refused as an unknown mark", async () => {
    const off = await routed(false);
    const denied = await cli(["twin", "hold", "mark", "--all", ...off.dana()]);
    expect(denied.code).toBe(1);
    expect(denied.out).toContain("policy engram/approval/off");
    const { as, dana } = await routed();
    const mark = await cli(["twin", "hold", "mark", "--facet", "projects", ...dana(), "--json"]);
    const id = JSON.parse(mark.out).mark.id as string;
    const sams = await cli(["twin", "hold", "unmark", id, ...as("person:sam")]);
    expect(sams.code).toBe(1);
    expect(sams.out).toContain("policy engram/hold/unknown");
    const cleared = await cli(["twin", "hold", "unmark", id, ...dana()]);
    expect(cleared.code, cleared.err).toBe(0);
    expect(cleared.out).toContain("policy engram/hold/unmark");
  });

  it("refuses a call it cannot make before the log is opened (exit 2)", async () => {
    for (const [argv, words] of [
      [["twin", "hold", "mark"], "--facet <facet>, --asker <id> or --all, one of them"],
      [["twin", "hold", "mark", "--all", "--facet", "projects"], "one of them"],
      [["twin", "hold", "list", "--all"], "--all is mark's"],
      [["twin", "hold", "unmark", "x"], "give exactly one mark id"],
      [["twin", "hold", "mark", "--facet", "hobbies"], "--facet hobbies is not a facet"],
      [["twin", "hold", "mark", "--asker", "sam"], "is not a principal id"],
      [["twin", "hold", "forget"], "give a subcommand: engram twin hold"],
    ] as const) {
      const r = await cli([...argv, "--db", ":memory:"]);
      expect(r.code, argv.join(" ")).toBe(2);
      expect(r.err, argv.join(" ")).toContain(words);
    }
  });
});

describe("engram twin held and engram twin delivered", () => {
  it("holds dana's twin's answer to sam, shows it to dana alone, and gives sam the edited text on release", async () => {
    const { db, as, dana, askAndAnswer } = await routed();
    expect((await cli(["twin", "hold", "mark", "--asker", "person:sam", ...dana()])).code).toBe(0);
    await askAndAnswer();
    // The queue shows it, recognisably, with the command that releases it.
    const queue = await cli(["review", "list", ...dana()]);
    expect(queue.code, queue.err).toBe(0);
    const held = await lastHeld(dana());
    expect(held.state).toBe("pending");
    expect(queue.out).toContain(
      `pending held answer ${held.item_id} v${held.version} to person:sam`,
    );
    expect(queue.out).toContain("the runbook is in the wiki");
    expect(queue.out).toContain(`release with engram twin held release ${held.item_id}`);
    // Dana's list: the text as plain text, the asker, the citation as it stands.
    const list = await cli(["twin", "held", ...dana()]);
    expect(list.code, list.err).toBe(0);
    expect(list.out).toContain(`pending ${held.item_id} v${held.version} to person:sam`);
    expect(list.out).toContain(`${SHARED}: The deploy runbook is in the wiki.`);
    expect(list.out).toContain(`release it: engram twin held release ${held.item_id}`);
    // Nothing is given to sam while it waits, and sam sees none of dana's queue.
    const waiting = await cli(["twin", "delivered", ...as("person:sam")]);
    expect(waiting.code, waiting.err).toBe(0);
    expect(waiting.out).toContain("given to person:sam: 0 answers");
    const samsList = await cli(["twin", "held", ...as("person:sam"), "--json"]);
    expect(JSON.parse(samsList.out).held).toEqual([]);
    // Sam may not release it: refused as for an id the log never held.
    const sams = await cli(["twin", "held", "release", held.item_id, ...as("person:sam")]);
    expect(sams.code).toBe(1);
    expect(sams.out).toContain("policy engram/hold/unknown");
    // Dana's own words, then the release pinned to the version she reviewed.
    const edit = await cli([
      ...[
        "twin",
        "held",
        "edit",
        held.item_id,
        "--answer",
        `Ask in the wiki: the runbook [${SHARED}].`,
      ],
      ...["--reviewed-version", String(held.version), ...dana()],
    ]);
    expect(edit.code, edit.err).toBe(0);
    expect(edit.out).toMatch(/^edited: /);
    expect(edit.out).toContain("Ask in the wiki: the runbook");
    const edited = await lastHeld(dana());
    expect(edited.version).toBeGreaterThan(held.version);
    const stale = await cli([
      ...["twin", "held", "release", held.item_id, "--reviewed-version", String(held.version)],
      ...dana(),
    ]);
    expect(stale.code).toBe(1);
    expect(stale.out).toContain("policy engram/approval/stale");
    const before = (await logEvents(db)).length;
    const release = await cli([
      ...["twin", "held", "release", held.item_id, "--reviewed-version", String(edited.version)],
      ...dana(),
    ]);
    expect(release.code, release.err).toBe(0);
    expect(release.out).toMatch(/^released: /);
    expect(release.out).toContain("the text its asker is given:");
    expect(release.out).toContain("Ask in the wiki: the runbook");
    expect((await logEvents(db)).length).toBeGreaterThan(before);
    // Sam is given a copy of the text, never the item.
    const given = await cli(["twin", "delivered", ...as("person:sam")]);
    expect(given.code, given.err).toBe(0);
    expect(given.out).toContain("given to person:sam: 1 answer");
    expect(given.out).toContain("released at");
    expect(given.out).toContain("Ask in the wiki: the runbook");
    expect(given.out).not.toContain(held.item_id);
    // The queue reads it released.
    expect((await cli(["review", "list", ...dana()])).out).toContain(
      `released held answer ${held.item_id}`,
    );
  });

  it("declines a held answer: sam is given the one refusal, never dana's reason", async () => {
    const { as, dana, askAndAnswer } = await routed();
    expect((await cli(["twin", "hold", "mark", "--all", ...dana()])).code).toBe(0);
    await askAndAnswer();
    const held = await lastHeld(dana());
    const declined = await cli([
      ...["twin", "held", "decline", held.item_id, "--note", "not for sam yet"],
      ...dana(),
    ]);
    expect(declined.code, declined.err).toBe(0);
    expect(declined.out).toContain("policy engram/approval/refused");
    const given = await cli(["twin", "delivered", ...as("person:sam")]);
    expect(given.code, given.err).toBe(0);
    expect(given.out).toContain("refused at");
    expect(given.out).toContain(twinRefusal("person:dana", "person:sam"));
    expect(given.out).not.toContain("not for sam yet");
    expect((await lastHeld(dana())).state).toBe("denied");
    // Card TW18's fix pass: a decline reads as an expiry would, naming no
    // event, timed at when the answer was first held.
    const shown = await cli(["twin", "delivered", ...as("person:sam"), "--json"]);
    const [refusal] = JSON.parse(shown.out).deliveries as Record<string, unknown>[];
    expect(refusal).toMatchObject({ state: "refused", delivery_id: null, text: null });
    expect(given.out).not.toContain("event");
  });

  it("lists an ask whose answer awaits dana's review apart, with the commands that decide it, never as one to answer", async () => {
    const { dana, askAndAnswer } = await routed();
    expect((await cli(["twin", "hold", "mark", "--asker", "person:sam", ...dana()])).code).toBe(0);
    const { readId } = await askAndAnswer();
    const held = await lastHeld(dana());
    const listed = await cli(["twin", "answer", ...dana()]);
    expect(listed.code, listed.err).toBe(0);
    const [head, ...rest] = listed.out.split(
      "awaiting your review, not to be answered again: 1 ask",
    );
    expect(rest).toHaveLength(1);
    // Not among the asks waiting for an answer.
    expect(head).toContain("0 asks of person:dana's twin with no answer yet");
    expect(head).not.toContain(readId);
    const awaiting = rest.join("");
    expect(awaiting).toContain(`${readId}  person:sam at`);
    expect(awaiting).toContain(`its answer is held as ${held.item_id} v${held.version}`);
    expect(awaiting).toContain(
      `release it: engram twin held release ${held.item_id} --reviewed-version ${held.version}`,
    );
    expect(awaiting).toContain(`decline it: engram twin held decline ${held.item_id}`);
    expect(listed.out).not.toContain("runbook?");
    const json = await cli(["twin", "answer", ...dana(), "--json"]);
    const body = JSON.parse(json.out) as { asks: unknown[]; awaiting_review: unknown[] };
    expect(body.asks).toEqual([]);
    expect(body.awaiting_review).toEqual([
      expect.objectContaining({ read_id: readId, asker: "person:sam", item_id: held.item_id }),
    ]);
  });

  it("refuses a call it cannot make before the log is opened (exit 2)", async () => {
    const id = "01920000-0000-7000-8000-0000000f0999";
    for (const [argv, words] of [
      [["twin", "held", "edit", id], "give the answer in your words with --answer"],
      [["twin", "held", "decline", id], "give the decline's reason with --note"],
      [["twin", "held", "release", id, "--note", "x"], "--note is decline's"],
      [["twin", "held", "release"], "give exactly one held answer's id"],
      [["twin", "held", "release", id, "--reviewed-version", "0"], "is not an item version"],
      [["twin", "held", "list", id], "engram twin held list takes no item id"],
      [["twin", "held", "forget"], "give a subcommand: engram twin held"],
    ] as const) {
      const r = await cli([...argv, "--db", ":memory:"]);
      expect(r.code, argv.join(" ")).toBe(2);
      expect(r.err, argv.join(" ")).toContain(words);
    }
  });
});
