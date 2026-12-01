// Acceptance for card E2.20 (policy as code): `engram policy test` runs YAML
// cases against a policy at the decision level, each failure explained, and
// `engram policy diff` gives a structural diff and fails when a candidate
// widens a ceiling. The starter suites of the three presets and the two
// profiles pass under their own policy; the ceiling relation orders the
// presets strict, medium, permissive; and every dimension of the ceiling is
// flagged by its own case. The ceiling's soundness against the write gate
// and the read filter is the property test beside this file (ceiling.test.ts).
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import {
  CaseSuiteError,
  itemDefaults,
  parseCaseSuite,
  runCaseSuite,
  suiteProblems,
} from "../../../src/policy/cases.ts";
import { ceilingWidenings, policyDiff, structuralChanges } from "../../../src/policy/diff.ts";
import { loadPreset, PRESETS, parsePolicy } from "../../../src/policy/load.ts";
import { MemoryItem, type Policy } from "../../../src/schema.ts";
import { fresh } from "../plane/helpers.ts";

const PRESET_SUITE = (name: string) =>
  new URL(`../../../policies/tests/${name}.yaml`, import.meta.url);
const PROFILE = (name: string) =>
  new URL(`../../../../pi-package/profiles/${name}.yaml`, import.meta.url);
const PROFILE_SUITE = (name: string) =>
  new URL(`../../../../pi-package/profiles/tests/${name}.yaml`, import.meta.url);

const read = (url: URL) => readFileSync(url, "utf8");
const profile = (name: string) => parsePolicy(read(PROFILE(name)), `profiles/${name}.yaml`);
const suiteOf = (url: URL) => parseCaseSuite(read(url), url.pathname.split("/").at(-1) as string);

const SMALL = `
suite: small
at: 2026-06-01T00:00:00Z
actors:
  omar: {id: person:omar, level: person, memberships: [person:omar, team:platform], source: user}
  agent: {id: agent:pi, level: person, memberships: [person:omar], source: model}
  sara: {id: person:sara, level: person, memberships: [person:sara, team:platform], source: user}
item:
  owner: person:omar
  confidence: 0.9
  valid_from: 2026-01-01T00:00:00Z
items:
  note: {scope: person:omar, class: semantic, content: prefers tabs}
  team-note: {scope: team:platform, class: semantic, content: deploys on Fridays}
cases:
  - name: a person writes a note to their own scope
    write: {as: omar, item: note}
    expect: {decision: allow, status: active, rule: preset.medium/write/person}
  - name: model content stays in person scope
    write: {as: agent, item: team-note}
    expect: {decision: deny, rule: preset.medium/write/team}
  - name: another person does not read a person's note
    read: {as: sara, item: note}
    expect: {decision: deny, rule: preset.medium/read/person}
  - name: a team member reads the team note
    read: {as: sara, item: team-note}
    expect: {decision: allow, rule: preset.medium/read/person}
`;

