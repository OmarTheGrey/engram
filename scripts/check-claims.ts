// Card PC4 (ADR 0054, decision 3): no sentence says more than its evidence
// tier. Greps README.md, docs/research/positioning.md and the thesis drafts
// (the config's `scan`) for each phrasing of research/configs/claims.json that
// is refused today, case-insensitive, and fails on a hit. A phrasing implies a
// tier (or a confirmatory test, which no claim reaches: a pilot decides
// nothing) and is refused while a claim it is about sits below that tier, the
// rule research/scripts/claims_ledger.py applies and documents in
// docs/research/claims.md. An exemption lets one hit stand with its reason; an
// exemption that matches nothing fails, so each is removed once it ends. Run
// by `make lint-docs`.
import { readdirSync, readFileSync, statSync } from "node:fs";

export const CONFIG = "research/configs/claims.json";
export const CONFIRMATORY = "confirmatory test";

export interface Phrasing {
  id: string;
  pattern: string;
  implies: string;
  about: string[];
  why: string;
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

/** Every line of `text` holding a refused phrasing, one hit per line and phrasing. */
export function findHits(file: string, text: string, refused: Phrasing[]): Hit[] {
  const patterns = refused.map((p) => ({ p, re: new RegExp(p.pattern, "i") }));
  const hits: Hit[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.replace(/\r$/, "");
    for (const { p, re } of patterns)
      if (re.test(line)) hits.push({ file, line: i + 1, phrasing: p.id, text: line, why: p.why });
  });
  return hits;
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

/** The scanned files: each `scan` entry, a directory standing for its Markdown files. */
export function scannedFiles(scan: string[]): string[] {
  return scan.flatMap((entry) =>
    statSync(entry).isDirectory()
      ? readdirSync(entry)
          .filter((name) => name.endsWith(".md"))
          .sort()
          .map((name) => `${entry}/${name}`)
      : [entry],
  );
}

/** Every problem: a refused phrasing in a scanned file, or a stale exemption. */
export function check(config: ClaimsConfig): string[] {
  const refused = refusedPhrasings(config);
  const hits = scannedFiles(config.scan).flatMap((file) =>
    findHits(file, readFileSync(file, "utf8"), refused),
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
