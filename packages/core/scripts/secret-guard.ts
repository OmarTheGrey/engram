// The content guard's findings over a set of texts, for
// research/scripts/secret_guard.py (card E2.9, ADR 0039). Each input line is
// {"id": string, "text": string}; each output line is {"id", "findings"},
// every finding its kind, guard, tier and length, with both guards on and in
// the order of start (policy/secrets.ts, scan). No text and no value is
// written out, only kinds and lengths, as a decision's reason holds them.
//
//   node packages/core/scripts/secret-guard.ts --in <texts.jsonl> --out <findings.jsonl>
//
// It also writes the table's shape beside the findings, as the first line:
// {"rules": {"hand": n, "gitleaks": n, "gitleaks_left_out": n}}.
//
// With `--route ref` (card E2.16) each text is a write's provenance.ref
// instead, judged by the write gate's stage itself (contentGuard), both
// guards in block, beside content that holds nothing; each output line is
// {"id", "outcome", "policy_id"}: `deny`, `hold` or `pass`, and the rule.
// There is no table line.
//
//   node packages/core/scripts/secret-guard.ts --route ref --in <refs.jsonl> --out <outcomes.jsonl>
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { contentGuard, GUARD_RULES, scan } from "../src/policy/secrets.ts";
import type { MemoryItem, Policy } from "../src/schema.ts";
import { GITLEAKS_LEFT_OUT } from "../src/vendor/gitleaks-rules.ts";

const BOTH = new Set(["secrets", "pii"] as const);

export function findingsOf(lines: string[]): string[] {
  const gitleaks = GUARD_RULES.filter((r) => r.kind.startsWith("secret/gitleaks/")).length;
  const out = [
    JSON.stringify({
      rules: {
        hand: GUARD_RULES.length - gitleaks,
        gitleaks,
        gitleaks_left_out: GITLEAKS_LEFT_OUT.length,
      },
    }),
  ];
  for (const line of lines) {
    if (line.trim() === "") continue;
    const { id, text } = JSON.parse(line) as { id: string; text: string };
    const findings = scan(text, BOTH).map((f) => ({
      kind: f.kind,
      guard: f.guard,
      tier: f.tier,
      length: f.end - f.start,
    }));
    out.push(JSON.stringify({ id, findings }));
  }
  return out;
}

/** Both guards in block: what the result's policy line names. */
const BLOCKING = {
  id: "secret-guard",
  version: 1,
  write: [],
  read: { matrix: [], honour_grants: false },
  retention: [],
  promotion: {
    episodic_to_semantic: { confirmations: 1, or_review: true },
    procedural: { replay_k: 1, replay_n: 1 },
  },
  lints: { enabled: [], thresholds: {} },
  content_guards: { secrets: "block", pii: "block" },
  schema_version: 1,
} as unknown as Policy;

/** A new write whose content holds nothing a guard takes, and whose ref is `ref`. */
const withRef = (ref: string): MemoryItem =>
  ({
    id: "01920000-0000-7000-8000-000000000001",
    class: "semantic",
    scope: "person:omar",
    owner: "person:omar",
    content: "a plain fact",
    provenance: { kind: "user", ref, hash: `sha256:${"0".repeat(64)}`, actor: "person:omar" },
    confidence: 1,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

/** Each ref's outcome at the write gate's stage (card E2.16): deny, hold or pass, and the rule. */
export function refOutcomesOf(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (line.trim() === "") continue;
    const { id, text } = JSON.parse(line) as { id: string; text: string };
    const d = contentGuard(BLOCKING, withRef(text), undefined);
    const outcome = d === null ? "pass" : d.decision === "deny" ? "deny" : "hold";
    out.push(JSON.stringify({ id, outcome, policy_id: d?.policy_id ?? null }));
  }
  return out;
}

function main(): number {
  const { values } = parseArgs({
    options: { in: { type: "string" }, out: { type: "string" }, route: { type: "string" } },
  });
  if (!values.in || !values.out || (values.route !== undefined && values.route !== "ref")) {
    console.error("usage: secret-guard.ts [--route ref] --in <texts.jsonl> --out <findings.jsonl>");
    return 2;
  }
  const lines = readFileSync(values.in, "utf8").split("\n");
  const out = values.route === "ref" ? refOutcomesOf(lines) : findingsOf(lines);
  writeFileSync(values.out, `${out.join("\n")}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  process.exitCode = main();