describe("the case runner", () => {
  test("a small suite passes under medium, each case judged by the gate or the filter", () => {
    const report = runCaseSuite(loadPreset("medium"), parseCaseSuite(SMALL, "small.yaml"));
    expect(report.policy).toBe("preset.medium v1");
    expect(report.results.map((r) => [r.op, r.passed])).toEqual([
      ["write", true],
      ["write", false],
      ["read", true],
      ["read", true],
    ]);
    // The agent's write is denied, but by membership: agent:pi is no member of team:platform.
    const second = report.results[1];
    expect(second?.got?.rule).toBe("engram/write/membership");
    expect(report.passed).toBe(3);
    expect(report.failed).toBe(1);
  });

  test("a failure is explained: expected and got, the rule, the check and the reason", () => {
    const report = runCaseSuite(loadPreset("medium"), parseCaseSuite(SMALL, "small.yaml"));
    const failed = report.results.find((r) => !r.passed);
    expect(failed?.explanation.join("\n")).toMatch(
      /expected rule preset\.medium\/write\/team, got engram\/write\/membership/,
    );
    expect(failed?.explanation.join("\n")).toMatch(/check not-member/);
    expect(failed?.explanation.join("\n")).toMatch(/agent:pi is not a member of team:platform/);
  });

  test("the plane's provenance applies first: the actor's source is the kind judged", () => {
    const suite = parseCaseSuite(
      `${SMALL.replace(/cases:[\s\S]*$/, "")}cases:
  - name: the claimed user kind is replaced by the agent's model source
    write: {as: agent, item: note, with: {provenance: {kind: user}}}
    expect: {decision: allow, status: active, check: admit}
`,
      "s.yaml",
    );
    const [r] = runCaseSuite(loadPreset("strict"), suite).results;
    expect(r?.passed).toBe(true);
    expect(r?.got?.reason).toMatch(/source model/);
  });

  test("a status, a rule and a check are each compared only when the case names them", () => {
    const suite = parseCaseSuite(
      `${SMALL.replace(/cases:[\s\S]*$/, "")}cases:
  - name: review under strict lands a candidate
    write: {as: omar, item: team-note}
    expect: {decision: allow, status: active}
`,
      "s.yaml",
    );
    const [r] = runCaseSuite(loadPreset("strict"), suite).results;
    expect(r?.passed).toBe(false);
    expect(r?.explanation[0]).toBe("expected status active, got candidate");
  });

  test("a rewrite case names the existing item; the written item takes its id", () => {
    const suite = parseCaseSuite(
      `${SMALL.replace(/cases:[\s\S]*$/, "")}cases:
  - name: only the owner changes the owner
    write: {as: omar, item: note, existing: note, with: {owner: person:sara}}
    expect: {decision: deny, rule: engram/write/version}
`,
      "s.yaml",
    );
    expect(runCaseSuite(loadPreset("medium"), suite).results[0]?.passed).toBe(true);
  });

  test("an item that fails the schema is denied as the plane denies it", () => {
    const suite = parseCaseSuite(
      `${SMALL.replace(/cases:[\s\S]*$/, "")}cases:
  - name: confidence above one
    write: {as: omar, item: note, with: {confidence: 2}}
    expect: {decision: deny, rule: engram/write/schema}
`,
      "s.yaml",
    );
    expect(runCaseSuite(loadPreset("medium"), suite).results[0]?.passed).toBe(true);
  });

  test("a suite naming an unknown actor or item, or no time, is refused with its path", () => {
    const bad = SMALL.replace("read: {as: sara, item: note}", "read: {as: nobody, item: nothing}");
    expect(() => parseCaseSuite(bad, "bad.yaml")).toThrow(CaseSuiteError);
    try {
      parseCaseSuite(bad, "bad.yaml");
    } catch (e) {
      const problems = (e as CaseSuiteError).problems;
      expect(problems.map((p) => p.path.join("."))).toEqual([
        "cases.2.read.as",
        "cases.2.read.item",
      ]);
      expect(problems[0]?.line).toBeGreaterThan(1);
      expect((e as Error).message).toMatch(/bad\.yaml:\d+:\d+: no actor "nobody"/);
    }
    const timeless = SMALL.replace("at: 2026-06-01T00:00:00Z\n", "");
    expect(() => parseCaseSuite(timeless, "t.yaml")).toThrow(/no time: give the case an at/);
    expect(() =>
      parseCaseSuite("suite: x\nactors: {}\nitems: {}\ncases: [{name: a}]", "x.yaml"),
    ).toThrow(CaseSuiteError);
  });

  test("a suite object from a request is checked the same way", () => {
    const suite = parseCaseSuite(SMALL, "small.yaml");
    expect(suiteProblems(suite)).toEqual([]);
    const broken = { ...suite, cases: [{ ...suite.cases[0], write: { as: "x", item: "note" } }] };
    expect(suiteProblems(broken as never).map((p) => p.message)).toEqual(['no actor "x"']);
    expect(() => runCaseSuite(loadPreset("medium"), broken as never)).toThrow(/no actor "x"/);
  });

  // erasure.mode was the last option nothing built; card E9.13 built it, so
  // no option is refused that way any more (policy/options.ts keeps the check,
  // tested with a table of its own in test/unit/crypto/seal-review.test.ts).
  // Shred changes what is stored, not the gate's decision, so a suite runs
  // under it as under the same policy without it.
  test("a policy setting erasure.mode, built by card E9.13, decides as the same policy without it", () => {
    const medium = loadPreset("medium");
    const shred = { ...medium, erasure: { mode: "shred" } } as Policy;
    const suite = parseCaseSuite(SMALL, "s.yaml");
    expect(runCaseSuite(shred, suite).results).toEqual(runCaseSuite(medium, suite).results);
  });
});

