// Card TW9's acceptance test: `engram twin interview`, driven by a scripted
// stdin on a scratch workspace under the twin profile, asks the fixed work
// interview one question at a time and writes each typed answer, verbatim,
// as one user-sourced profile fact of its facet through the plane: active
// and confirmed by default (the person typed it), held as a candidate with
// --candidate. An empty answer is skipped; /back goes back; quitting midway
// keeps what was answered, and the next run resumes at the first question
// with no answer, known from the profile itself; a re-answer (--again) is a
// new version of the same item. No model is reached: the CLI has none
// (AGENTS.md rule 4).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { INTERVIEW, type MemoryEvent } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cli, logEvents, REPO, tempDir } from "./helpers.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const QUESTIONS = INTERVIEW.questions;
const first = QUESTIONS[0];
const second = QUESTIONS[1];
const list = QUESTIONS.find((q) => q.answer === "list");
if (first === undefined || second === undefined || list === undefined)
  throw new Error("the interview has fewer questions than this test needs");

/** A scratch workspace under the twin profile, as dana. */
async function workspace() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const ws = ["--root", await tempDir(), "--owner", "dana", "--db", db, "--policy", TWIN];
  return { db, ws };
}

/** `engram twin interview` with the lines typed on stdin, one per element. */
const interview = (args: string[], typed: string[]) =>
  cli(["twin", "interview", ...args], {
    stdin: Readable.from(typed.map((l) => `${l}\n`)),
  });

/** The allowed writes in the log, in order. */
const writes = (db: string): MemoryEvent[] =>
  logEvents(db).filter((e) => e.op === "write" && e.decision === "allow");

