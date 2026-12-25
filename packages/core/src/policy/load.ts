// Policy loader and validator (card E2.1). YAML text becomes a `Policy`
// (schema.ts, ADR 0006) or a `PolicyError` whose every problem carries the
// line and column of the YAML node at fault, for syntax errors and schema
// errors alike. `parsePolicy` is pure; `loadPreset` reads only the bundled
// files under packages/core/policies/, never a memory store.
import { readFileSync } from "node:fs";
import {
  type Alias,
  Document,
  isAlias,
  isMap,
  isPair,
  isScalar,
  isSeq,
  LineCounter,
  type Node,
  type Pair,
  parseDocument,
  visit,
} from "yaml";
import type { z } from "zod";
import { driftThresholdProblem } from "../distill/drift.ts";
import { NLI_LINT_ID, nliThresholdProblems } from "../lint/nli.ts";
import { LIFECYCLE_TRIGGERS, LINT_IDS, LINT_THRESHOLD_KEYS } from "../lint.ts";
import { Policy, ScopeLevel } from "../schema.ts";
import { declaredCategories, GENERAL_CATEGORY } from "./clearance.ts";
import { consentProblems } from "./consent.ts";
import { notBuiltOptions } from "./options.ts";

export type PolicyPath = (string | number)[];

/** One reason a policy was rejected; `line` and `col` are 1-based. */
export interface PolicyProblem {
  message: string;
  /** Where in the policy object the fault is; empty for a syntax error. */
  path: PolicyPath;
  line: number;
  col: number;
}

export class PolicyError extends Error {
  readonly source: string;
  readonly problems: PolicyProblem[];

  constructor(source: string, problems: PolicyProblem[]) {
    super(problems.map((p) => `${source}:${p.line}:${p.col}: ${p.message}`).join("\n"));
    this.name = "PolicyError";
    this.source = source;
    this.problems = problems;
  }
}

/** Parse and validate one policy document. `source` names it in errors. */
export function parsePolicy(text: string, source: string): Policy {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, prettyErrors: false, uniqueKeys: true });
  const at = (offset: number) => {
    const { line, col } = lineCounter.linePos(offset);
    return { line, col };
  };

  const syntax = [...doc.errors, ...doc.warnings].map((e) => ({
    message: e.message,
    path: [],
    // yaml places a repeated ordered map key at the map; point at the repeat.
    ...at(e.message.startsWith(OMAP_DUPLICATE) ? omapDuplicateOffset(doc) : e.pos[0]),
  }));
  if (syntax.length > 0) throw new PolicyError(source, sorted(syntax));

  const fail = (problems: Located[]) =>
    new PolicyError(source, sorted(problems.map((p) => locate(doc, at, p))));
  let js: unknown;
  const lastResolved = traceAliasResolution(doc);
  try {
    js = doc.toJS();
  } catch (e) {
    // The yaml package finds some faults only while it builds the value and
    // throws: a ReferenceError when aliases expand past its limit (a resource
    // exhaustion guard), and, under YAML 1.1, a merge source that is not a
    // mapping or an ordered map key repeated through an alias. Report each
    // like any other fault, at its node. Everything toJS throws is an Error
    // (yaml 2.9.1), so `message` is there.
    const raw = (e as Error).message;
    const message = `the document cannot be read: ${raw}`;
    const offset = buildFaultOffset(doc, raw, lastResolved());
    throw new PolicyError(source, [{ message, path: [], ...at(offset) }]);
  }
  const parsed = Policy.safeParse(js);
  if (!parsed.success)
    throw fail(parsed.error.issues.flatMap((issue) => schemaProblems(issue, js)));
  const semantic = semanticProblems(parsed.data);
  if (semantic.length > 0) throw fail(semantic);
  return parsed.data;
}

/** The bundled strictness presets, strictest first. */
export const PRESETS = ["strict", "medium", "permissive"] as const;
export type PresetName = (typeof PRESETS)[number];

/**
 * Bundled presets that are no registered condition of H1 to H4, so never in
 * PRESETS, which the runner's configs and the registered scripts take:
 * `medium-trust`, the medium preset with both trust floors on (card E2.11,
 * ADR 0040, decision 6).
 */
export const EXTRA_PRESETS = ["medium-trust"] as const;
export type ExtraPresetName = (typeof EXTRA_PRESETS)[number];

