// Card TW21's acceptance test: `engram ingest` over the synthetic agent
// sessions and chat exports in fixtures/ingest/sessions (every record
// invented, AGENTS.md rule 12). The person's own typed prompts are staged as
// `import` candidates, each naming its source's sha256 and its locator in
// `provenance.ref`; the agent's replies, its tool calls and their results,
// system prompts, instruction files and everything a harness put into a
// human's turn are not; a synthetic key planted in a prompt is held by the
// content guards' own rules, which the stage runs before the gate whatever
// the policy says (the review fix pass of card TW21, finding 4), and is
// never written; an
// unknown format or version is refused with a message naming it; `scan`
// writes nothing and prints counts per source and kind. Then the person
// accepts one staged prompt as its owner (ADR 0049) and grants it, which only
// the person's own words allow (ADR 0063, decision 4). The fixtures lie
// outside the harnesses' own folders, so each stage names --allow-outside
// (finding 8). A temporary home,
// project, files store and SQLite log; no network, no model.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type MemoryEvent, type MemoryItem, parsePolicy } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cli, logEvents, REPO, tempDir } from "../../cli/test/helpers.ts";

const SESSIONS = join(REPO, "fixtures/ingest/sessions");
const READERS = ["claude-code", "codex", "pi", "chatgpt-export", "claude-export"] as const;
const KNOWN = READERS.map((r) => join(SESSIONS, r));
const UNKNOWN = join(SESSIONS, "unknown");
const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const EXPIRES = "2027-01-01T00:00:00.000Z";

/** The prompts the person typed, one per row, each once. */
const OWN = [
  // Claude Code: a plain prompt (typed twice, staged once), one with an image,
  // one with a reminder the harness appended, and a `#` memory note.
  "Rename the parser's entry point to parseRecord and keep the old name as an alias.",
  "Our release branch is cut every second Tuesday; check that before tagging.",
  "I prefer small commits with one change each.",
  "Always run the linter before pushing a branch.",
  // Codex: two typed user messages.
  "Add a retry with backoff to the fetch helper, three attempts at most.",
  "Name retry helpers after the thing they retry, never retry1 or retry2.",
  // pi: a string prompt and a block prompt.
  "Prefer the existing logger over console output in new modules.",
  "Keep error messages in the imperative: say what to change.",
  // ChatGPT export: a text prompt and a multimodal one.
  "Draft a short note asking the team to move the demo to Thursday.",
  "Summarise the action items from the whiteboard photo in three bullets.",
  // Claude export: a block prompt, one beside an injected block, one with text only.
  "Keep my weekly status notes under two hundred words.",
  "Put blockers first in every status note.",
  "Sign the notes with my initials only.",
];
const KEY = "AKIAQWERTYUIOPASDFGH";

/** Text that is in the sources and is not the person's typing: none of it may be staged. */
const NOT_OWN = [
  "I'll search for parseRow first", // an agent's reply
  "The user wants a rename", // an agent's reasoning
  "src/load.ts:12", // a tool's result
  "British English", // CLAUDE.md, injected
  "Search the codebase for every caller", // a subagent's prompt, which the agent wrote
  "Cleared the conversation", // a command's output
  "DO NOT respond to these messages", // a harness caveat
  "Request interrupted", // a harness marker
  "ran out of context", // a compaction summary
  "Run the tests before you finish", // AGENTS.md, injected
  "<cwd>/synthetic/repo</cwd>", // Codex's environment context
  "exponential backoff", // Codex's agent
  "src/fetch.ts", // Codex's tool output
  "synthetic coding agent", // system prompts
  "Switching to the logger", // pi's agent
  "export const log", // pi's tool result
  "An extension's note", // pi's custom message
  "two style rules", // pi's compaction summary
  "Be brief", // ChatGPT custom instructions
  "Here is a draft", // ChatGPT's agent
  "Hidden context the app added", // ChatGPT hidden message
  "A pasted document someone else wrote", // a Claude export attachment
  "Today's date is", // claude.ai's injected block
  "Understood.", // Claude's agent
];

const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)],
  );
/** The sha256 of every known source file, by reader. */
const SOURCE_SHAS = new Map(
  READERS.map((r) => [r, new Set(filesUnder(join(SESSIONS, r)).map(sha256))] as const),
);