describe("engram twin interview (card TW9's acceptance)", () => {
  it("asks one question at a time and writes each typed answer as one user-sourced fact of its facet", async () => {
    const { db, ws } = await workspace();
    const typed = QUESTIONS.slice(0, 2).flatMap((q) =>
      q.answer === "list"
        ? [`first answer to ${q.id}`, `second answer to ${q.id}`, ""]
        : [`answer to ${q.id}`],
    );
    const r = await interview(ws, [...typed, "/quit"]);
    expect(r.code, r.err).toBe(0);
    // One question at a time, in the script's order.
    const at1 = r.out.indexOf(first.question);
    const at2 = r.out.indexOf(second.question);
    expect(at1).toBeGreaterThanOrEqual(0);
    expect(at2).toBeGreaterThan(at1);
    expect(r.out).toContain(`[1/${QUESTIONS.length}]`);
    const written = writes(db);
    expect(written).toHaveLength(2);
    for (const [i, q] of [first, second].entries()) {
      const item = written[i]?.item;
      expect(item?.class).toBe("semantic");
      expect(item?.scope).toBe("person:dana");
      expect(item?.owner).toBe("person:dana");
      expect(item?.provenance.kind).toBe("user");
      expect(item?.provenance.actor).toBe("person:dana");
      expect(item?.status).toBe("active");
      expect(item?.content).toEqual({
        facet: q.facet,
        key: q.key,
        value:
          q.answer === "list"
            ? [`first answer to ${q.id}`, `second answer to ${q.id}`]
            : `answer to ${q.id}`,
      });
    }
  });

  it("takes the person's words verbatim: trimmed, a list split on lines, nothing else changed", async () => {
    const { db, ws } = await workspace();
    const at = QUESTIONS.indexOf(list);
    const skips = Array.from({ length: at }, () => "");
    const r = await interview(ws, [...skips, "  Postgres, mostly  ", "", "/quit"]);
    expect(r.code, r.err).toBe(0);
    const [w] = writes(db);
    expect(w?.item?.content).toEqual({
      facet: list.facet,
      key: list.key,
      value: ["Postgres, mostly"],
    });
  });

  it("skips an empty answer and writes nothing for it", async () => {
    const { db, ws } = await workspace();
    const r = await interview(ws, [
      "",
      second.answer === "list" ? "x" : "only the second",
      "",
      "/quit",
    ]);
    expect(r.code, r.err).toBe(0);
    const written = writes(db);
    expect(written).toHaveLength(1);
    expect((written[0]?.item?.content as { key: string } | undefined)?.key).toBe(second.key);
    expect(r.out).toMatch(/skipped/);
  });

  it("keeps what was answered when the person quits midway, and resumes at the first unanswered question", async () => {
    const { db, ws } = await workspace();
    const quit = await interview(ws, [
      first.answer === "list" ? "a" : "my role",
      ...(first.answer === "list" ? [""] : []),
      "/quit",
    ]);
    expect(quit.code, quit.err).toBe(0);
    expect(writes(db)).toHaveLength(1);
    // Ending the input is quitting too.
    const resumed = await interview(ws, []);
    expect(resumed.code, resumed.err).toBe(0);
    expect(resumed.out).toContain("1 answered");
    expect(resumed.out).not.toContain(first.question);
    expect(resumed.out).toContain(second.question);
    expect(writes(db)).toHaveLength(1);
  });

  it("goes back with /back, and a re-answer is a new version of the same item", async () => {
    const { db, ws } = await workspace();
    const one = (q: typeof first, text: string) => (q.answer === "list" ? [text, ""] : [text]);
    const r = await interview(ws, [
      ...one(first, "before"),
      "/back",
      ...one(first, "after"),
      "/quit",
    ]);
    expect(r.code, r.err).toBe(0);
    const written = writes(db);
    expect(written).toHaveLength(2);
    expect(written[1]?.item?.id).toBe(written[0]?.item?.id);
    expect(written[1]?.item?.version).toBe(2);
    const value = (written[1]?.item?.content as { value: unknown } | undefined)?.value;
    expect(value).toEqual(first.answer === "list" ? ["after"] : "after");
    // --again asks the answered questions too, showing the answer it would replace.
    const again = await interview([...ws, "--again"], [...one(first, "third"), "/quit"]);
    expect(again.code, again.err).toBe(0);
    expect(again.out).toContain(first.question);
    const last = writes(db).at(-1);
    expect(last?.item?.id).toBe(written[0]?.item?.id);
    expect(last?.item?.version).toBe(3);
  });

  it("holds each answer as a candidate with --candidate, waiting for the person", async () => {
    const { db, ws } = await workspace();
    const r = await interview(
      [...ws, "--candidate"],
      [first.answer === "list" ? "x" : "held", ...(first.answer === "list" ? [""] : []), "/quit"],
    );
    expect(r.code, r.err).toBe(0);
    const [w] = writes(db);
    expect(w?.item?.status).toBe("candidate");
    expect(w?.item?.provenance.kind).toBe("user");
  });

  it("ends with the profile it built by facet and the finish line", async () => {
    const { ws } = await workspace();
    const typed = QUESTIONS.flatMap((q) =>
      q.answer === "list" ? [`${q.id} one`, `${q.id} two`, ""] : [`${q.id} answer`],
    );
    const r = await interview(ws, typed);
    expect(r.code, r.err).toBe(0);
    const facets = new Set(QUESTIONS.map((q) => q.facet));
    expect(r.out).toContain(
      `your twin now knows ${QUESTIONS.length} things about you in ${facets.size} facets; nothing is shared until you grant it`,
    );
    for (const facet of facets) expect(r.out).toMatch(new RegExp(`^${facet}$`, "m"));
  });

  it("answers one question with --question and --answer, with no stdin", async () => {
    const { db, ws } = await workspace();
    const r = await cli([
      "twin",
      "interview",
      ...ws,
      "--question",
      list.id,
      "--answer",
      "one",
      "--answer",
      "two",
    ]);
    expect(r.code, r.err).toBe(0);
    const [w] = writes(db);
    expect(w?.item?.content).toEqual({ facet: list.facet, key: list.key, value: ["one", "two"] });
    const bad = await cli(["twin", "interview", ...ws, "--question", "nope", "--answer", "x"]);
    expect(bad.code).toBe(2);
  });

  it("shows the questions with --dry-run and opens no log", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const r = await cli(["twin", "interview", "--dry-run", "--db", db]);
    expect(r.code, r.err).toBe(0);
    for (const q of QUESTIONS) expect(r.out).toContain(q.question);
    expect(existsSync(db)).toBe(false);
  });

  it("reaches no model: no model package is in the CLI's dependencies, and every write is the person's", async () => {
    const pkg = JSON.parse(readFileSync(join(REPO, "packages/cli/package.json"), "utf8"));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies });
    for (const model of [
      "@engram/model",
      "@earendil-works/pi-ai",
      "@earendil-works/pi-coding-agent",
    ])
      expect(deps).not.toContain(model);
    const { db, ws } = await workspace();
    await interview(ws, [
      first.answer === "list" ? "x" : "y",
      ...(first.answer === "list" ? [""] : []),
      "/quit",
    ]);
    for (const e of logEvents(db).filter((e) => e.item !== null && e.item !== undefined))
      expect(e.item?.provenance.kind).toBe("user");
  });
});