/** Where a bundled preset's YAML lives. */
export function presetUrl(name: PresetName | ExtraPresetName): URL {
  const known: readonly string[] = [...PRESETS, ...EXTRA_PRESETS];
  if (!known.includes(name))
    throw new Error(`unknown preset "${name}"; expected one of ${known.join(", ")}`);
  return new URL(`../../policies/${name}.yaml`, import.meta.url);
}

/** Load and validate a bundled preset by name. */
export function loadPreset(name: PresetName | ExtraPresetName): Policy {
  return parsePolicy(readFileSync(presetUrl(name), "utf8"), `policies/${name}.yaml`);
}

interface Located {
  path: PolicyPath;
  message: string;
  /** Point at this key of the mapping at `path` rather than at the mapping. */
  key?: string;
  /** Point at the key that holds the node at `path` rather than at the node. */
  atKey?: boolean;
}

function schemaProblems(issue: z.core.$ZodIssue, js: unknown): Located[] {
  const path = issue.path.filter((s): s is string | number => typeof s !== "symbol");
  if (issue.code === "unrecognized_keys")
    return issue.keys.map((key) => ({ path, key, message: `unknown field "${key}"` }));
  // A YAML 1.1 document reads an unquoted on or off as a boolean (card E2.8).
  const value = path.reduce<unknown>(
    (node, seg) => (node !== null && typeof node === "object" ? (node as never)[seg] : undefined),
    js,
  );
  if (inOptionBlock(path) && typeof value === "boolean")
    return [
      {
        path,
        message: `${issue.message}; quote the value: YAML 1.1 reads an unquoted on, off, yes or no as a boolean`,
      },
    ];
  return [{ path, message: issue.message }];
}

/**
 * The options of the policy's content_guards and trust blocks (card E2.8,
 * ADRs 0039 and 0040) that nothing enforces yet, each with the card that will
 * enforce it. Until then the loader refuses any value but `off`, so a policy
 * never sets a guard the plane silently ignores. Each card deletes its own
 * entries when it lands.
 */
const NOT_ENFORCED_YET = {
  // Every content_guards option is enforced: injection_screen by card E2.10
  // (policy/injection-screen.ts), secrets, pii and max_content_bytes by card
  // E2.9 (policy/secrets.ts). Both trust options are enforced by card E2.11
  // (policy/trust.ts). The keys stay, so their options keep the YAML 1.1
  // quoting hint (OPTION_BLOCKS).
  content_guards: {},
  trust: {},
} as const;

// The options card E2.14 of the second absorb plan added, which nothing
// builds yet, are refused by `notBuiltOptions` (policy/options.ts), the check
// Plane.simulate and exportCedar share with this loader. Card E2.19 built
// `approval`; its route checks are in semanticProblems. Built so far:
// `lints.model.evidence`, quote grounding of the model lints (card L9,
// lint/evidence.ts), loaded as written, "off" and absent alike.
// `consent` is built too (card E9.12, policy/consent.ts); consentProblems
// below reports an opt-out that could never cover a write.
// `erasure.mode` is built (card E9.13, ADR 0051): `redact` and absent are
// today's redaction; `shred` seals a person scope's content under its data
// key and shreds the key at offboarding (crypto/sealed.ts, plane/offboard.ts),
// and needs the plane's key provider.

/** The blocks whose options are words, where YAML 1.1 may read a bare on or off as a boolean. */
const OPTION_BLOCKS: readonly (readonly string[])[] = [
  ...Object.keys(NOT_ENFORCED_YET).map((block) => [block]),
  ["lints", "model"],
  ["procedures"],
  ["consent"],
  ["erasure"],
  ["approval"],
  ["grants"],
  // Card TW39: confirmation.delegated is a switch, and a purpose is a word.
  ["confirmation"],
  ["purposes"],
];
const inOptionBlock = (path: PolicyPath) =>
  OPTION_BLOCKS.some((block) => block.every((seg, i) => path[i] === seg));

/**
 * Checks the schema cannot express. The evaluator looks a rule up by scope
 * level (and class, for retention), so two rules for the same key would make
 * the decision depend on their order. A policy must also cover every level
 * (D3, ADR 0006 amendment): the evaluator default-denies a missing level, but
 * a loaded policy with a gap is a mistake to report, not a rule to apply. Lint
 * ids and threshold keys come from the registry in lint.ts (D2, ADR 0008).
 */
