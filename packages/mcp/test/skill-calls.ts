// The skill's executable examples (card E8.19, ADR 0061 decision 10): every
// ```engram-call block in packages/mcp/skill/engram, parsed into calls a test
// runs through the MCP client. A block is a few `key: value` lines:
//
//   tool: memory_write
//   args: {"scope": "person:dana", "content": "One fact.", "ref": "user:said"}
//   expect: allow
//   save: fact=item_id
//
// `expect` is the outcome class: ok (a read-only answer), allow, deny, hold
// (a write stored as a candidate), plan (a confirm plan and its token),
// unknown (an id answered as unknown or unreadable), invalid, or
// not_implemented. `save` names values of the result's structured content
// (`name=path`, a dotted path, several comma-separated) that a later block
// uses as "$name" anywhere in its args. Blocks run in order within their
// loop: a loop is one `##` section of one file, and each loop gets a fresh
// workspace, on the medium preset unless the section holds a line
// `<!-- engram-call policy: {...} -->`, whose JSON is laid over medium's
// top-level keys (content guards on, for a loop that shows a hold). A line
// `<!-- engram-call facts: [...] -->` (card TW12) names profile facts the
// person stated themselves, at a terminal, before the loop: each written in
// the workspace as dana's own (source user) in her person scope, since no
// tool of the session can state a fact as the person. A line
// `<!-- engram-call procedure: {...} -->` (card TW42's review fix pass) names
// a procedural candidate's content ({body, tools}), written in dana's person
// scope as her agent's distilled candidate (source model) before the loop,
// since no tool of the session writes one: its id is saved as "$procedure"
// and a replay of it passing every held-out task as "$replay". A line
// `<!-- engram-call cli: [...] -->` (card TW22's review fix pass) marks a
// loop of the CLI's tools (memory_ingest and the rest of card E8.20's),
// which packages/cli/test/mcp-cli-tools.test.ts runs on the CLI's served
// MCP with the named repository files copied into its project folder by
// their base names; this package's test skips it. A line
// `<!-- engram-call asks: [{"asker": "person:sam", "question": "..."}] -->`
// (card TW17) names colleagues' asks of dana's twin made before the loop, each
// through card TW13's ask as that colleague (a member of team:x), its read id
// saved as "$ask1", "$ask2" and so on, since no tool of dana's session can ask
// as someone else.
// `<!-- engram-call asked: {"by": "person:sam", "question": "..."} -->` (card
// TW62) has a colleague ask dana a question before the loop, its id saved as
// "$question", since no tool of dana's session asks dana.
// `<!-- engram-call retrieval: "index" -->` (card GV5) builds the loop's
// workspace on the plane's text index, as engram serve --retrieval index does.
// `<!-- engram-call audience: [{"id": "person:sam", ...}] -->` (card GV34)
// names the actors the loop's workspace holds credentials for, as engram
// serve --keys or --audience-keys does, so memory_guard's audience ids
// resolve to them; any other id is refused.
// `<!-- engram-call gateway: true -->` (card GV36), in a loop of the CLI's
// tools, runs an engram gateway over the loop's workspace in front of a
// scripted upstream, named to the session as ENGRAM_GATEWAY_URL.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const SKILL_DIR = fileURLToPath(new URL("../skill/engram/", import.meta.url));

export const OUTCOMES = [
  "ok",
  "allow",
  "deny",
  "hold",
  "plan",
  "unknown",
  "invalid",
  "not_implemented",
  // Card TW7's review fix pass: a keyed write of a value its slot holds, a success with no event.
  "unchanged",
] as const;
export type Expect = (typeof OUTCOMES)[number];

export interface SkillCall {
  file: string;
  loop: string;
  line: number;
  tool: string;
  /** The args as written, "$name" placeholders not yet filled. */
  args: string;
  expect: Expect;
  save: { name: string; path: string }[];
}

export interface SkillLoop {
  file: string;
  name: string;
  /** Keys laid over the medium preset for this loop's workspace. */
  policy: Record<string, unknown>;
  /** Profile facts the person stated before the loop (card TW12). */
  facts: Record<string, unknown>[];
  /** A loop of the CLI's tools: repository files copied into the project (card TW22). */
  cli?: string[];
  /** A procedural candidate's content written before the loop (card TW42). */
  procedure?: Record<string, unknown>;
  /** Colleagues' asks of dana's twin before the loop (card TW17). */
  asks: { asker: string; question: string }[];
  /** A question a colleague asked the person before the loop (card TW62), saved as "$question". */
  asked?: { by: string; question: string };
  /** The loop's workspace on the plane's text index (card GV5). */
  retrieval?: "index";
  /** The actors an audience id resolves to in the loop's workspace (card GV34). */
  audience?: { id: string; level: string; memberships: string[] }[];
  /** A gateway runs over the loop's workspace (card GV36). */
  gateway?: true;
  calls: SkillCall[];
}