describe("one suite against several policies: {policy} in a rule", () => {
  const PORTABLE = `${SMALL.replace(/cases:[\s\S]*$/, "")}cases:
  - name: a person writes to their own scope
    write: {as: omar, item: note}
    expect: {decision: allow, rule: "{policy}/write/person"}
  - name: a wrong rule is explained with the policy's id in it
    read: {as: omar, item: note}
    expect: {decision: allow, rule: "{policy}/read/team"}
`;
  test.each(PRESETS)("passes or fails alike under %s, the placeholder read as its id", (name) => {
    const policy = loadPreset(name);
    const report = runCaseSuite(policy, parseCaseSuite(PORTABLE, "portable.yaml"));
    expect(report.results.map((r) => r.passed)).toEqual([true, false]);
    expect(report.results[1]?.mismatches).toEqual(["rule"]);
    expect(report.results[1]?.explanation[0]).toBe(
      `expected rule ${policy.id}/read/team, got ${policy.id}/read/person`,
    );
  });

  test("mismatches name what differs, in order; empty when the case passed", () => {
    const report = runCaseSuite(loadPreset("medium"), parseCaseSuite(SMALL, "small.yaml"));
    expect(report.results.map((r) => r.mismatches)).toEqual([[], ["rule"], [], []]);
  });
});

describe("the runner judges a write as the plane does (review E2.20-5)", () => {
  // An import-sourced write claiming tool into a team whose rule admits tool but
  // not import: the import cap records tool, and the plane judges it again at
  // the attested import and refuses it. The runner must answer the same.
  const IMPORT = `suite: import cap
at: 2026-06-01T00:00:00Z
actors:
  importer: {id: person:omar, level: person, memberships: [person:omar, team:t], source: import}
items:
  claimed: {scope: team:t, owner: person:omar, provenance: {kind: tool}}
cases:
  - name: an import claiming tool is judged again at import
    write: {as: importer, item: claimed}
    expect: {decision: deny, check: source-not-allowed}
`;
  test("strict refuses an import claiming tool into a team, as Plane.checkWrite does", async () => {
    const strict = loadPreset("strict");
    const [r] = runCaseSuite(strict, parseCaseSuite(IMPORT, "import.yaml")).results;
    expect(r?.explanation).toEqual([]);
    expect(r?.got.reason).toBe("source import is not allowed in team scope");
    const { plane } = fresh(strict);
    const suite = parseCaseSuite(IMPORT, "import.yaml");
    const item = MemoryItem.parse({
      ...itemDefaults(0),
      ...suite.items.claimed,
      provenance: {
        kind: "tool",
        ref: "case:claimed",
        hash: `sha256:${"0".repeat(64)}`,
        actor: "person:omar",
      },
    });
    const check = await plane.checkWrite(
      suite.actors.importer as Actor,
      item,
      "2026-06-01T00:00:00Z",
    );
    expect([check.decision, check.policy_id]).toEqual(["deny", r?.got.rule]);
    expect(check.reason.startsWith(`${r?.got.reason};`)).toBe(true);
  });
});

describe("the starter suites", () => {
  test.each(PRESETS)("the %s preset's suite passes under it", (name) => {
    const report = runCaseSuite(loadPreset(name), suiteOf(PRESET_SUITE(name)));
    expect(report.results.filter((r) => !r.passed).map((r) => r.explanation)).toEqual([]);
    expect(report.passed).toBeGreaterThanOrEqual(12);
  });

  test.each(["twin", "knowledge"])("the %s profile's suite passes under it", (name) => {
    const report = runCaseSuite(profile(name), suiteOf(PROFILE_SUITE(name)));
    expect(report.results.filter((r) => !r.passed).map((r) => r.explanation)).toEqual([]);
    expect(report.passed).toBeGreaterThanOrEqual(12);
  });

  test.each(PRESETS)("the %s suite writes at every level and reads as every level", (name) => {
    const suite = suiteOf(PRESET_SUITE(name));
    const levelOf = (scope: string) => (scope === "org" ? "org" : scope.split(":")[0]);
    const written = new Set<string>();
    const readers = new Set<string>();
    for (const c of suite.cases) {
      if ("write" in c) {
        const scope = (c.write.with?.scope ?? suite.items[c.write.item]?.scope) as string;
        written.add(levelOf(scope) as string);
      } else readers.add(suite.actors[c.read.as]?.level as string);
    }
    expect([...written].sort()).toEqual(["org", "person", "role", "team"]);
    expect([...readers].sort()).toEqual(["org", "person", "role", "team"]);
  });

  test("the medium suite under strict: some cases differ in their decision, not only their rule (review E2.20-11)", () => {
    const report = runCaseSuite(loadPreset("strict"), suiteOf(PRESET_SUITE("medium")));
    const decided = report.results.filter((r) => r.mismatches.includes("decision"));
    expect(decided.length).toBeGreaterThan(0);
    // The suites write their rules with {policy}, so no case fails on the policy id alone.
    expect(report.results.filter((r) => r.mismatches.join() === "rule")).toEqual([]);
    for (const r of report.results.filter((x) => !x.passed))
      expect(r.explanation[0]).toMatch(/^expected /);
  });
});