function semanticProblems(policy: Policy): Located[] {
  const out: Located[] = [];
  const complete = (present: string[], path: PolicyPath, what: string) => {
    const missing = ScopeLevel.options.filter((level) => !present.includes(level));
    if (missing.length > 0)
      out.push({ path, atKey: true, message: `no ${what} for ${missing.join(", ")}` });
  };
  complete(
    policy.write.map((r) => r.scope),
    ["write"],
    "write rule",
  );
  complete(
    policy.read.matrix.map((r) => r.reader),
    ["read", "matrix"],
    "read matrix row",
  );
  const unique = <T>(
    rows: T[],
    key: (r: T) => string,
    path: (i: number) => PolicyPath,
    what: string,
  ) => {
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      const k = key(row);
      if (seen.has(k)) out.push({ path: path(i), message: `a second ${what} for ${k}` });
      seen.add(k);
    });
  };
  unique(
    policy.write,
    (r) => r.scope,
    (i) => ["write", i, "scope"],
    "write rule",
  );
  unique(
    policy.read.matrix,
    (r) => r.reader,
    (i) => ["read", "matrix", i, "reader"],
    "read matrix row",
  );
  unique(
    policy.retention,
    (r) => `${r.scope} ${r.class}`,
    (i) => ["retention", i, "scope"],
    "retention rule",
  );
  // Card E2.19: one approval route per scope or level, so the order of the
  // routes never decides; `owner` (ADR 0049's owner acceptance) only on a
  // person-scope route, the one place an owner may accept; and a person
  // route names `owner`, since nobody else is a member of a person scope in
  // practice, and a route that admits nobody only lets requests expire
  // (review finding F9).
  const routes = policy.approval?.routes ?? [];
  unique(
    routes,
    (r) => r.scope,
    (i) => ["approval", "routes", i, "scope"],
    "approval route",
  );
  routes.forEach((r, i) => {
    if (r.approvers.includes("owner") && r.scope !== "person" && !r.scope.startsWith("person:"))
      out.push({
        path: ["approval", "routes", i, "approvers"],
        message: `owner approves only on a person-scope route (ADR 0049: an owner accepts in their own person scope); ${r.scope} is not one`,
      });
    if (!r.approvers.includes("owner") && (r.scope === "person" || r.scope.startsWith("person:")))
      out.push({
        path: ["approval", "routes", i, "approvers"],
        message: `a person-scope route names owner: only the person is a member of their own scope, so ${r.approvers.join(", ")} alone would approve nothing and every request would expire`,
      });
  });
  const seenLints = new Set<string>();
  policy.lints.enabled.forEach((id, i) => {
    const path = ["lints", "enabled", i];
    if (seenLints.has(id)) out.push({ path, message: `a second entry for lint id ${id}` });
    else if ((LIFECYCLE_TRIGGERS as readonly string[]).includes(id))
      out.push({
        path,
        message: `"${id}" is a procedural lifecycle trigger (ADR 0011), not a lint; set its thresholds under lints.thresholds`,
      });
    else if ((LINT_THRESHOLD_KEYS as readonly string[]).includes(id))
      out.push({
        path,
        message: `"${id}" is a threshold key, not a lint id; set it under lints.thresholds`,
      });
    else if (!(LINT_IDS as readonly string[]).includes(id))
      out.push({
        path,
        message: `unknown lint id "${id}"; expected one of ${LINT_IDS.join(", ")}`,
      });
    seenLints.add(id);
  });
  for (const key of Object.keys(policy.lints.thresholds))
    if (!(LINT_THRESHOLD_KEYS as readonly string[]).includes(key))
      out.push({
        path: ["lints", "thresholds"],
        key,
        message: `unknown threshold key "${key}"; expected one of ${LINT_THRESHOLD_KEYS.join(", ")}`,
      });
  // Card L5: the tier reads its similarity from this key, so a policy that
  // lists it must give a similarity. A policy that does not list it is not
  // checked, so no registered preset is judged by this rule.
  const similarity = policy.lints.thresholds["near-duplicate"];
  if (
    policy.lints.enabled.includes("near-duplicate-tier") &&
    similarity !== undefined &&
    !(similarity > 0 && similarity <= 1)
  )
    out.push({
      path: ["lints", "thresholds"],
      key: "near-duplicate",
      message: `near-duplicate is ${similarity}; the near-duplicate-tier lint needs a similarity in (0, 1]`,
    });
  // Card L7: the NLI tier needs both its thresholds, in order.
  if (policy.lints.enabled.includes(NLI_LINT_ID))
    for (const message of nliThresholdProblems(policy.lints.thresholds))
      out.push({ path: ["lints", "thresholds"], message });
  for (const [block, options] of Object.entries(NOT_ENFORCED_YET)) {
    const set: Record<string, unknown> | undefined = policy[block as keyof typeof NOT_ENFORCED_YET];
    for (const [option, card] of Object.entries(options)) {
      const value = set?.[option];
      if (value === undefined || value === "off") continue;
      out.push({
        path: [block, option],
        message: `${block}.${option} is not enforced yet: card ${card} enforces it; until then set it to "off" or leave it out`,
      });
    }
  }
  for (const { path, message } of notBuiltOptions(policy)) out.push({ path, atKey: true, message });
  // Card TW39: the purposes and offboarding blocks' own checks, which the
  // schema cannot state. A read declares only a listed purpose (card TW20),
  // so a purpose listed twice is a mistake, a forbidden or reaching purpose
  // outside the list is a rule that never applies, and two forbid or reach
  // entries for one purpose would split one rule in two. A level or a
  // completer listed twice is refused as a purpose listed twice is (the
  // review of 2026-12-05).
  const twice = (values: readonly string[], path: PolicyPath, what: string) =>
    values.forEach((v, i) => {
      if (values.indexOf(v) < i)
        out.push({ path: [...path, i], message: `a second entry for ${what} ${v}` });
    });
  // Card GV10: the categories a policy declares (policy/clearance.ts): its
  // `sensitivity.categories`, else `general` alone.
  const categories = declaredCategories(policy);
  const undeclared = (category: string, path: PolicyPath) => {
    if (!categories.includes(category))
      out.push({
        path,
        message: `category "${category}" is not one the policy declares (sensitivity.categories: ${categories.join(", ")})`,
      });
  };
  if (policy.purposes !== undefined) {
    const { list, forbid = [], reach = [] } = policy.purposes;
    twice(list, ["purposes", "list"], "purpose");
    forbid.forEach(({ purpose }, i) => {
      const path = ["purposes", "forbid", i, "purpose"];
      if (forbid.findIndex((r) => r.purpose === purpose) < i)
        out.push({ path, message: `a second forbid entry for purpose ${purpose}` });
      if (!list.includes(purpose))
        out.push({
          path,
          message: `purpose "${purpose}" is forbidden but not in purposes.list; a read can declare only a listed purpose, so this rule would never apply`,
        });
    });
    // Card GV10: one reach entry per purpose and category (none naming a
    // category stands for every category), each a declared category.
    reach.forEach(({ purpose, category }, i) => {
      const path = ["purposes", "reach", i, "purpose"];
      if (reach.findIndex((r) => r.purpose === purpose && r.category === category) < i)
        out.push({
          path,
          message: `a second reach entry for purpose ${purpose}${category === undefined ? "" : ` in category ${category}`}`,
        });
      if (!list.includes(purpose))
        out.push({
          path,
          message: `purpose "${purpose}" has a reach but is not in purposes.list; a read can declare only a listed purpose, so this entry would never apply`,
        });
      if (category !== undefined) undeclared(category, ["purposes", "reach", i, "category"]);
    });
    forbid.forEach(({ levels }, i) => {
      twice(levels, ["purposes", "forbid", i, "levels"], "level");
    });
  }
  // Card GV10: the sensitivity block's own checks. Every policy that sets
  // categories declares `general` (an item no default names takes it), each
  // once; a default per scope level and class at most, in a declared
  // category; a clearance per group (or reader level) and purpose at most,
  // reaching only declared categories, for a listed purpose.
  const sens = policy.sensitivity;
  if (sens?.categories !== undefined) {
    twice(sens.categories, ["sensitivity", "categories"], "category");
    if (!sens.categories.includes(GENERAL_CATEGORY))
      out.push({
        path: ["sensitivity", "categories"],
        message: `the categories do not declare ${GENERAL_CATEGORY}, which an item takes when neither its label nor a default names a category`,
      });
  }
  (sens?.defaults ?? []).forEach((d, i) => {
    if ((sens?.defaults ?? []).findIndex((e) => e.scope === d.scope && e.class === d.class) < i)
      out.push({
        path: ["sensitivity", "defaults", i, "scope"],
        message: `a second default for ${d.scope} ${d.class}`,
      });
    if (d.category !== undefined)
      undeclared(d.category, ["sensitivity", "defaults", i, "category"]);
  });
  const groupOf = (c: { member?: string; reader?: string }) =>
    c.member !== undefined ? `member ${c.member}` : `reader ${c.reader}`;
  (sens?.clearance ?? []).forEach((c, i) => {
    const key = `${groupOf(c)}${c.purpose === undefined ? "" : ` for purpose ${c.purpose}`}`;
    if (
      (sens?.clearance ?? []).findIndex(
        (e) => groupOf(e) === groupOf(c) && e.purpose === c.purpose,
      ) < i
    )
      out.push({ path: ["sensitivity", "clearance", i], message: `a second clearance for ${key}` });
    if (c.purpose !== undefined && !(policy.purposes?.list ?? []).includes(c.purpose))
      out.push({
        path: ["sensitivity", "clearance", i, "purpose"],
        message: `purpose "${c.purpose}" is not in purposes.list; a read can declare only a listed purpose, so this clearance would never apply`,
      });
    for (const category of Object.keys(c.reach))
      undeclared(category, ["sensitivity", "clearance", i, "reach", category]);
  });
  if (policy.offboarding?.completers !== undefined)
    twice(policy.offboarding.completers, ["offboarding", "completers"], "completer");
  // Card E9.12: an opt-out that could never cover a write.
  for (const problem of consentProblems(policy)) out.push(problem);
  // Card D4: drift retires on ADR 0011's two thresholds, so a policy that
  // turns it on must set both. A policy without procedures.drift (every
  // registered preset) is not judged by this rule.
  const drift = driftThresholdProblem(policy);
  if (drift !== null) out.push({ path: ["procedures", "drift"], atKey: true, message: drift });
  const { replay_k, replay_n } = policy.promotion.procedural;
  if (replay_k > replay_n)
    out.push({
      path: ["promotion", "procedural", "replay_k"],
      message: `replay_k (${replay_k}) exceeds replay_n (${replay_n})`,
    });
  return out;
}

