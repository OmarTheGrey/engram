// Card PC4 (ADR 0054, decision 3): no sentence says more than its evidence
// tier. Greps the files research/configs/claims.json names under `scan`
// (README.md, the positioning, the results register, the thesis drafts and
// the current log entries among them) for each phrasing that is refused today,
// case-insensitive, and fails on a hit. A phrasing implies a tier (or a
// confirmatory test, which no claim reaches: a pilot decides nothing) and is
// refused while a claim it is about sits below that tier, the rule
// research/scripts/claims_ledger.py applies and documents in
// docs/research/claims.md.
//
// The matching is the ledger script's `find_hits`, kept alike by the shared
// cases in fixtures/ci/claims-phrasings.json: lines are joined into blocks (a
// paragraph, a list item, a table row or a heading), so a phrase broken across
// lines is found, and a hit is dropped when a negation or a condition (if,
// unless, whether) stands earlier in its clause, unless the phrasing is not negatable. A directory stands for its
// Markdown files, `_` files and superseded log entries left out. An exemption
// lets one hit stand with its reason; one that matches nothing fails, so each
// is removed once it ends. Run by `make lint-docs`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseFrontmatter } from "./lib/frontmatter.ts";

export const CONFIG = "research/configs/claims.json";
export const CONFIRMATORY = "confirmatory test";

export interface Phrasing {
  id: string;
  pattern: string;
  implies: string;
  about: string[];
  why: string;
  negatable?: boolean;
}

export interface Exemption {
  file: string;
  phrasing: string;
  text: string;
  why: string;
  until: string;
}

export interface ClaimsConfig {
  tiers: { name: string }[];
  claims: { id: string; tier: string }[];
  scan: string[];
  phrasings: Phrasing[];
  exemptions: Exemption[];
}

export interface Hit {
  file: string;
  line: number;
  phrasing: string;
  text: string;
  why: string;
}

export function loadConfig(path: string): ClaimsConfig {
  return JSON.parse(readFileSync(path, "utf8")) as ClaimsConfig;
}

/** The phrasings refused today: a confirmatory one always, another while a claim it is about sits below it. */
export function refusedPhrasings(config: ClaimsConfig): Phrasing[] {
  const order = config.tiers.map((t) => t.name); // strongest first
  const rank = (tier: string): number =>
    tier === CONFIRMATORY ? order.length : order.length - 1 - order.indexOf(tier);
  const tiers = new Map(config.claims.map((c) => [c.id, c.tier]));
  return config.phrasings.filter(
    (p) =>
      p.implies === CONFIRMATORY ||
      (order.includes(p.implies) &&
        p.about.some((id) => {
          const tier = tiers.get(id);
          return tier !== undefined && order.includes(tier) && rank(tier) < rank(p.implies);
        })),
  );
}

const NEGATION =
  /\b(?:no|not|never|nothing|none|neither|nor|without|cannot|whether|if|unless)\b|n't\b/i;