/** Every Markdown file of the skill, relative with forward slashes, SKILL.md first. */
export function skillFiles(dir = SKILL_DIR): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".md")) out.push(relative(dir, p).replaceAll("\\", "/"));
    }
  };
  walk(dir);
  return out.sort((a, b) => (a === "SKILL.md" ? -1 : b === "SKILL.md" ? 1 : a < b ? -1 : 1));
}

/** The loops of one file: its `##` sections that hold engram-call blocks, in order. */
export function parseCalls(file: string, text: string): SkillLoop[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const loops: SkillLoop[] = [];
  let loop = "";
  let policy: Record<string, unknown> = {};
  let facts: Record<string, unknown>[] = [];
  let cli: string[] | undefined;
  let procedure: Record<string, unknown> | undefined;
  let asks: { asker: string; question: string }[] = [];
  let asked: { by: string; question: string } | undefined;
  let retrieval: "index" | undefined;
  let audience: { id: string; level: string; memberships: string[] }[] | undefined;
  let gateway = false;
  let block: { start: number; body: string[] } | undefined;
  lines.forEach((line, i) => {
    if (block === undefined && line.startsWith("## ")) {
      loop = line.slice(3).trim();
      policy = {};
      facts = [];
      cli = undefined;
      procedure = undefined;
      asks = [];
      asked = undefined;
      retrieval = undefined;
      audience = undefined;
      gateway = false;
    }
    if (block === undefined && line.trim() === "<!-- engram-call gateway: true -->") gateway = true;
    const question = /^<!-- engram-call asked: (.*) -->$/.exec(line.trim());
    if (block === undefined && question !== null) asked = JSON.parse(question[1] as string);
    const over = /^<!-- engram-call policy: (.*) -->$/.exec(line.trim());
    if (block === undefined && over !== null) policy = JSON.parse(over[1] as string);
    const stated = /^<!-- engram-call facts: (.*) -->$/.exec(line.trim());
    if (block === undefined && stated !== null) facts = JSON.parse(stated[1] as string);
    const files = /^<!-- engram-call cli: (.*) -->$/.exec(line.trim());
    if (block === undefined && files !== null) cli = JSON.parse(files[1] as string);
    const distilled = /^<!-- engram-call procedure: (.*) -->$/.exec(line.trim());
    if (block === undefined && distilled !== null) procedure = JSON.parse(distilled[1] as string);
    const indexed = /^<!-- engram-call retrieval: (.*) -->$/.exec(line.trim());
    if (block === undefined && indexed !== null) retrieval = JSON.parse(indexed[1] as string);
    const heard = /^<!-- engram-call audience: (.*) -->$/.exec(line.trim());
    if (block === undefined && heard !== null) audience = JSON.parse(heard[1] as string);
    const askLine = /^<!-- engram-call asks: (.*) -->$/.exec(line.trim());
    if (block === undefined && askLine !== null) asks = JSON.parse(askLine[1] as string);
    if (block === undefined && line.trim() === "```engram-call") {
      block = { start: i + 1, body: [] };
      return;
    }
    // A fence that names engram-call in any other form would be skipped silently, its
    // example never run: refused (card E8.19's second review, N4).
    if (
      /^\s*(`{3,}|~{3,})/.test(line) &&
      /engram-call/i.test(line) &&
      line.trim() !== "```engram-call"
    )
      throw new Error(
        `${file}:${i + 1}: write the fence as \`\`\`engram-call exactly: ${line.trim()}`,
      );
    if (block !== undefined && line.trim() === "```") {
      const call = parseBlock(file, loop, block.start, block.body);
      let current = loops.at(-1);
      if (current === undefined || current.name !== loop) {
        current = {
          file,
          name: loop,
          policy,
          facts,
          asks,
          ...(cli === undefined ? {} : { cli }),
          ...(procedure === undefined ? {} : { procedure }),
          ...(asked === undefined ? {} : { asked }),
          ...(retrieval === undefined ? {} : { retrieval }),
          ...(audience === undefined ? {} : { audience }),
          ...(gateway ? { gateway: true as const } : {}),
          calls: [],
        };
        loops.push(current);
      }
      current.calls.push(call);
      block = undefined;
      return;
    }
    block?.body.push(line);
  });
  if (block !== undefined)
    throw new Error(`${file}:${block.start}: an engram-call block that does not close`);
  return loops;
}

function parseBlock(file: string, loop: string, line: number, body: string[]): SkillCall {
  const where = `${file}:${line}`;
  const fields: Record<string, string> = {};
  for (const l of body) {
    const m = /^(tool|args|expect|save):\s*(.*)$/.exec(l.trim());
    if (m === null)
      throw new Error(`${where}: a line that is not tool, args, expect or save: ${l}`);
    if (Object.hasOwn(fields, m[1] as string))
      throw new Error(`${where}: ${m[1]} is given twice in one block`);
    fields[m[1] as string] = (m[2] as string).trim();
  }
  if (fields.tool === undefined || fields.expect === undefined)
    throw new Error(`${where}: a block needs tool and expect`);
  if (!(OUTCOMES as readonly string[]).includes(fields.expect))
    throw new Error(`${where}: expect ${fields.expect} is not one of ${OUTCOMES.join(", ")}`);
  const args = fields.args ?? "{}";
  // The args parse once their placeholders are filled with any string.
  JSON.parse(fill(args, new Proxy({}, { get: () => "x", has: () => true })));
  const save = (fields.save ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "")
    .map((s) => {
      const [name, path] = s.split("=").map((x) => x.trim());
      if (!name || !path) throw new Error(`${where}: save ${s} is not name=path`);
      return { name, path };
    });
  return { file, loop, line, tool: fields.tool, args, expect: fields.expect as Expect, save };
}

/** `args` with every "$name" (a whole JSON string) replaced by the saved value. */
export function fill(args: string, saved: Record<string, unknown>): string {
  return args.replace(/"\$([A-Za-z_][A-Za-z0-9_]*)"/g, (_whole, name: string) => {
    if (!(name in saved)) throw new Error(`$${name} is not saved by an earlier block`);
    return JSON.stringify(saved[name]);
  });
}

/** The value at a dotted path of the structured content. */
export function at(value: unknown, path: string): unknown {
  let v = value;
  for (const key of path.split(".")) {
    if (v === null || typeof v !== "object") return undefined;
    v = Array.isArray(v) ? v[Number(key)] : (v as Record<string, unknown>)[key];
  }
  return v;
}

/**
 * The outcome class of a tool's answer, as an `expect` line names it: a
 * plan; an error's outcome; a write stored as a candidate is a hold; else
 * the plane's decision the answer names (its own `decision`, its `event`'s,
 * or for a supersede's accepted closes the one decision of every applied
 * close). A read-only tool with no decision is ok; a tool that changes state
 * must name a decision, with no fallback (card E8.19's second review, N5),
 * or answer a listing the plane says it answered (`answered: true`, no
 * event): twin_withholds lists, or appends a release or a resume's event, so
 * it is annotated as writing and its list is ok by that answer (TW11's
 * review, F5).
 */
export function classify(
  r: { isError: boolean; structured: Record<string, unknown> },
  readOnly: boolean,
): string {
  const s = r.structured;
  if (s.outcome === "plan") return "plan";
  if (r.isError) return typeof s.outcome === "string" ? s.outcome : "error";
  if (s.status === "candidate") return "hold";
  if (typeof s.decision === "string") return s.decision;
  const event = s.event as { decision?: unknown } | undefined;
  if (typeof event?.decision === "string") return event.decision;
  if (Array.isArray(s.applied) && s.applied.length > 0) {
    const decisions = new Set(
      (s.applied as { event?: { decision?: unknown } }[]).map((a) => a.event?.decision),
    );
    const [one] = decisions;
    if (decisions.size === 1 && typeof one === "string") return one;
  }
  if (s.answered === true && s.event === undefined) return "ok";
  // A CLI tool's answer (packages/cli answerOf) names its verdict and exit:
  // ok only when the command exited 0, so a FAILED or UNSIGNED verify is not
  // ok (GV18's review: the class read the verdict's presence alone).
  // A tool that runs no command (a signing key) names a verdict and no exit.
  if (typeof s.verdict === "string")
    return s.exit === 0 || s.exit === undefined
      ? "ok"
      : `verdict ${s.verdict} (exit ${String(s.exit)})`;
  return readOnly ? "ok" : "no decision";
}

/** Every loop of every file of the skill. */
export function skillLoops(dir = SKILL_DIR): SkillLoop[] {
  return skillFiles(dir).flatMap((f) => parseCalls(f, readFileSync(join(dir, f), "utf8")));
}