/** One reason the loader refuses a policy object, where in it; empty when it would load. */
export interface PolicyObjectProblem {
  path: PolicyPath;
  message: string;
}

/**
 * The checks the loader makes beyond the schema (semanticProblems: every
 * level covered, no second rule for a key, known lint ids and thresholds, the
 * options nothing builds, consent and drift), for a policy object that never
 * met the loader: one a route takes from a request body (card E2.20, review
 * E2.20-9). Empty when the policy would load.
 */
export function policyProblems(policy: Policy): PolicyObjectProblem[] {
  return semanticProblems(policy).map(({ path, key, message }) => ({
    path: key === undefined ? path : [...path, key],
    message,
  }));
}

/** Find the YAML node for `path`, falling back to the deepest node that exists. */
function locate(
  doc: Document,
  at: (offset: number) => { line: number; col: number },
  { path, message, key: ownKey, atKey }: Located,
): PolicyProblem {
  const walk = atKey ? path.slice(0, -1) : path;
  const key = atKey ? String(path[path.length - 1]) : ownKey;
  let node: unknown = doc.contents;
  let missing: string | number | undefined;
  for (const seg of walk) {
    const next = child(doc, node, seg);
    if (next === undefined) {
      missing = seg;
      break;
    }
    node = next;
  }
  if (key !== undefined && missing === undefined) {
    const pair = pairFor(node, key);
    if (pair) node = pair.key;
  }
  const where = at(offsetOf(node));
  const text =
    missing !== undefined && walk.length === path.length && path[path.length - 1] === missing
      ? `missing required field "${missing}"`
      : message;
  return { message: text, path, ...where };
}