const CLAUSE_ENDS = [".", ";", ":", ",", "!", "?"];
const BLOCK_START = /^\s*(?:[-*>] |\||#|\d+\. )/;
const OWN_BLOCK = /^\s*(?:\||#)/;

interface Block {
  text: string;
  /** Per source line: its offset in `text`, its number and its own text. */
  lines: { offset: number; number: number; source: string }[];
}

/** Lines joined into blocks: a paragraph, a list item, a quote; a table row or heading alone. */
export function blocks(text: string): Block[] {
  const out: Block[] = [];
  let current: { number: number; source: string }[] = [];
  const flush = () => {
    if (current.length === 0) return;
    let joined = "";
    const lines: Block["lines"] = [];
    for (const { number, source } of current) {
      if (joined) joined += " ";
      lines.push({ offset: joined.length, number, source });
      joined += source.trim();
    }
    out.push({ text: joined, lines });
    current = [];
  };
  text.split("\n").forEach((raw, i) => {
    const line = raw.replace(/\r$/, "");
    if (!line.trim()) {
      flush();
      return;
    }
    const own = OWN_BLOCK.test(line);
    if (own || BLOCK_START.test(line)) flush();
    current.push({ number: i + 1, source: line });
    if (own) flush();
  });
  flush();
  return out;
}

/** Every refused phrasing in `text`, one hit per line and phrasing, negated clauses aside. */
export function findHits(file: string, text: string, refused: Phrasing[]): Hit[] {
  const seen = new Set<string>();
  const hits: Hit[] = [];
  for (const block of blocks(text)) {
    for (const p of refused) {
      for (const m of block.text.matchAll(new RegExp(p.pattern, "gi"))) {
        const s = m.index ?? 0;
        const clause =
          s === 0 ? 0 : Math.max(...CLAUSE_ENDS.map((ch) => block.text.lastIndexOf(ch, s - 1))) + 1;
        if (p.negatable !== false && NEGATION.test(block.text.slice(clause, s))) continue;
        const where = block.lines.filter((l) => l.offset <= s).at(-1) ?? block.lines[0];
        if (!where) continue;
        const key = `${where.number}\0${p.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push({ file, line: where.number, phrasing: p.id, text: where.source, why: p.why });
      }
    }
  }
  return hits.sort((a, b) => a.line - b.line || a.phrasing.localeCompare(b.phrasing));
}

/** The hits no exemption covers, and the exemptions that cover no hit. */
export function applyExemptions(
  hits: Hit[],
  exemptions: Exemption[],
): { hits: Hit[]; stale: Exemption[] } {
  const covers = (x: Exemption, h: Hit) =>
    x.file === h.file && x.phrasing === h.phrasing && h.text.includes(x.text);
  return {
    hits: hits.filter((h) => !exemptions.some((x) => covers(x, h))),
    stale: exemptions.filter((x) => !hits.some((h) => covers(x, h))),
  };
}

/** The entries of a directory that another entry there supersedes (docs/log's rule 5). */
function superseded(dir: string, names: string[], root: string): Set<string> {
  const out = new Set<string>();
  for (const name of names) {
    try {
      const value = parseFrontmatter(readFileSync(join(root, dir, name), "utf8")).fields.get(
        "supersedes",
      );
      if (typeof value === "string" && value !== "none") out.add(value);
    } catch {
      // Not an entry with frontmatter: nothing it supersedes.
    }
  }
  return out;
}

/** The scanned files: each `scan` entry, a directory standing for its current Markdown files. */
export function scannedFiles(scan: string[], root = "."): string[] {
  return scan.flatMap((entry) => {
    if (!statSync(join(root, entry)).isDirectory()) return [entry];
    const names = readdirSync(join(root, entry))
      .filter((name) => name.endsWith(".md") && !name.startsWith("_"))
      .sort();
    const gone = superseded(entry, names, root);
    return names.map((name) => `${entry}/${name}`).filter((path) => !gone.has(path));
  });
}

/** Every problem: a refused phrasing in a scanned file, or a stale exemption. */
export function check(config: ClaimsConfig, root = "."): string[] {
  const refused = refusedPhrasings(config);
  const hits = scannedFiles(config.scan, root).flatMap((file) =>
    findHits(file, readFileSync(join(root, file), "utf8"), refused),
  );
  const { hits: left, stale } = applyExemptions(hits, config.exemptions);
  return [
    ...left.map(
      (h) =>
        `${h.file}:${h.line}: phrasing ${h.phrasing} says more than its evidence tier: ${h.why} (see docs/research/claims.md)`,
    ),
    ...stale.map(
      (x) =>
        `${CONFIG}: exemption for ${x.file} (${x.phrasing}, "${x.text}") matches nothing: remove it`,
    ),
  ];
}

function main(): number {
  const problems = check(loadConfig(CONFIG));
  for (const p of problems) console.error(p);
  return problems.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = main();
