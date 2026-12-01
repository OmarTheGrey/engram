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
import type { Actor } from "../../../src/actor.ts";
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

  test("a policy setting an option nothing builds is refused, as simulate refuses it", () => {
    const unbuilt = { ...loadPreset("medium"), erasure: { mode: "shred" } } as Policy;
    expect(() => runCaseSuite(unbuilt, parseCaseSuite(SMALL, "s.yaml"))).toThrow(
      /erasure\.mode is not built yet/,
    );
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

  test("the suites are executable documentation: each preset's suite fails under another", () => {
    // The medium suite under strict: strict denies what medium allows, so cases fail, explained.
    const report = runCaseSuite(loadPreset("strict"), suiteOf(PRESET_SUITE("medium")));
    expect(report.failed).toBeGreaterThan(0);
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

  test("the presets are nested: strict within medium within permissive, and not back", () => {
    expect(ceilingWidenings(strict, medium)).toEqual([]);
    expect(ceilingWidenings(medium, permissive)).toEqual([]);
    expect(ceilingWidenings(strict, permissive)).toEqual([]);
    expect(ceilingWidenings(medium, strict).length).toBeGreaterThan(0);
    expect(ceilingWidenings(permissive, medium).length).toBeGreaterThan(0);
    for (const p of [strict, medium, permissive]) expect(ceilingWidenings(p, p)).toEqual([]);
  });

  test("medium-trust is not within medium: it admits external content to person scope", () => {
    const widenings = ceilingWidenings(loadPreset("medium-trust"), medium);
    expect(widenings).toEqual([
      {
        path: "write.person.allowed_sources",
        ceiling: ["compaction", "document", "import", "model", "tool", "user"],
        candidate: ["compaction", "document", "external", "import", "model", "tool", "user"],
        reason: "the candidate admits external in person scope, which the ceiling does not",
      },
    ]);
  });

  test("policyDiff: the baseline is the ceiling unless one is named", () => {
    const own = policyDiff(medium, permissive);
    expect(own.ceiling).toBe("preset.medium v1");
    expect(own.within).toBe(false);
    const named = policyDiff(medium, permissive, permissive);
    expect(named).toMatchObject({
      baseline: "preset.medium v1",
      candidate: "preset.permissive v1",
      ceiling: "preset.permissive v1",
      within: true,
      widenings: [],
    });
    expect(named.changes.length).toBeGreaterThan(0);
  });

  // One case per dimension: the change, and the path it is flagged at.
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
  const DIMENSIONS: [string, (p: Policy) => Policy, string][] = [
    [
      "a source added",
      (p) =>
        withWrite(p, "team", { allowed_sources: [...row(p, "team").allowed_sources, "model"] }),
      "write.team.allowed_sources",
    ],
    [
      "a lower floor",
      (p) => withWrite(p, "org", { confidence_floor: 0.1 }),
      "write.org.confidence_floor",
    ],
    [
      "a class no longer forbidden",
      (p) => withWrite(p, "role", { forbidden_classes: [] }),
      "write.role.forbidden_classes",
    ],
    [
      "review dropped",
      (p) => withWrite(p, "org", { requires_review: false }),
      "write.org.requires_review",
    ],
    ["a write rule the ceiling lacks", (p) => p, "write.org"],
    [
      "a readable level added",
      (p) => ({
        ...p,
        read: {
          ...p.read,
          matrix: p.read.matrix.map((r) =>
            r.reader === "org" ? { ...r, may_read: ["person", "role", "team", "org"] } : r,
          ),
        },
      }),
      "read.matrix.org.may_read",
    ],
    ["a reader row the ceiling lacks", (p) => p, "read.matrix.org"],
    [
      "grants honoured",
      (p) => ({ ...p, read: { ...p.read, honour_grants: true } }),
      "read.honour_grants",
    ],
    [
      "a longer ttl",
      (p) => ({
        ...p,
        retention: p.retention.map((r) =>
          r.scope === "person" && r.class === "episodic" ? { ...r, ttl: 99_999_999 } : r,
        ),
      }),
      "retention.person/episodic.ttl",
    ],
    [
      "no ttl",
      (p) => ({
        ...p,
        retention: p.retention.map((r) =>
          r.scope === "person" && r.class === "episodic" ? { ...r, ttl: null } : r,
        ),
      }),
      "retention.person/episodic.ttl",
    ],
    [
      "a larger budget",
      (p) => ({
        ...p,
        retention: p.retention.map((r) =>
          r.scope === "team" && r.class === "semantic" ? { ...r, budget: 10_000_000 } : r,
        ),
      }),
      "retention.team/semantic.budget",
    ],
    [
      "a retention rule dropped",
      (p) => ({
        ...p,
        retention: p.retention.filter((r) => !(r.scope === "team" && r.class === "semantic")),
      }),
      "retention.team/semantic",
    ],
    [
      "fewer confirmations",
      (p) => ({
        ...p,
        promotion: {
          ...p.promotion,
          episodic_to_semantic: { ...p.promotion.episodic_to_semantic, confirmations: 1 },
        },
      }),
      "promotion.episodic_to_semantic.confirmations",
    ],
    [
      "a lower replay pass rate",
      (p) => ({ ...p, promotion: { ...p.promotion, procedural: { replay_k: 4, replay_n: 10 } } }),
      "promotion.procedural",
    ],
    [
      "the expiry cap turned off",
      (p) => ({ ...p, grants: { expiry_cap: "off" } }),
      "grants.expiry_cap",
    ],
    [
      "a weaker secrets guard",
      (p) => ({ ...p, content_guards: { ...p.content_guards, secrets: "review" } }),
      "content_guards.secrets",
    ],
    [
      "a weaker injection screen",
      (p) => ({ ...p, content_guards: { ...p.content_guards, injection_screen: "default" } }),
      "content_guards.injection_screen",
    ],
    [
      "a larger content limit",
      (p) => ({ ...p, content_guards: { ...p.content_guards, max_content_bytes: 1_000_000 } }),
      "content_guards.max_content_bytes",
    ],
    [
      "a trust floor off",
      (p) => ({ ...p, trust: { protect_trusted: "off" } }),
      "trust.protect_trusted",
    ],
    ["an opt-out dropped", (p) => ({ ...p, consent: { opt_outs: [] } }), "consent.opt_outs"],
    [
      "an approver added",
      (p) => ({
        ...p,
        approval: { routes: [{ scope: "org", approvers: ["role:lead", "role:any"] }] },
      }),
      "approval.routes.org.approvers",
    ],
    [
      "a weaker safety scan",
      (p) => ({ ...p, procedures: { safety_scan: "report" } }),
      "procedures.safety_scan",
    ],
  ];
  // The ceiling: medium with every option at its strictest and org closed to a reader row.
  const ceiling: Policy = {
    ...medium,
    read: { matrix: medium.read.matrix, honour_grants: false },
    grants: { expiry_cap: "on" },
    content_guards: { secrets: "block", injection_screen: "hardened", max_content_bytes: 4096 },
    trust: { protect_trusted: "on" },
    consent: { opt_outs: [{ scope: "person:omar", topic: "health" }] },
    approval: { routes: [{ scope: "org", approvers: ["role:lead"] }] },
    procedures: { safety_scan: "hold" },
  };

  test.each(DIMENSIONS)("%s is a widening", (what, change, path) => {
    let base = ceiling;
    let candidate = change(ceiling);
    if (what === "a write rule the ceiling lacks")
      base = { ...ceiling, write: ceiling.write.filter((r) => r.scope !== "org") };
    if (what === "a reader row the ceiling lacks")
      base = {
        ...ceiling,
        read: { ...ceiling.read, matrix: ceiling.read.matrix.filter((r) => r.reader !== "org") },
      };
    if (what === "a write rule the ceiling lacks" || what === "a reader row the ceiling lacks")
      candidate = ceiling;
    expect(ceilingWidenings(base, base)).toEqual([]);
    const flagged = ceilingWidenings(candidate, base).map((w) => w.path);
    expect(flagged).toEqual([path]);
  });

  test("narrowing on every dimension is within the ceiling", () => {
    const narrower: Policy = {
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
      retention: ceiling.retention.map((r) => ({ ...r, ttl: 1, budget: 1 })),
      approval: { routes: [{ scope: "org", approvers: ["role:lead"], expires_after: 60 }] },
      consent: {
        opt_outs: [...(ceiling.consent?.opt_outs ?? []), { scope: "person:omar", topic: "money" }],
      },
    };
    expect(ceilingWidenings(narrower, ceiling)).toEqual([]);
  });

  test("lint and erasure changes are listed but never a widening", () => {
    const changed: Policy = { ...medium, lints: { ...medium.lints, enabled: [] } };
    expect(ceilingWidenings(changed, medium)).toEqual([]);
    expect(structuralChanges(medium, changed).map((c) => c.path)).toEqual(["lints.enabled"]);
  });
});