function child(doc: Document, node: unknown, seg: string | number): unknown {
  let next: unknown;
  if (isMap(node)) {
    const pair = pairFor(node, String(seg));
    next = pair ? (pair.value ?? pair.key) : undefined;
  } else if (isSeq(node) && typeof seg === "number") {
    next = node.items[seg];
  }
  return resolved(doc, next);
}

/** The node an alias points at; any other node as it is. */
function resolved(doc: Document, node: unknown): unknown {
  return isAlias(node) ? node.resolve(doc) : node;
}

function pairFor(node: unknown, key: string): Pair | undefined {
  if (!isMap(node)) return undefined;
  return node.items.find((p) => isPair(p) && keyText(p.key) === key) as Pair | undefined;
}

/**
 * A key as the schema sees it: a scalar's value, or a complex key (`? [a, b]`)
 * as its YAML flow text, which is how the yaml package names it in toJS.
 */
function keyText(key: unknown): string {
  return isScalar(key) ? String(key.value) : new Document(key).toString().trim();
}

const MERGE_FAULT = "Merge sources must be maps or map aliases";
const OMAP_DUPLICATE = "Ordered maps must not include duplicate keys";
const OMAP_TAG = "tag:yaml.org,2002:omap";

/**
 * Where the node at fault is for an error the yaml package throws from toJS.
 * `faultAlias` is the alias being resolved when it threw, if any: for "too
 * many aliases", the alias whose resolution passed the limit. Any other fault
 * with no alias being resolved is placed at the start of the document.
 */