describe("the structural diff", () => {
  test("rows are keyed: a write rule by level, a retention rule by level and class", () => {
    const changes = structuralChanges(loadPreset("medium"), loadPreset("strict"));
    const at = (path: string) => changes.find((c) => c.path === path);
    expect(at("write.person.confidence_floor")).toEqual({
      path: "write.person.confidence_floor",
      change: "changed",
      from: 0.3,
      to: 0.5,
    });
    expect(at("write.person.allowed_sources")).toMatchObject({
      change: "changed",
      from: ["compaction", "document", "import", "model", "tool", "user"],
      to: ["document", "import", "model", "tool", "user"],
    });
    expect(at("retention.org/procedural")).toMatchObject({ change: "removed" });
    expect(at("read.matrix.role.may_read")).toMatchObject({ change: "changed" });
  });

  test("a set is compared as a set, so a reordered list is no change", () => {
    const medium = loadPreset("medium");
    const reordered: Policy = {
      ...medium,
      write: medium.write.map((r) => ({ ...r, allowed_sources: [...r.allowed_sources].reverse() })),
      read: { ...medium.read, matrix: [...medium.read.matrix].reverse() },
      retention: [...medium.retention].reverse(),
    };
    expect(structuralChanges(medium, reordered)).toEqual([]);
  });

  test("an added option block is one change at its path", () => {
    const medium = loadPreset("medium");
    expect(structuralChanges(medium, { ...medium, grants: { expiry_cap: "on" } })).toEqual([
      { path: "grants", change: "added", to: { expiry_cap: "on" } },
    ]);
  });
});