/** The twin profile with the content guards on: secrets blocked, personal data reviewed. */
function guardedPolicy(dir: string): string {
  const twin = parsePolicy(readFileSync(TWIN, "utf8"), "twin.yaml");
  const path = join(dir, "twin-guarded.yaml");
  // JSON is YAML: the policy loader reads this file as it reads twin.yaml.
  writeFileSync(
    path,
    JSON.stringify({
      ...twin,
      id: "fixture.twin-guarded",
      content_guards: { secrets: "block", pii: "review" },
    }),
  );
  return path;
}

async function place() {
  const home = await tempDir();
  const project = await tempDir();
  const db = join(home, ".engram", "engram.db");
  const root = join(project, "mem");
  mkdirSync(join(home, ".engram"), { recursive: true });
  mkdirSync(root);
  const policy = guardedPolicy(project);
  const store = ["--root", root, "--owner", "dana", "--db", db, "--policy", policy];
  return { home, project, db, root, store };
}

const allowedWrites = (db: string) =>
  logEvents(db).filter(
    (e): e is MemoryEvent & { item: MemoryItem } =>
      e.op === "write" && e.decision === "allow" && e.item !== null && e.item !== undefined,
  );

describe("engram ingest stage (card TW21)", () => {
  it("stages the person's own typed prompts as import candidates, each naming its source hash and locator", async () => {
    const p = await place();
    const run = await cli(["ingest", "stage", "--allow-outside", ...KNOWN, ...p.store, "--json"], {
      home: p.home,
      cwd: p.project,
    });
    // The planted key's row is left out by the screen, never written: the stage exits 0.
    expect(run.code, run.err).toBe(0);
    const items = allowedWrites(p.db).map((e) => e.item);
    expect(items.map((i) => i.content).sort()).toEqual([...OWN].sort());
    for (const item of items) {
      expect(item).toMatchObject({
        class: "semantic",
        status: "candidate",
        scope: "person:dana",
        owner: "person:dana",
        grants: [],
      });
      expect(item.provenance.kind).toBe("import");
      expect(item.provenance.actor).toBe("import:person:dana");
      const ref = /^ingest:([A-Za-z0-9._-]+)\/([a-z-]+)\/sha256:([0-9a-f]{64})#(.+)$/.exec(
        item.provenance.ref,
      );
      expect(ref, item.provenance.ref).not.toBeNull();
      const [, , source, hex, locator] = ref as RegExpExecArray;
      expect(READERS).toContain(source);
      // The hash is the source file's own, as read.
      expect(SOURCE_SHAS.get(source as (typeof READERS)[number])).toContain(hex);
      expect(locator?.length).toBeGreaterThan(0);
    }
    // One batch for the run, and one row per source and locator.
    const refs = items.map((i) => i.provenance.ref);
    expect(new Set(refs.map((r) => r.split("/")[0])).size).toBe(1);
    expect(new Set(refs).size).toBe(refs.length);
    const report = JSON.parse(run.out);
    expect(report).toMatchObject({
      staged: OWN.length,
      denied: 0,
      skipped: { screened: { "secret/aws-access-key": 1 } },
    });
  });

  it("stages none of the agent's replies, tool calls and results, system prompts and instruction files", async () => {
    const p = await place();
    await cli(["ingest", "stage", "--allow-outside", ...KNOWN, ...p.store], {
      home: p.home,
      cwd: p.project,
    });
    const written = logEvents(p.db)
      .filter((e) => e.op === "write")
      .map((e) => JSON.stringify(e.item ?? null))
      .join("\n");
    expect(written.length).toBeGreaterThan(0);
    for (const text of NOT_OWN) expect(written, text).not.toContain(text);
  });

  it("holds a planted key before the gate, never written or cached, under a policy with the guards on or off", async () => {
    for (const unguarded of [false, true]) {
      const p = await place();
      const policy = unguarded ? ["--policy", TWIN] : [];
      const run = await cli(
        [
          "ingest",
          "stage",
          "--allow-outside",
          join(SESSIONS, "claude-code"),
          ...p.store,
          ...policy,
          "--json",
        ],
        { home: p.home, cwd: p.project },
      );
      expect(run.code, run.err).toBe(0);
      const report = JSON.parse(run.out);
      expect(report.skipped.screened).toEqual({ "secret/aws-access-key": 1 });
      // No write of it was even tried, and the source cache does not keep it.
      for (const e of logEvents(p.db)) expect(JSON.stringify(e)).not.toContain(KEY);
      const cached = filesUnder(join(p.home, ".engram", "ingest")).map((f) =>
        readFileSync(f, "utf8"),
      );
      expect(cached.length).toBeGreaterThan(0);
      for (const text of cached) expect(text).not.toContain(KEY);
      expect(report.staged).toBe(4);
    }
  });

  it("refuses an unknown format or version with a message naming it, never guessed", async () => {
    const p = await place();
    const run = await cli(["ingest", "stage", "--allow-outside", UNKNOWN, ...p.store], {
      home: p.home,
      cwd: p.project,
    });
    expect(run.code).toBe(1);
    const said = run.out + run.err;
    expect(said).toMatch(/claude-code-telepathy\.jsonl: .*unknown entry type "telepathy"/);
    expect(said).toContain("2.1.0");
    expect(said).toMatch(/pi-version-4\.jsonl: .*version 4/);
    expect(said).toMatch(/notes\.jsonl: no reader recognises/);
    // Nothing of a refused file was staged, not even its prompt before the unknown entry.
    expect(logEvents(p.db).filter((e) => e.op === "write")).toEqual([]);
    const scan = await cli(["ingest", "scan", UNKNOWN], { home: p.home, cwd: p.project });
    expect(scan.code).toBe(0);
    expect(scan.out).toContain('unknown entry type "telepathy"');
  });

  it("scan writes nothing and prints counts per source and kind", async () => {
    const home = await tempDir();
    const project = await tempDir();
    const run = await cli(["ingest", "scan", ...KNOWN, "--json"], { home, cwd: project });
    expect(run.code, run.err).toBe(0);
    expect(readdirSync(home)).toEqual([]);
    expect(readdirSync(project)).toEqual([]);
    const report = JSON.parse(run.out) as {
      sources: { source: string; files: number; kinds: Record<string, number>; own: number }[];
      refused: unknown[];
    };
    expect(report.refused).toEqual([]);
    const by = new Map(report.sources.map((s) => [s.source, s]));
    expect([...by.keys()].sort()).toEqual([...READERS].sort());
    // Own typed prompts before the length floor and deduplication: Claude Code's
    // seven (the key's, "yes" and the repeat among them), two each elsewhere, three in Claude's export.
    expect(by.get("claude-code")?.own).toBe(7);
    expect(by.get("codex")?.own).toBe(2);
    expect(by.get("pi")?.own).toBe(2);
    expect(by.get("chatgpt-export")?.own).toBe(2);
    expect(by.get("claude-export")?.own).toBe(3);
    expect(by.get("claude-code")?.kinds).toMatchObject({ reply: 2, tool_call: 1, tool_result: 1 });
    expect(by.get("codex")?.kinds).toMatchObject({ instructions: 1, tool_call: 1, tool_result: 1 });
    const text = await cli(["ingest", "scan", ...KNOWN], { home, cwd: project });
    expect(text.out).toMatch(/claude-code\s+1 file/);
    expect(text.out).toContain("nothing written");
  });

  it("the person accepts a staged prompt as its owner and grants it: their own words can be shared", async () => {
    const p = await place();
    await cli(["ingest", "stage", "--allow-outside", join(SESSIONS, "pi"), ...p.store], {
      home: p.home,
      cwd: p.project,
    });
    const item = allowedWrites(p.db)
      .map((e) => e.item)
      .find((i) => i.content === OWN[6]) as MemoryItem;
    const as = ["--as", "person:dana", "--member", "person:dana"];
    const accepted = await cli(
      ["promote", item.id, "--to", "person:dana", "--review", ...p.store, ...as],
      {
        home: p.home,
        cwd: p.project,
      },
    );
    expect(accepted.code, accepted.out).toBe(0);
    const granted = await cli(
      [
        ...["grants", item.id, "--add", `person:bob,class=semantic,mode=read,expires=${EXPIRES}`],
        ...p.store,
        ...as,
      ],
      { home: p.home, cwd: p.project },
    );
    expect(granted.code, granted.out).toBe(0);
    const bob = await cli(
      ["read", "--item", item.id, ...p.store, "--as", "person:bob", "--member", "person:bob"],
      { home: p.home, cwd: p.project },
    );
    expect(bob.out).toContain("existing logger");
    expect(existsSync(join(p.home, ".engram", "ingest"))).toBe(true);
  });
});