function buildFaultOffset(doc: Document, message: string, faultAlias?: Alias): number {
  if (message.startsWith(MERGE_FAULT)) return badMergeSourceOffset(doc);
  if (message.startsWith(OMAP_DUPLICATE)) return omapDuplicateOffset(doc);
  return offsetOf(faultAlias);
}

/**
 * Records which alias the yaml package last began to resolve while building
 * the value, so that a fault it throws there names its alias. Each alias of
 * this document (and only of this one; the yaml prototype is untouched) gets
 * its own `resolve` that notes itself before resolving. yaml counts toward
 * its alias limit only in a resolution with a context, so only those are
 * noted; the context-free resolutions it makes while sizing an anchor are
 * not. Building a whole document never nests one such resolution inside
 * another, since an anchor precedes its aliases in document order and is
 * built before any of them is reached, so the alias noted last is the one
 * that threw (yaml 2.9.1).
 */
function traceAliasResolution(doc: Document): () => Alias | undefined {
  let last: Alias | undefined;
  visit(doc, {
    Alias(_, alias) {
      const resolve = alias.resolve;
      alias.resolve = function (this: Alias, ...args: Parameters<Alias["resolve"]>) {
        if (args[1] !== undefined) last = this;
        return resolve.apply(this, args);
      };
    },
  });
  return () => last;
}

/**
 * The first merge source (`<<: x`, or an item of `<<: [x, y]`) that is not a
 * mapping or an alias of one, as written. A YAML 1.1 merge key is a scalar
 * whose value is a symbol; under YAML 1.2 `<<` is an ordinary key.
 */
function badMergeSourceOffset(doc: Document): number {
  const sources: unknown[] = [];
  visit(doc, {
    Pair(_, pair) {
      if (isScalar(pair.key) && typeof pair.key.value === "symbol") {
        const value = resolved(doc, pair.value);
        sources.push(...(isSeq(value) ? value.items : [pair.value]));
      }
    },
  });
  return offsetOf(sources.find((s) => !isMap(resolved(doc, s))));
}

/**
 * The first key of an ordered map (`!!omap`) that repeats an earlier key of
 * the same map, as written. Keys compare as the yaml package compares them: a
 * scalar by its value, a collection reached through an alias by identity.
 */
function omapDuplicateOffset(doc: Document): number {
  let offset = 0;
  visit(doc, {
    Seq(_, seq) {
      if (seq.tag !== OMAP_TAG) return;
      const seen: unknown[] = [];
      for (const { key } of seq.items as Pair[]) {
        const node = resolved(doc, key);
        const id = isScalar(node) ? node.value : node;
        if (seen.includes(id)) {
          offset = offsetOf(key);
          return visit.BREAK;
        }
        seen.push(id);
      }
    },
  });
  return offset;
}

function offsetOf(node: unknown): number {
  return (node as Node | null)?.range?.[0] ?? 0;
}

const sorted = (ps: PolicyProblem[]) => [...ps].sort((a, b) => a.line - b.line || a.col - b.col);