describe("the ceiling", () => {
  const [strict, medium, permissive] = PRESETS.map(loadPreset) as [Policy, Policy, Policy];

  const EPISODIC = [
    "retention.person/episodic.ttl",
    "retention.role/episodic",
    "retention.team/episodic",
    "retention.org/episodic",
  ];

  test("the presets are not nested once a sweep counts: a different episodic ttl beside a budget", () => {
    // A ttl decides which items count toward a budget, so a sweep under a
    // shorter ttl may keep an item the longer one evicts; and permissive's
    // episodic budgets in role, team and org bound items medium and strict
    // keep unbounded (review E2.20-7).
    expect(ceilingWidenings(strict, medium).map((w) => w.path)).toEqual([
      "retention.person/episodic.ttl",
    ]);
    expect(ceilingWidenings(medium, permissive).map((w) => w.path)).toEqual(EPISODIC);
    expect(ceilingWidenings(strict, permissive).map((w) => w.path)).toEqual(EPISODIC);
    expect(ceilingWidenings(medium, strict).length).toBeGreaterThan(1);
    expect(ceilingWidenings(permissive, medium).length).toBeGreaterThan(1);
    for (const p of [strict, medium, permissive]) expect(ceilingWidenings(p, p)).toEqual([]);
  });

  test("with the same retention, the presets' gates, filters and options are nested", () => {
    const keep = (p: Policy, of: Policy): Policy => ({ ...p, retention: of.retention });
    expect(ceilingWidenings(keep(strict, medium), medium)).toEqual([]);
    expect(ceilingWidenings(keep(medium, permissive), permissive)).toEqual([]);
    expect(ceilingWidenings(keep(strict, permissive), permissive)).toEqual([]);
  });

  test("medium-trust is not within medium: external in person scope, and protect_trusted beside budgets", () => {
    const widenings = ceilingWidenings(loadPreset("medium-trust"), medium);
    expect(widenings.map((w) => w.path)).toEqual([
      "write.person.allowed_sources",
      "trust.protect_trusted",
      "trust.unattested_floor",
    ]);
    expect(widenings[0]).toEqual({
      path: "write.person.allowed_sources",
      ceiling: ["compaction", "document", "import", "model", "tool", "user"],
      candidate: ["compaction", "document", "external", "import", "model", "tool", "user"],
      reason: "the candidate admits external in person scope, which the ceiling does not",
    });
  });

  test("policyDiff: the baseline is the ceiling unless one is named", () => {
    const own = policyDiff(medium, permissive);
    expect(own.ceiling).toBe("preset.medium v1");
    expect(own.within).toBe(false);
    const inside = { ...strict, retention: medium.retention };
    const named = policyDiff(permissive, inside, medium);
    expect(named).toMatchObject({
      baseline: "preset.permissive v1",
      candidate: "preset.strict v1",
      ceiling: "preset.medium v1",
      within: true,
      widenings: [],
    });
    expect(named.changes.length).toBeGreaterThan(0);
  });

  // One case per check of ceilingWidenings (review E2.20-10): the base it
  // starts from (the strict ceiling below, or one made for the check), the
  // change, and the paths it is flagged at, nothing else.
  const row = (p: Policy, level: string) =>
    p.write.find((r) => r.scope === level) as Policy["write"][number];
  const withWrite = (
    p: Policy,
    level: string,
    patch: Partial<Policy["write"][number]>,
  ): Policy => ({
    ...p,
    write: p.write.map((r) => (r.scope === level ? { ...r, ...patch } : r)),
  });
  type Ret = Policy["retention"][number];
  const withRetention = (p: Policy, level: string, cls: string, patch: Partial<Ret> | null) => ({
    ...p,
    retention:
      patch === null
        ? p.retention.filter((r) => !(r.scope === level && r.class === cls))
        : p.retention.map((r) => (r.scope === level && r.class === cls ? { ...r, ...patch } : r)),
  });
  const withRoutes = (p: Policy, routes: NonNullable<Policy["approval"]>["routes"]): Policy => ({
    ...p,
    approval: { routes },
  });
  const withThresholds = (p: Policy, patch: Record<string, number | undefined>): Policy => {
    const thresholds = { ...p.lints.thresholds, ...patch } as Record<string, number | undefined>;
    for (const [k, v] of Object.entries(thresholds)) if (v === undefined) delete thresholds[k];
    return { ...p, lints: { ...p.lints, thresholds: thresholds as Record<string, number> } };
  };
  const promotion = (
    p: Policy,
    e: Partial<Policy["promotion"]["episodic_to_semantic"]>,
    pr: Partial<Policy["promotion"]["procedural"]> = {},
  ): Policy => ({
    ...p,
    promotion: {
      episodic_to_semantic: { ...p.promotion.episodic_to_semantic, ...e },
      procedural: { ...p.promotion.procedural, ...pr },
    },
  });
  // The ceiling: medium with every option at its strictest, routes with an
  // expiry, drift on, review the only path for an episodic item off.
  const ROUTES = [
    { scope: "org", approvers: ["role:lead"], expires_after: 3600 },
    { scope: "team", approvers: ["role:lead"], expires_after: 3600 },
  ];
  const ceiling: Policy = promotion(
    {
      ...medium,
      read: { matrix: medium.read.matrix, honour_grants: false },
      grants: { expiry_cap: "on" },
      content_guards: { secrets: "block", injection_screen: "hardened", max_content_bytes: 4096 },
      trust: { protect_trusted: "on" },
      consent: { opt_outs: [{ scope: "person:omar", topic: "health" }] },
      approval: { routes: ROUTES },
      procedures: { safety_scan: "hold", drift: { environment_change: "on", period: 86_400 } },
    },
    { or_review: false },
  );
  // A ceiling with neither trust option on, and one with a source opt-out.
  const plain: Policy = { ...ceiling, trust: {} };
  const allKinds = withWrite(plain, "person", {
    allowed_sources: ["user", "document", "tool", "model", "import", "compaction", "external"],
  });
  const bySource: Policy = {
    ...allKinds,
    consent: { opt_outs: [{ scope: "person:omar", source: "user" }] },
  };
  const floorOn = (p: Policy): Policy => ({ ...p, trust: { ...p.trust, unattested_floor: "on" } });
  const CHECKS: {
    what: string;
    base?: Policy;
    change: (p: Policy) => Policy;
    paths: string[];
  }[] = [
    {
      what: "a source added",
      change: (p) =>
        withWrite(p, "team", { allowed_sources: [...row(p, "team").allowed_sources, "model"] }),
      paths: ["write.team.allowed_sources"],
    },
    {
      what: "a lower floor",
      change: (p) => withWrite(p, "org", { confidence_floor: 0.1 }),
      paths: ["write.org.confidence_floor"],
    },
    {
      what: "a class no longer forbidden",
      change: (p) => withWrite(p, "role", { forbidden_classes: [] }),
      paths: ["write.role.forbidden_classes"],
    },
    {
      what: "review dropped",
      change: (p) => withWrite(p, "org", { requires_review: false }),
      paths: ["write.org.requires_review"],
    },
    {
      what: "a write rule the ceiling lacks",
      base: { ...ceiling, write: ceiling.write.filter((r) => r.scope !== "org") },
      change: () => ceiling,
      paths: ["write.org"],
    },
    {
      what: "a readable level added",
      change: (p) => ({
        ...p,
        read: {
          ...p.read,
          matrix: p.read.matrix.map((r) =>
            r.reader === "org" ? { ...r, may_read: ["person", "role", "team", "org"] } : r,
          ),
        },
      }),
      paths: ["read.matrix.org.may_read"],
    },
    {
      what: "a reader row the ceiling lacks",
      base: {
        ...ceiling,
        read: { ...ceiling.read, matrix: ceiling.read.matrix.filter((r) => r.reader !== "org") },
      },
      change: () => ceiling,
      paths: ["read.matrix.org"],
    },
    {
      what: "grants honoured",
      change: (p) => ({ ...p, read: { ...p.read, honour_grants: true } }),
      paths: ["read.honour_grants"],
    },
    {
      what: "a longer ttl",
      change: (p) => withRetention(p, "person", "episodic", { ttl: 99_999_999 }),
      paths: ["retention.person/episodic.ttl"],
    },
    {
      what: "no ttl",
      change: (p) => withRetention(p, "person", "episodic", { ttl: null }),
      paths: ["retention.person/episodic.ttl"],
    },
    {
      what: "a shorter ttl beside an evicting budget (it changes which items count)",
      change: (p) => withRetention(p, "person", "episodic", { ttl: 1 }),
      paths: ["retention.person/episodic.ttl"],
    },
    {
      what: "a larger budget",
      change: (p) => withRetention(p, "team", "semantic", { budget: 10_000_000 }),
      paths: ["retention.team/semantic.budget"],
    },
    {
      what: "an evicting retention rule dropped",
      change: (p) => withRetention(p, "team", "semantic", null),
      paths: ["retention.team/semantic"],
    },
    {
      what: "a budget dropped where the write rule forbids the class (review E2.20-7)",
      base: {
        ...ceiling,
        retention: [
          ...ceiling.retention,
          { scope: "team", class: "episodic", ttl: null, budget: 10, eviction: "recency" },
        ],
      },
      change: (p) => withRetention(p, "team", "episodic", null),
      paths: ["retention.team/episodic"],
    },
    {
      what: "eviction manual where the ceiling evicts (review E2.20-3)",
      change: (p) => withRetention(p, "person", "semantic", { eviction: "manual" }),
      paths: ["retention.person/semantic.eviction"],
    },
    {
      what: "another eviction order",
      change: (p) => withRetention(p, "person", "semantic", { eviction: "recency" }),
      paths: ["retention.person/semantic.eviction"],
    },
    {
      what: "protect_trusted turned on beside an evicting budget (review E2.20-8)",
      base: plain,
      change: (p) => ({ ...p, trust: { protect_trusted: "on" } }),
      paths: ["trust.protect_trusted"],
    },
    {
      what: "fewer confirmations",
      change: (p) => promotion(p, { confirmations: 1 }),
      paths: ["promotion.episodic_to_semantic.confirmations"],
    },
    {
      what: "review added as a path for an episodic item",
      change: (p) => promotion(p, { or_review: true }),
      paths: ["promotion.episodic_to_semantic.or_review"],
    },
    {
      what: "a lower replay pass rate",
      change: (p) => promotion(p, {}, { replay_k: 4, replay_n: 10 }),
      paths: ["promotion.procedural"],
    },
    {
      what: "a lower replay_n at the same replay_k (review E2.20-1)",
      change: (p) => promotion(p, {}, { replay_k: 4, replay_n: 4 }),
      paths: ["promotion.procedural"],
    },
    {
      what: "a higher replay_n at a higher rate (a replay runs exactly replay_n tasks)",
      change: (p) => promotion(p, {}, { replay_k: 6, replay_n: 6 }),
      paths: ["promotion.procedural"],
    },
    {
      what: "the expiry cap turned off",
      change: (p) => ({ ...p, grants: { expiry_cap: "off" } }),
      paths: ["grants.expiry_cap"],
    },
    {
      what: "a weaker secrets guard",
      change: (p) => ({ ...p, content_guards: { ...p.content_guards, secrets: "review" } }),
      paths: ["content_guards.secrets"],
    },
    {
      what: "a weaker injection screen",
      change: (p) => ({
        ...p,
        content_guards: { ...p.content_guards, injection_screen: "default" },
      }),
      paths: ["content_guards.injection_screen"],
    },
    {
      what: "a larger content limit",
      change: (p) => ({
        ...p,
        content_guards: { ...p.content_guards, max_content_bytes: 1_000_000 },
      }),
      paths: ["content_guards.max_content_bytes"],
    },
    {
      what: "protect_trusted turned off",
      change: (p) => ({ ...p, trust: { protect_trusted: "off" } }),
      paths: ["trust.protect_trusted"],
    },
    {
      what: "the floor turned on where the candidate admits external and the ceiling refuses a kind",
      base: withWrite(plain, "person", { allowed_sources: ["document", "external"] }),
      change: floorOn,
      paths: ["trust.unattested_floor"],
    },
    {
      what: "the floor turned on over an opt-out naming a source (review E2.20-6)",
      base: bySource,
      change: floorOn,
      paths: ["trust.unattested_floor"],
    },
    {
      what: "the floor turned on under protect_trusted beside an evicting budget",
      base: { ...allKinds, trust: { protect_trusted: "on" } },
      change: floorOn,
      paths: ["trust.unattested_floor"],
    },
    {
      // Verification N1: the floor records an unattested write at external,
      // which protect_trusted then shields from nothing, where the ceiling
      // records it at the claimed user and shields it from a tool.
      what: "the floor turned on under protect_trusted with no budget at all (verification N1)",
      base: { ...allKinds, retention: [], trust: { protect_trusted: "on" } },
      change: floorOn,
      paths: ["trust.unattested_floor"],
    },
    {
      what: "the floor turned off",
      base: floorOn(ceiling),
      change: (p) => ({ ...p, trust: { protect_trusted: "on" } }),
      paths: ["trust.unattested_floor"],
    },
    {
      what: "an opt-out dropped",
      change: (p) => ({ ...p, consent: { opt_outs: [] } }),
      paths: ["consent.opt_outs"],
    },
    {
      what: "an approver added",
      change: (p) =>
        withRoutes(p, [
          { scope: "org", approvers: ["role:lead", "role:any"], expires_after: 3600 },
          ROUTES[1] as never,
        ]),
      paths: ["approval.routes.org.approvers"],
    },
    {
      what: "a route dropped",
      change: (p) => withRoutes(p, [ROUTES[1] as never]),
      paths: ["approval.routes.org"],
    },
    {
      what: "a longer expiry",
      change: (p) =>
        withRoutes(p, [
          { scope: "org", approvers: ["role:lead"], expires_after: 7200 },
          ROUTES[1] as never,
        ]),
      paths: ["approval.routes.org.expires_after"],
    },
    {
      what: "a scope route under a level route (review E2.20-2)",
      change: (p) =>
        withRoutes(p, [...ROUTES, { scope: "team:platform", approvers: ["role:anyone"] }]),
      paths: [
        "approval.routes.team:platform.approvers",
        "approval.routes.team:platform.expires_after",
      ],
    },
    {
      what: "an owner's acceptance on a route the ceiling does not have",
      change: (p) => withRoutes(p, [...ROUTES, { scope: "person", approvers: ["owner"] }]),
      paths: ["approval.routes.person"],
    },
    {
      what: "a weaker safety scan",
      change: (p) => ({ ...p, procedures: { ...p.procedures, safety_scan: "report" } }),
      paths: ["procedures.safety_scan"],
    },
    {
      what: "drift no longer re-validates on an environment change",
      change: (p) => ({ ...p, procedures: { safety_scan: "hold", drift: { period: 86_400 } } }),
      paths: ["procedures.drift.environment_change"],
    },
    {
      what: "drift re-validates less often",
      change: (p) => ({
        ...p,
        procedures: { safety_scan: "hold", drift: { environment_change: "on", period: 172_800 } },
      }),
      paths: ["procedures.drift.period"],
    },
    {
      what: "drift dropped",
      change: (p) => ({ ...p, procedures: { safety_scan: "hold" } }),
      paths: ["procedures.drift"],
    },
    {
      what: "a lower drift floor (review E2.20-4)",
      change: (p) => withThresholds(p, { "replay-drift.success-floor": 0 }),
      paths: ["lints.thresholds.replay-drift.success-floor"],
    },
    {
      what: "more drift trials",
      change: (p) => withThresholds(p, { "replay-drift.min-trials": 1_000_000 }),
      paths: ["lints.thresholds.replay-drift.min-trials"],
    },
    {
      // Verification N2: a restore. Plane.revalidate restores a drift-retired
      // procedure that reaches the floor after the minimum trials, and refuses
      // every restore when the policy has no drift.
      what: "drift added where the ceiling has none: it restores what the ceiling leaves retired (verification N2)",
      base: { ...ceiling, procedures: { safety_scan: "hold" } },
      change: () => ceiling,
      paths: ["procedures.drift"],
    },
    {
      what: "fewer drift trials: a restore after fewer trials (verification N2)",
      change: (p) => withThresholds(p, { "replay-drift.min-trials": 2 }),
      paths: ["lints.thresholds.replay-drift.min-trials"],
    },
    {
      what: "a drift threshold removed, which turns drift off",
      change: (p) => withThresholds(p, { "replay-drift.success-floor": undefined }),
      paths: ["procedures.drift"],
    },
  ];

  test.each(CHECKS.map((c) => [c.what, c] as const))("%s is a widening", (_what, c) => {
    const base = c.base ?? ceiling;
    expect(ceilingWidenings(base, base)).toEqual([]);
    expect(ceilingWidenings(c.change(base), base).map((w) => w.path)).toEqual(c.paths);
  });

  test("narrowing on every dimension is within the ceiling", () => {
    const narrower: Policy = promotion(
      {
        ...ceiling,
        write: ceiling.write.map((r) => ({
          ...r,
          allowed_sources: ["user"],
          confidence_floor: 1,
          forbidden_classes: ["episodic", "semantic", "procedural"],
          requires_review: true,
        })),
        read: {
          matrix: ceiling.read.matrix.map((r) => ({ ...r, may_read: [] })),
          honour_grants: false,
        },
        // Smaller budgets in the same order over the same ttls; a ttl where the ceiling evicts nothing.
        retention: ceiling.retention.map((r) =>
          r.budget !== null && r.eviction !== "manual" ? { ...r, budget: 1 } : { ...r, ttl: 1 },
        ),
        approval: {
          routes: [
            { scope: "org", approvers: [], expires_after: 60 },
            { scope: "team", approvers: ["role:lead"], expires_after: 60 },
            { scope: "team:platform", approvers: ["role:lead"], expires_after: 60 },
            { scope: "role", approvers: ["role:lead"] },
          ].map((r) => (r.approvers.length === 0 ? { ...r, approvers: ["role:lead"] } : r)),
        },
        consent: {
          opt_outs: [
            ...(ceiling.consent?.opt_outs ?? []),
            { scope: "person:omar", topic: "money" },
          ],
        },
        procedures: { safety_scan: "hold", drift: { environment_change: "on", period: 3600 } },
      },
      { confirmations: 5 },
      { replay_k: 5, replay_n: 5 },
    );
    const strictest = withThresholds(narrower, {
      "replay-drift.success-floor": 0.9,
    });
    expect(ceilingWidenings(strictest, ceiling)).toEqual([]);
  });

  test("policyDiff and the case runner refuse what the loader refuses (review E2.20-9)", () => {
    // A first team rule wide open and a second equal to the ceiling's: the
    // evaluator takes the first, so the diff may not compare the second.
    const wide = {
      ...row(medium, "team"),
      allowed_sources: [...row(medium, "team").allowed_sources, "model" as const],
    };
    const twice: Policy = { ...medium, write: [wide, ...medium.write] };
    expect(() => policyDiff(medium, twice)).toThrow(InvalidCallError);
    expect(() => policyDiff(medium, twice)).toThrow(
      /candidate preset\.medium: write\.\d+\.scope: a second write rule for team/,
    );
    expect(() => policyDiff(medium, medium, twice)).toThrow(/ceiling preset\.medium/);
    // erasure.mode is built (card E9.13): the diff takes it.
    const shred = { ...medium, erasure: { mode: "shred" } } as Policy;
    expect(() => policyDiff(medium, shred)).not.toThrow();
    const gap: Policy = {
      ...medium,
      read: { ...medium.read, matrix: medium.read.matrix.slice(1) },
    };
    expect(() => policyDiff(medium, gap)).toThrow(/no read matrix row for person/);
    expect(() => runCaseSuite(twice, parseCaseSuite(SMALL, "s.yaml"))).toThrow(
      /a second write rule for team/,
    );
    // Even so, ceilingWidenings alone keys a rule by its first occurrence, as the evaluator does.
    expect(ceilingWidenings(twice, medium).map((w) => w.path)).toEqual([
      "write.team.allowed_sources",
    ]);
  });

  test("lint and erasure changes are listed but never a widening", () => {
    const changed: Policy = { ...medium, lints: { ...medium.lints, enabled: [] } };
    expect(ceilingWidenings(changed, medium)).toEqual([]);
    expect(structuralChanges(medium, changed).map((c) => c.path)).toEqual(["lints.enabled"]);
  });
});
