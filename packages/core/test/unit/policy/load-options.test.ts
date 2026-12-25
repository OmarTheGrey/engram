// Acceptance for card E2.14 of the second absorb plan: the policy options
// seven later cards build on (lints.model.evidence, procedures.safety_scan,
// procedures.drift, consent, erasure.mode, approval, grants.expiry_cap), added
// under ADR 0002's decision D2: optional, without a default, so a policy
// without them parses and serialises byte for byte as before. Absent is the
// only value the loader accepts until each option's card builds it: every
// value the schema admits is refused, at its key, naming that card. Each
// consuming card removes its own row of NOT_BUILT below, as it lifts the
// refusal in policy/load.ts. Card E2.21 (part 2) removed grants.expiry_cap's
// row: the option loads, runs and stays refused by the Cedar export, which
// cannot state a rule judged grant by grant (the describe near the end).
// Card E9.13 removed erasure.mode's, the last: the table is empty, and the
// describe at the end holds the option to what the loader, Plane.simulate
// and the Cedar export now do with it.
//
// Card TW39 of the Twin plan refilled it on the same model, with the four
// options that plan's cards read (confirmation, purposes, offboarding and
// procedures.person_content, for TW8, TW20, TW28 and TW42): the describes
// from "the Twin plan's options" on. Each of those cards deletes its row of
// TW39_NOT_BUILT below, and its row of NOT_BUILT_YET, with a loader test of
// its own.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parse as parseYaml } from "yaml";
import { InvalidCallError } from "../../../src/actor.ts";
import { allEvents } from "../../../src/events.ts";
import { CedarExportError, exportCedar } from "../../../src/policy/cedar.ts";
import {
  ceilingWidenings,
  POLICY_WIDENING,
  PROCEDURE_WIDENING,
  policyDiff,
  structuralChanges,
} from "../../../src/policy/diff.ts";
import {
  EXTRA_PRESETS,
  loadPreset,
  PolicyError,
  type PolicyProblem,
  PRESETS,
  type PresetName,
  parsePolicy,
} from "../../../src/policy/load.ts";
import { NOT_BUILT_YET, notBuiltOptions } from "../../../src/policy/options.ts";
import { Policy, ProcedureOptions } from "../../../src/schema.ts";
import { fresh } from "../plane/helpers.ts";

const VALID = `id: test-policy
version: 1
write:
  - { scope: person, allowed_sources: [user, model], confidence_floor: 0.5, forbidden_classes: [], requires_review: false }
  - { scope: role, allowed_sources: [user], confidence_floor: 0.5, forbidden_classes: [], requires_review: false }
  - { scope: team, allowed_sources: [user], confidence_floor: 0.5, forbidden_classes: [], requires_review: false }
  - { scope: org, allowed_sources: [user], confidence_floor: 0.5, forbidden_classes: [], requires_review: false }
read:
  matrix:
    - { reader: person, may_read: [person, org] }
    - { reader: role, may_read: [role, org] }
    - { reader: team, may_read: [team, org] }
    - { reader: org, may_read: [org] }
  honour_grants: true
retention:
  - { scope: person, class: episodic, ttl: 86400, budget: null, eviction: recency }
promotion:
  episodic_to_semantic: { confirmations: 3, or_review: true }
  procedural: { replay_k: 4, replay_n: 5 }
lints:
  enabled: [expired-validity]
  thresholds: {}
schema_version: 1
`;

/**
 * The top-level keys card E2.14 added and card TW39 then added; `lints.model`
 * is nested in an existing block, and `procedures.person_content` (TW39) in
 * E2.14's `procedures`.
 */
const NEW_KEYS = [
  "procedures",
  "consent",
  "erasure",
  "approval",
  "grants",
  "confirmation",
  "purposes",
  "offboarding",
  // Card GV9 (ADR 0073, decision 30): the sensitivity block cards GV10 and GV11 read.
  "sensitivity",
] as const;

/** VALID with `yaml` (top-level blocks) inserted before `schema_version`. */
const withBlocks = (yaml: string) =>
  VALID.replace("schema_version: 1\n", `${yaml}schema_version: 1\n`);
/** VALID with `yaml` (indented under lints) added to the lints block. */
const withLints = (yaml: string) =>
  VALID.replace("  thresholds: {}\n", `  thresholds: {}\n${yaml}`);

function problemsOf(text: string): PolicyProblem[] {
  try {
    parsePolicy(text, "test.yaml");
  } catch (e) {
    expect(e).toBeInstanceOf(PolicyError);
    return (e as PolicyError).problems;
  }
  throw new Error("expected the policy to be rejected");
}

describe("absent, every option parses as today", () => {
  test("a policy without the options has none of their keys", () => {
    const policy = parsePolicy(VALID, "test.yaml");
    for (const key of NEW_KEYS) expect(key in policy, key).toBe(false);
    expect("model" in policy.lints).toBe(false);
    expect(Object.keys(policy.lints)).toEqual(["enabled", "thresholds"]);
  });

  // The hashes card E2.8 took on main before its own change, which this card
  // must not move either: C3 and C4 embed the parsed preset in their prompts,
  // and the cassette key hashes the prompt.
  const BEFORE: Record<PresetName, string> = {
    strict: "dda81773bc1e010da0831d947515e6d0b76e90e402ee26235bb2375104aa10b6",
    medium: "d6da16ae501dbb7ac29038e65f13a066606093e18428a78a2fe96907ff5855f0",
    permissive: "d2349a547842d245d82a04aa4a6babb709bec7f6f2470e7caee8785097501c23",
  };
  test.each(PRESETS)(
    "the registered preset %s parses to the same bytes, with none of them",
    (name) => {
      const policy = loadPreset(name);
      expect(createHash("sha256").update(JSON.stringify(policy)).digest("hex")).toBe(BEFORE[name]);
      for (const key of NEW_KEYS) expect(key in policy, key).toBe(false);
      expect("model" in policy.lints).toBe(false);
    },
  );

  const PROFILES = ["twin", "knowledge"].map(
    (p) => new URL(`../../../../pi-package/profiles/${p}.yaml`, import.meta.url),
  );
  test.each([...EXTRA_PRESETS])("the bundled preset %s sets none of them", (name) => {
    const policy = loadPreset(name);
    for (const key of NEW_KEYS) expect(key in policy, key).toBe(false);
    expect("model" in policy.lints).toBe(false);
  });
  // Card E2.21 sets grants.expiry_cap on in both profiles, the lead's answer
  // of 2026-11-25; every other option stays absent there.
  test.each(PROFILES)("the profile %s sets none of them but grants.expiry_cap", (url) => {
    const policy = parsePolicy(readFileSync(url, "utf8"), url.pathname);
    for (const key of NEW_KEYS.filter((k) => k !== "grants"))
      expect(key in policy, key).toBe(false);
    expect(policy.grants).toEqual({ expiry_cap: "on" });
    expect("model" in policy.lints).toBe(false);
  });

  // Card TW39: the twin and knowledge profiles' parsed bytes, taken on main
  // at bda5d83e before that card's change, as card E2.8 took the presets',
  // and taken again, unchanged, on main at 5316921f (TW48, #259), the main
  // its review fix pass sits on. The members' dogfood runs on twin.yaml (the Twin plan, section 4, rule
  // 4), so no schema card may change what it parses to.
  const PROFILE_BEFORE: Record<string, string> = {
    twin: "5fe008543a1d34e64fc1c93137780a441b8e213bd90e246283c332ff4093d193",
    knowledge: "1b0f7b243176e1350306cad683b2a1093dd74e60b9b4d9a9125d7ac1202bf24c",
  };
  test.each(Object.keys(PROFILE_BEFORE))("the profile %s parses to the same bytes", (name) => {
    const url = new URL(`../../../../pi-package/profiles/${name}.yaml`, import.meta.url);
    const policy = parsePolicy(readFileSync(url, "utf8"), `${name}.yaml`);
    expect(createHash("sha256").update(JSON.stringify(policy)).digest("hex")).toBe(
      PROFILE_BEFORE[name],
    );
    expect(policy.procedures).toBeUndefined();
  });

  test("an empty container holds every option absent and loads as written", () => {
    const text = withLints("  model: {}\n").replace(
      "schema_version: 1\n",
      "procedures: {}\nerasure: {}\ngrants: {}\nschema_version: 1\n",
    );
    const policy = parsePolicy(text, "test.yaml");
    expect(policy.lints.model).toEqual({});
    expect(policy.procedures).toEqual({});
    expect(policy.erasure).toEqual({});
    expect(policy.grants).toEqual({});
  });
});

// Each option the loader refused until its card built it: card L9 built
// lints.model.evidence (test/unit/lint/evidence.test.ts), card E2.19 approval
// (test/unit/plane/approvals.test.ts), card E9.12 consent
// (test/unit/policy/consent.test.ts), card E2.21 grants.expiry_cap and card
// E9.13 erasure.mode (both below). None of E2.14's is left; the table holds
// only card TW39's rows (the describes at the end).
test("no option of card E2.14 is refused as not built", () => {
  const e214 = [
    "lints.model.evidence",
    "procedures.safety_scan",
    "procedures.drift",
    "consent",
    "erasure.mode",
    "approval",
    "grants.expiry_cap",
  ];
  expect(NOT_BUILT_YET.filter((r) => e214.includes(r.path.join(".")))).toEqual([]);
});

describe("the options' schemas", () => {
  test.each([
    ["erasure.mode", withBlocks("erasure:\n  mode: delete\n")],
    ["procedures.safety_scan", withBlocks("procedures:\n  safety_scan: block\n")],
    ["grants.expiry_cap", withBlocks("grants:\n  expiry_cap: 365\n")],
    ["lints.model.evidence", withLints("  model:\n    evidence: yes please\n")],
    ["procedures.drift.period", withBlocks("procedures:\n  drift:\n    period: 0\n")],
  ])("an unknown value of %s is reported at its path", (option, text) => {
    expect(Policy.safeParse(parseYaml(text)).success).toBe(false);
    const [p, ...rest] = problemsOf(text);
    expect(rest).toEqual([]);
    expect(p?.path).toEqual(option.split("."));
    expect(p?.message).not.toContain("not built yet");
  });

  test.each([
    ["grants", withBlocks("grants:\n  expiry_cap: 'on'\n  limit: 10\n")],
    ["procedures", withBlocks("procedures:\n  rollback: 'on'\n")],
    ["lints.model", withLints("  model:\n    grounding: 'on'\n")],
  ])("an unknown option inside %s is reported", (block, text) => {
    const problems = problemsOf(text);
    expect(
      problems.some((p) => p.path.join(".") === block && /unknown field/.test(p.message)),
    ).toBe(true);
  });

  test("a consent opt-out names a person scope, and an approval route at least one approver", () => {
    for (const text of [
      withBlocks("consent:\n  opt_outs:\n    - { scope: team:platform, topic: health }\n"),
      withBlocks("approval:\n  routes:\n    - { scope: team, approvers: [] }\n"),
      // An approver is owner, role:<id> or person:<id>: no typo, no agent, no team.
      withBlocks("approval:\n  routes:\n    - { scope: team, approvers: [rol:lead] }\n"),
      withBlocks("approval:\n  routes:\n    - { scope: team, approvers: [agent:pi] }\n"),
      withBlocks("approval:\n  routes:\n    - { scope: team, approvers: [team:platform] }\n"),
      withBlocks("approval:\n  routes:\n    - { scope: team, approvers: [Owner] }\n"),
    ])
      expect(Policy.safeParse(parseYaml(text)).success).toBe(false);
  });

  test("a switch YAML 1.1 reads as a boolean is reported with a hint to quote it", () => {
    for (const [option, text] of [
      ["grants.expiry_cap", withBlocks("grants:\n  expiry_cap: on\n")],
      ["lints.model.evidence", withLints("  model:\n    evidence: on\n")],
    ] as const) {
      const [p, ...rest] = problemsOf(`%YAML 1.1\n---\n${text}`);
      expect(rest).toEqual([]);
      expect(p?.path).toEqual(option.split("."));
      expect(p?.message).toContain("quote the value");
    }
  });
});

// The review of 2026-11-28: a policy object that never met the loader (the
// HTTP simulate route's candidate, a policy built in code handed to
// exportCedar) is held to the same refusal, through notBuiltOptions. With
// the table empty, nothing is refused that way; the check stays for the next
// option a schema card adds unbuilt.
describe("readers of an already-parsed policy refuse what the loader refuses", () => {
  const medium = loadPreset("medium");

  test("a registered preset and an empty container set nothing", () => {
    for (const name of PRESETS) expect(notBuiltOptions(loadPreset(name))).toEqual([]);
    const empty: Policy = {
      ...medium,
      lints: { ...medium.lints, model: {} },
      procedures: {},
      erasure: {},
      grants: {},
    };
    expect(notBuiltOptions(empty)).toEqual([]);
  });

  test("Plane.simulate and exportCedar still take a policy that sets none of them", async () => {
    const { plane } = fresh(medium);
    const report = await plane.simulate({ id: "w", actors: {}, steps: [] }, loadPreset("strict"));
    expect(report.changed).toEqual([]);
    expect(exportCedar(medium).policies.length).toBeGreaterThan(0);
  });
});

// Card E2.21, part 2: grants.expiry_cap is built. The loader takes it, off or
// on, quoted or not; the plane runs it (test/unit/plane/write-grants.test.ts);
// Plane.simulate takes it as a candidate; the Cedar export takes it off and
// refuses it on, with its reason (ADR 0041, decision 5), since the cap and the
// first-write rule judge every grant of a list, which Cedar cannot quantify.
describe("grants.expiry_cap, built by card E2.21", () => {
  const medium = loadPreset("medium");

  test.each([
    ["off", 'grants:\n  expiry_cap: "off"\n'],
    ["on", 'grants:\n  expiry_cap: "on"\n'],
    ["on", "grants:\n  expiry_cap: on\n"],
  ])("the loader takes expiry_cap: %s", (value, block) => {
    expect(parsePolicy(withBlocks(block), "policy").grants).toEqual({ expiry_cap: value });
  });

  test("notBuiltOptions no longer names it, off or on", () => {
    for (const v of ["off", "on"] as const)
      expect(notBuiltOptions({ ...medium, grants: { expiry_cap: v } })).toEqual([]);
    expect(NOT_BUILT_YET.some((r) => r.path.join(".") === "grants.expiry_cap")).toBe(false);
  });

  test("the twin and knowledge profiles set it on; no registered preset sets it", () => {
    for (const name of ["twin", "knowledge"]) {
      const url = new URL(`../../../../pi-package/profiles/${name}.yaml`, import.meta.url);
      expect(parsePolicy(readFileSync(url, "utf8"), `${name}.yaml`).grants).toEqual({
        expiry_cap: "on",
      });
    }
    for (const name of [...PRESETS, ...EXTRA_PRESETS])
      expect(loadPreset(name as PresetName).grants).toBeUndefined();
  });

  test("the Cedar export takes it off and refuses it on, naming why", () => {
    expect(exportCedar({ ...medium, grants: { expiry_cap: "off" } })).toEqual(exportCedar(medium));
    const on: Policy = { ...medium, grants: { expiry_cap: "on" } };
    expect(() => exportCedar(on)).toThrow(CedarExportError);
    expect(() => exportCedar(on)).toThrow("grants.expiry_cap");
    expect(() => exportCedar(on)).toThrow("grant by grant");
    expect(() => exportCedar(on)).not.toThrow("not built yet");
  });

  test("Plane.simulate takes it as a candidate", async () => {
    const { plane } = fresh(medium);
    const report = await plane.simulate(
      { id: "w", actors: {}, steps: [] },
      { ...medium, grants: { expiry_cap: "on" } },
    );
    expect(report.changed).toEqual([]);
  });
});

// Card E9.13: erasure.mode is built (ADR 0051). The loader takes redact and
// shred; absent and redact are today's redaction, and the Cedar export of
// either is the same text as without the block; shred is exported with a
// header line saying what it changes outside the exported gate. No
// registered preset or profile sets it.
describe("erasure.mode, built by card E9.13", () => {
  const medium = loadPreset("medium");

  test.each(["redact", "shred"] as const)("the loader takes mode: %s", (mode) => {
    const text = withBlocks(`erasure:\n  mode: ${mode}\n`);
    expect(parsePolicy(text, "policy").erasure).toEqual({ mode });
  });

  test("notBuiltOptions does not name it", () => {
    for (const mode of ["redact", "shred"] as const)
      expect(notBuiltOptions({ ...medium, erasure: { mode } })).toEqual([]);
  });

  test("no registered preset, bundled preset or profile sets it", () => {
    for (const name of [...PRESETS, ...EXTRA_PRESETS])
      expect(loadPreset(name as PresetName).erasure).toBeUndefined();
    for (const name of ["twin", "knowledge"]) {
      const url = new URL(`../../../../pi-package/profiles/${name}.yaml`, import.meta.url);
      expect(parsePolicy(readFileSync(url, "utf8"), `${name}.yaml`).erasure).toBeUndefined();
    }
  });

  test("the Cedar export of redact is the export without it; shred adds one header line", () => {
    expect(exportCedar({ ...medium, erasure: { mode: "redact" } })).toEqual(exportCedar(medium));
    const shred = exportCedar({ ...medium, erasure: { mode: "shred" } });
    expect(shred.rules).toEqual(exportCedar(medium).rules);
    const extra = shred.policies
      .split("\n")
      .filter((l) => !exportCedar(medium).policies.split("\n").includes(l));
    expect(extra).toHaveLength(1);
    expect(extra[0]).toContain("Not exported: erasure.mode shred");
  });

  test("Plane.simulate takes it as a candidate", async () => {
    const { plane } = fresh(medium);
    const report = await plane.simulate(
      { id: "w", actors: {}, steps: [] },
      { ...medium, erasure: { mode: "shred" } },
    );
    expect(report.changed).toEqual([]);
  });
});

// Card TW39 of the Twin plan: the policy options four of that plan's cards
// read, added under ADR 0002's decision D2 on card E2.14's model. Each is
// optional with no default and absent from every registered preset and
// profile (the hash pins above). Every present value is refused, naming its
// card, until that card builds it: confirmation, purposes and offboarding as
// whole blocks, since an empty `offboarding: {}` would already mean a
// thirty-day redirect window (TW28) and an empty `confirmation: {}` names the
// act it governs; procedures.person_content by its path, since `procedures`
// holds options already built (D4, D5). Card TW8 built confirmation and
// lifted its row (the describe after the next); card TW42 built
// procedures.person_content and lifted its row (distill/person-content.ts).
// Card GV10 built purposes.list and purposes.reach (policy/clearance.ts):
// the purposes row names the forbid entries alone, which stay card TW20's.
const TW39_NOT_BUILT = [
  { path: ["purposes", "forbid"], card: "TW20" },
  { path: ["offboarding"], card: "TW28" },
];

/** Values the schema admits for each option, as YAML blocks before schema_version. */
const TW39_VALUES: Record<string, string[]> = {
  confirmation: [
    "confirmation: {}\n",
    'confirmation:\n  delegated: "off"\n',
    'confirmation:\n  delegated: "on"\n',
  ],
  "purposes.forbid": [
    "purposes:\n  list: [support, evaluation]\n  forbid: []\n",
    "purposes:\n  list: [support, evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [person] }\n",
    "purposes:\n  list: [support, evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [person, role] }\n  reach:\n    - { purpose: support, level: normal }\n    - { purpose: evaluation, level: public }\n",
  ],
  purposes: [
    "purposes:\n  list: [evaluation]\n",
    "purposes:\n  list: [support, evaluation]\n  forbid: []\n",
    "purposes:\n  list: [support, evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [person] }\n",
    "purposes:\n  list: [support]\n  reach:\n    - { purpose: support, level: private }\n",
    "purposes:\n  list: [support, evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [person, role] }\n  reach:\n    - { purpose: support, level: normal }\n    - { purpose: evaluation, level: public }\n",
  ],
  offboarding: [
    "offboarding: {}\n",
    "offboarding:\n  redirect_days: 30\n",
    "offboarding:\n  completers: [person:hr-lead]\n",
    "offboarding:\n  redirect_days: 90\n  completers: [person:hr-lead, person:it.admin]\n",
  ],
  "procedures.person_content": [
    "procedures:\n  person_content:\n    threshold: 0.5\n",
    "procedures:\n  person_content:\n    threshold: 1\n",
    "procedures:\n  safety_scan: report\n  person_content:\n    threshold: 0.01\n",
  ],
};

describe("the Twin plan's options (card TW39): absent by default, refused until their cards", () => {
  test("the shared table holds one row per option not built, naming TW20 and TW28, then card GV9's rows", () => {
    expect(NOT_BUILT_YET).toEqual([...TW39_NOT_BUILT, ...GV9_NOT_BUILT]);
  });

  test("no registered preset, bundled preset or profile sets one", () => {
    for (const name of [...PRESETS, ...EXTRA_PRESETS]) {
      const policy = loadPreset(name as PresetName);
      expect(notBuiltOptions(policy)).toEqual([]);
      expect(policy.procedures?.person_content).toBeUndefined();
    }
    for (const name of ["twin", "knowledge"]) {
      const url = new URL(`../../../../pi-package/profiles/${name}.yaml`, import.meta.url);
      expect(notBuiltOptions(parsePolicy(readFileSync(url, "utf8"), `${name}.yaml`))).toEqual([]);
    }
  });

  const cases = TW39_NOT_BUILT.flatMap(({ path, card }) =>
    (TW39_VALUES[path.join(".")] ?? []).map((block) => [path.join("."), card, block] as const),
  );
  test.each(cases)("%s is refused naming card %s, at its key: %j", (option, card, block) => {
    const text = withBlocks(block);
    // The schema admits the value; the refusal is the loader's.
    expect(Policy.safeParse(parseYaml(text)).success).toBe(true);
    const [p, ...rest] = problemsOf(text);
    expect(rest).toEqual([]);
    expect(p?.path).toEqual(option.split("."));
    expect(p?.message).toContain(`${option} is not built yet: card ${card} builds it`);
    expect(p?.message).toContain("absent is today's behaviour");
    const key = option.split(".").at(-1) as string;
    const lines = text.split("\n");
    const line = lines.findIndex((l) => l.trimStart().startsWith(`${key}:`));
    expect([p?.line, p?.col]).toEqual([line + 1, (lines[line] ?? "").indexOf(key) + 1]);
  });

  test("a policy setting all four is refused twice, in the table's order: confirmation (card TW8) and procedures.person_content (card TW42) are built", () => {
    const text = withBlocks(
      [
        TW39_VALUES.confirmation?.[2],
        TW39_VALUES.purposes?.[4],
        TW39_VALUES.offboarding?.[3],
        TW39_VALUES["procedures.person_content"]?.[0],
      ].join(""),
    );
    expect(problemsOf(text).map((p) => p.path.join("."))).toEqual([
      "purposes.forbid",
      "offboarding",
    ]);
  });

  // Card GV10: purposes.list and purposes.reach are built; a block without
  // forbid entries loads, and the Cedar export refuses a reach (clearance)
  // and exports a list alone as absent.
  test.each([(TW39_VALUES.purposes ?? [])[0] as string, (TW39_VALUES.purposes ?? [])[3] as string])(
    "purposes without forbid loads since card GV10 built it: %j",
    (block) => {
      const policy = parsePolicy(withBlocks(block), "policy");
      expect(notBuiltOptions(policy)).toEqual([]);
      const { purposes: _, ...plain } = policy;
      if (policy.purposes?.reach === undefined)
        expect(exportCedar(policy)).toEqual(exportCedar(plain as Policy));
      else expect(() => exportCedar(policy)).toThrow(/does not translate clearance/);
    },
  );

  // Card TW42: procedures.person_content is built (distill/person-content.ts);
  // every value the schema admits loads, and the Cedar export, which models
  // reads and writes and no promotion, exports it as absent, as it does
  // procedures.safety_scan.
  test.each(TW39_VALUES["procedures.person_content"] ?? [])(
    "procedures.person_content loads since card TW42 built it: %j",
    (block) => {
      const policy = parsePolicy(withBlocks(block), "policy");
      expect(notBuiltOptions(policy)).toEqual([]);
      expect(policy.procedures?.person_content?.threshold).toBeGreaterThan(0);
      const { procedures: _, ...plain } = policy;
      expect(exportCedar(policy)).toEqual(exportCedar(plain as Policy));
    },
  );

  // Card TW8: confirmation is built (policy/confirm.ts); every value the
  // schema admits loads, and only `delegated: on` changes a decision.
  test.each(TW39_VALUES.confirmation ?? [])(
    "confirmation loads since card TW8 built it: %j",
    (block) => {
      const policy = parsePolicy(withBlocks(block), "policy");
      expect(notBuiltOptions(policy)).toEqual([]);
      expect(policy.confirmation).toBeDefined();
    },
  );

  // Card TW8's review, finding 6: the Cedar export models no delegation, so
  // it refuses confirmation.delegated on and exports off or empty as absent.
  test("the Cedar export refuses confirmation.delegated named either way, and exports a policy naming none as before (card TW62)", () => {
    const medium = loadPreset("medium");
    for (const value of ["on", "off"] as const) {
      const named: Policy = { ...medium, confirmation: { delegated: value } };
      expect(() => exportCedar(named)).toThrow(CedarExportError);
      expect(() => exportCedar(named)).toThrow(`confirmation.delegated ${value}`);
    }
    expect(exportCedar({ ...medium, confirmation: {} })).toEqual(exportCedar(medium));
  });

  test("procedures without person_content loads as before", () => {
    const policy = parsePolicy(withBlocks("procedures:\n  safety_scan: report\n"), "policy");
    expect(policy.procedures).toEqual({ safety_scan: "report" });
  });

  test.each([
    ["confirmation.delegated", "confirmation:\n  delegated: always\n"],
    ["purposes.list", "purposes: {}\n"],
    ["purposes.list", "purposes:\n  list: []\n"],
    ["purposes.list.0", "purposes:\n  list: [Evaluation]\n"],
    ["purposes.list.0", "purposes:\n  list: ['']\n"],
    ["purposes.list.1", "purposes:\n  list: [support, two words]\n"],
    ["purposes.list.0", "purposes:\n  list: [9lives]\n"],
    [
      "purposes.forbid.0.levels.0",
      "purposes:\n  list: [evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [squad] }\n",
    ],
    [
      "purposes.forbid.0.levels",
      "purposes:\n  list: [evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [] }\n",
    ],
    [
      "purposes.reach.0.level",
      "purposes:\n  list: [support]\n  reach:\n    - { purpose: support, level: secret }\n",
    ],
    [
      "purposes.reach.0.level",
      "purposes:\n  list: [support]\n  reach:\n    - { purpose: support }\n",
    ],
    [
      "purposes.reach.0.purpose",
      "purposes:\n  list: [support]\n  reach:\n    - { purpose: Support, level: normal }\n",
    ],
    ["offboarding.redirect_days", "offboarding:\n  redirect_days: 0\n"],
    ["offboarding.redirect_days", "offboarding:\n  redirect_days: 91\n"],
    ["offboarding.redirect_days", "offboarding:\n  redirect_days: 1.5\n"],
    ["offboarding.redirect_days", "offboarding:\n  redirect_days: thirty\n"],
    ["offboarding.completers", "offboarding:\n  completers: []\n"],
    // A completer is a person (TW28: user-sourced and verified): no agent, role or team.
    ["offboarding.completers.0", "offboarding:\n  completers: [agent:pi]\n"],
    ["offboarding.completers.0", "offboarding:\n  completers: [role:hr]\n"],
    ["offboarding.completers.0", "offboarding:\n  completers: [hr-lead]\n"],
    ["procedures.person_content.threshold", "procedures:\n  person_content:\n    threshold: 0\n"],
    ["procedures.person_content.threshold", "procedures:\n  person_content:\n    threshold: 1.5\n"],
    ["procedures.person_content.threshold", "procedures:\n  person_content:\n    threshold: -1\n"],
    ["procedures.person_content.threshold", "procedures:\n  person_content: {}\n"],
  ])("%s out of its shape is refused by the schema, at its path: %j", (option, block) => {
    const text = withBlocks(block);
    expect(Policy.safeParse(parseYaml(text)).success).toBe(false);
    const [p, ...rest] = problemsOf(text);
    expect(rest).toEqual([]);
    expect(p?.path.join(".")).toBe(option);
    expect(p?.message).not.toContain("not built yet");
  });

  test.each([
    ["confirmation", 'confirmation:\n  delegated: "on"\n  agents: "on"\n'],
    ["purposes", "purposes:\n  list: [evaluation]\n  allow: []\n"],
    [
      "purposes.forbid.0",
      "purposes:\n  list: [evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [person], via_grant: false }\n",
    ],
    [
      "purposes.reach.0",
      "purposes:\n  list: [support]\n  reach:\n    - { purpose: support, level: normal, via_grant: true }\n",
    ],
    ["offboarding", "offboarding:\n  notice_days: 10\n"],
    [
      "procedures.person_content",
      "procedures:\n  person_content:\n    threshold: 0.5\n    mode: hold\n",
    ],
  ])("an unknown option inside %s is reported", (block, yaml) => {
    const problems = problemsOf(withBlocks(yaml));
    expect(
      problems.some((p) => p.path.join(".") === block && /unknown field/.test(p.message)),
    ).toBe(true);
  });

  test("delegated: on, which YAML 1.1 reads as a boolean, is reported with a hint to quote it", () => {
    const [p, ...rest] = problemsOf(
      `%YAML 1.1\n---\n${withBlocks("confirmation:\n  delegated: on\n")}`,
    );
    expect(rest).toEqual([]);
    expect(p?.path).toEqual(["confirmation", "delegated"]);
    expect(p?.message).toContain("quote the value");
  });

  test("the loader refuses a forbidden purpose outside the list, beside the not-built refusal", () => {
    const text = withBlocks(
      "purposes:\n  list: [support]\n  forbid:\n    - { purpose: evaluation, levels: [person] }\n",
    );
    expect(Policy.safeParse(parseYaml(text)).success).toBe(true);
    const problems = problemsOf(text);
    expect(problems.map((p) => p.path.join("."))).toEqual([
      "purposes.forbid",
      "purposes.forbid.0.purpose",
    ]);
    expect(problems[1]?.message).toBe(
      'purpose "evaluation" is forbidden but not in purposes.list; a read can declare only a listed purpose, so this rule would never apply',
    );
  });

  test("the loader refuses a purpose listed twice and a second forbid entry for one purpose", () => {
    const twice = problemsOf(withBlocks("purposes:\n  list: [evaluation, support, evaluation]\n"));
    expect(twice.map((p) => [p.path.join("."), p.message])).toContainEqual([
      "purposes.list.2",
      "a second entry for purpose evaluation",
    ]);
    const forbidTwice = problemsOf(
      withBlocks(
        "purposes:\n  list: [evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [person] }\n    - { purpose: evaluation, levels: [role] }\n",
      ),
    );
    expect(forbidTwice.map((p) => [p.path.join("."), p.message])).toContainEqual([
      "purposes.forbid.1.purpose",
      "a second forbid entry for purpose evaluation",
    ]);
  });

  // The review of 2026-12-05: a level listed twice in a forbid entry and a
  // completer listed twice are refused as a purpose listed twice is.
  test("the loader refuses a level listed twice in a forbid entry and a completer listed twice", () => {
    const levels = problemsOf(
      withBlocks(
        "purposes:\n  list: [evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [person, role, person] }\n",
      ),
    );
    expect(levels.map((p) => [p.path.join("."), p.message])).toContainEqual([
      "purposes.forbid.0.levels.2",
      "a second entry for level person",
    ]);
    const completers = problemsOf(
      withBlocks("offboarding:\n  completers: [person:hr, person:it, person:hr]\n"),
    );
    expect(completers.map((p) => [p.path.join("."), p.message])).toContainEqual([
      "offboarding.completers.2",
      "a second entry for completer person:hr",
    ]);
  });

  // The review of 2026-12-05: card TW20's step 5 (ADR 0065) names, per
  // purpose, the highest of WeClone's four sensitivity levels it reaches.
  test("reach names a listed purpose, once, at one of WeClone's four levels", () => {
    const outside = problemsOf(
      withBlocks(
        "purposes:\n  list: [support]\n  reach:\n    - { purpose: training, level: normal }\n",
      ),
    );
    // Card GV10 built the reach: no not-built refusal beside it.
    expect(outside.map((p) => [p.path.join("."), p.message])).toEqual([
      [
        "purposes.reach.0.purpose",
        'purpose "training" has a reach but is not in purposes.list; a read can declare only a listed purpose, so this entry would never apply',
      ],
    ]);
    const twice = problemsOf(
      withBlocks(
        "purposes:\n  list: [support]\n  reach:\n    - { purpose: support, level: normal }\n    - { purpose: support, level: private }\n",
      ),
    );
    expect(twice.map((p) => [p.path.join("."), p.message])).toContainEqual([
      "purposes.reach.1.purpose",
      "a second reach entry for purpose support",
    ]);
    for (const level of ["public", "normal", "private", "sensitive"]) {
      const text = withBlocks(
        `purposes:\n  list: [support]\n  reach:\n    - { purpose: support, level: ${level} }\n`,
      );
      expect(Policy.safeParse(parseYaml(text)).success, level).toBe(true);
    }
  });
});

describe("readers of an already-parsed policy refuse the Twin plan's options (card TW39)", () => {
  const medium = loadPreset("medium");
  // Card GV10 built purposes.list and purposes.reach; the forbid entries stay TW20's.
  const SET: [string, string, Policy][] = [
    [
      "purposes.forbid",
      "TW20",
      {
        ...medium,
        purposes: { list: ["evaluation"], forbid: [{ purpose: "evaluation", levels: ["person"] }] },
      },
    ],
    ["offboarding", "TW28", { ...medium, offboarding: {} }],
    [
      "offboarding",
      "TW28",
      { ...medium, offboarding: { redirect_days: 30, completers: ["person:hr-lead"] } },
    ],
  ];

  test.each(SET)("notBuiltOptions names %s, card %s", (option, card, policy) => {
    const [o, ...rest] = notBuiltOptions(policy);
    expect(rest).toEqual([]);
    expect(o?.path).toEqual(option.split("."));
    expect(o?.card).toBe(card);
  });

  test.each(SET)("exportCedar refuses %s, naming card %s", (option, card, policy) => {
    expect(() => exportCedar(policy)).toThrow(CedarExportError);
    expect(() => exportCedar(policy)).toThrow(`${option} is not built yet: card ${card}`);
  });

  test.each(SET)(
    "Plane.simulate refuses %s as a candidate, naming card %s, and logs nothing",
    async (option, card, policy) => {
      const { plane, db } = fresh(medium);
      const run = () => plane.simulate({ id: "w", actors: {}, steps: [] }, policy);
      await expect(run()).rejects.toThrow(InvalidCallError);
      await expect(run()).rejects.toThrow(`${option} is not built yet: card ${card}`);
      expect(allEvents(db)).toEqual([]);
    },
  );

  test("procedures without person_content is not refused", () => {
    expect(notBuiltOptions({ ...medium, procedures: { safety_scan: "report" } })).toEqual([]);
  });
});

describe("the diff lists the Twin plan's options (card TW39)", () => {
  const medium = loadPreset("medium");
  const set: Policy = {
    ...medium,
    confirmation: { delegated: "on" },
    purposes: {
      list: ["support", "evaluation"],
      forbid: [{ purpose: "evaluation", levels: ["team", "person"] }],
      reach: [{ purpose: "support", level: "private" }],
    },
    offboarding: { redirect_days: 30, completers: ["person:it", "person:hr"] },
    procedures: { person_content: { threshold: 0.5 } },
  };

  test("each block added is one change, its lists as sorted sets and forbid keyed by purpose", () => {
    expect(structuralChanges(medium, set)).toEqual([
      { path: "confirmation", change: "added", to: { delegated: "on" } },
      {
        path: "offboarding",
        change: "added",
        to: { redirect_days: 30, completers: ["person:hr", "person:it"] },
      },
      { path: "procedures", change: "added", to: { person_content: { threshold: 0.5 } } },
      {
        path: "purposes",
        change: "added",
        to: {
          list: ["evaluation", "support"],
          forbid: { evaluation: { levels: ["person", "team"] } },
          reach: { support: { level: "private" } },
        },
      },
    ]);
    expect(structuralChanges(set, medium).map((c) => [c.path, c.change])).toEqual([
      ["confirmation", "removed"],
      ["offboarding", "removed"],
      ["procedures", "removed"],
      ["purposes", "removed"],
    ]);
  });

  test("a reordered list is no change; a changed field is one change at its path", () => {
    const reordered: Policy = {
      ...set,
      purposes: {
        list: ["evaluation", "support"],
        forbid: [{ purpose: "evaluation", levels: ["person", "team"] }],
        reach: [{ purpose: "support", level: "private" }],
      },
      offboarding: { redirect_days: 30, completers: ["person:hr", "person:it"] },
    };
    expect(structuralChanges(set, reordered)).toEqual([]);
    const changed: Policy = {
      ...set,
      confirmation: { delegated: "off" },
      purposes: {
        list: ["support", "evaluation", "training"],
        forbid: [{ purpose: "evaluation", levels: ["person"] }],
        reach: [{ purpose: "support", level: "sensitive" }],
      },
      offboarding: { redirect_days: 60, completers: ["person:hr"] },
      procedures: { person_content: { threshold: 0.25 } },
    };
    expect(structuralChanges(set, changed).map((c) => [c.path, c.from, c.to])).toEqual([
      ["confirmation.delegated", "on", "off"],
      ["offboarding.completers", ["person:hr", "person:it"], ["person:hr"]],
      ["offboarding.redirect_days", 30, 60],
      ["procedures.person_content.threshold", 0.5, 0.25],
      ["purposes.forbid.evaluation.levels", ["person", "team"], ["person"]],
      ["purposes.list", ["evaluation", "support"], ["evaluation", "support", "training"]],
      ["purposes.reach.support.level", "private", "sensitive"],
    ]);
  });

  test("policyDiff refuses a candidate or ceiling that sets one, as the loader would, naming its card", () => {
    expect(() => policyDiff(medium, set)).toThrow(InvalidCallError);
    for (const card of ["TW20", "TW28"])
      expect(() => policyDiff(medium, set)).toThrow(`card ${card} builds it`);
    expect(() => policyDiff(medium, set)).not.toThrow("card TW42");
    // Card TW8 built confirmation: policyDiff takes it, and lists it.
    const only: Policy = { ...medium, confirmation: { delegated: "on" } };
    expect(() => policyDiff(medium, only)).not.toThrow();
    // Card TW42 built procedures.person_content: policyDiff takes it, and a
    // higher threshold than the ceiling's widens it.
    const held: Policy = { ...medium, procedures: { person_content: { threshold: 0.5 } } };
    const looser: Policy = { ...medium, procedures: { person_content: { threshold: 0.75 } } };
    expect(() => policyDiff(medium, held)).not.toThrow();
    expect(policyDiff(held, looser).widenings.map((w) => w.path)).toContain(
      "procedures.person_content.threshold",
    );
    expect(() => policyDiff(medium, medium, set)).toThrow("ceiling");
  });
});

// The review of 2026-12-05: ceilingWidenings must not fail open once a card
// lifts its option's refusal. Every key of the policy's shape and of the
// procedure options' shape is classified in diff.ts, as widening under a
// rule there or as never widening, so a key added to the schema without a
// classification fails here. The four Twin options are classified now, in
// the direction each building card (TW8, TW20, TW28, TW42) confirms in its
// ADR, and exercised below through ceilingWidenings directly, since
// policyDiff refuses them until then.
describe("every policy key is classified for the widening check (card TW39)", () => {
  test("the policy's keys and the procedure options' keys are each classified, and no other", () => {
    expect(Object.keys(POLICY_WIDENING).sort()).toEqual(Object.keys(Policy.shape).sort());
    expect(Object.keys(PROCEDURE_WIDENING).sort()).toEqual(
      Object.keys(ProcedureOptions.shape).sort(),
    );
    for (const c of [...Object.values(POLICY_WIDENING), ...Object.values(PROCEDURE_WIDENING)])
      expect(c.why.length).toBeGreaterThan(20);
  });

  test("the four Twin options and procedures are classified as widening", () => {
    for (const key of ["confirmation", "purposes", "offboarding", "procedures"] as const)
      expect(POLICY_WIDENING[key].widens, key).toBe(true);
    expect(PROCEDURE_WIDENING.person_content.widens).toBe(true);
    for (const key of ["id", "version", "schema_version", "erasure"] as const)
      expect(POLICY_WIDENING[key].widens, key).toBe(false);
  });
});

describe("the widening check over the Twin plan's options (card TW39)", () => {
  const medium = loadPreset("medium");
  const paths = (candidate: Policy, ceiling: Policy) =>
    ceilingWidenings(candidate, ceiling).map((w) => w.path);

  test("delegated confirmation open above a ceiling that closes it widens (card TW62: absent is open)", () => {
    const on: Policy = { ...medium, confirmation: { delegated: "on" } };
    const off: Policy = { ...medium, confirmation: { delegated: "off" } };
    expect(paths(on, off)).toEqual(["confirmation.delegated"]);
    expect(paths(medium, off)).toEqual(["confirmation.delegated"]);
    expect(paths(on, medium)).toEqual([]);
    expect(paths(on, on)).toEqual([]);
    expect(paths(off, medium)).toEqual([]);
    expect(paths(off, off)).toEqual([]);
    expect(paths(medium, on)).toEqual([]);
    expect(ceilingWidenings(on, off)[0]?.reason).toContain("delegated");
  });

  const ceiling: Policy = {
    ...medium,
    purposes: {
      list: ["support", "evaluation"],
      forbid: [{ purpose: "evaluation", levels: ["person", "role"] }],
      reach: [{ purpose: "support", level: "private" }],
    },
  };
  const purposes = (p: NonNullable<Policy["purposes"]>): Policy => ({ ...medium, purposes: p });

  test("purposes: the same block, a narrower one, or a reordered one widens nothing", () => {
    expect(paths(ceiling, ceiling)).toEqual([]);
    expect(
      paths(
        purposes({
          list: ["evaluation"],
          forbid: [{ purpose: "evaluation", levels: ["role", "person", "team"] }],
          reach: [{ purpose: "evaluation", level: "public" }],
        }),
        ceiling,
      ),
    ).toEqual([]);
    expect(
      paths(
        purposes({
          list: ["support", "evaluation"],
          forbid: [{ purpose: "evaluation", levels: ["person", "role"] }],
          reach: [{ purpose: "support", level: "normal" }],
        }),
        ceiling,
      ),
    ).toEqual([]);
  });

  test("purposes: adding a purpose, shrinking or dropping a forbid, or raising or dropping a reach widens", () => {
    const base = ceiling.purposes as NonNullable<Policy["purposes"]>;
    expect(paths(purposes({ ...base, list: [...base.list, "training"] }), ceiling)).toEqual([
      "purposes.list",
    ]);
    expect(
      paths(
        purposes({ ...base, forbid: [{ purpose: "evaluation", levels: ["person"] }] }),
        ceiling,
      ),
    ).toEqual(["purposes.forbid.evaluation"]);
    expect(paths(purposes({ ...base, forbid: [] }), ceiling)).toEqual([
      "purposes.forbid.evaluation",
    ]);
    expect(
      paths(purposes({ ...base, reach: [{ purpose: "support", level: "sensitive" }] }), ceiling),
    ).toEqual(["purposes.reach.support"]);
    expect(paths(purposes({ list: base.list, forbid: base.forbid }), ceiling)).toEqual([
      "purposes.reach.support",
    ]);
    // Dropping the block drops its forbid, which is flagged whether or not a
    // read can still declare the purpose (TW20 decides that); a reach caps
    // only a purpose a read can declare, and none can without the block.
    expect(paths(medium, ceiling)).toEqual(["purposes.forbid.evaluation"]);
    // Above a ceiling with no block, every listed purpose is one the ceiling never admits.
    expect(paths(ceiling, medium)).toEqual(["purposes.list"]);
  });

  test("offboarding: adding a completer or a longer redirect window widens", () => {
    const off = (o: NonNullable<Policy["offboarding"]>): Policy => ({ ...medium, offboarding: o });
    const ceil = off({ redirect_days: 30, completers: ["person:hr"] });
    expect(paths(ceil, ceil)).toEqual([]);
    expect(paths(off({ redirect_days: 10 }), ceil)).toEqual([]);
    expect(paths(off({ completers: ["person:hr"] }), ceil)).toEqual([]);
    expect(paths(off({ redirect_days: 30, completers: ["person:hr", "person:it"] }), ceil)).toEqual(
      ["offboarding.completers"],
    );
    expect(paths(off({ redirect_days: 31, completers: ["person:hr"] }), ceil)).toEqual([
      "offboarding.redirect_days",
    ]);
    // A present block without redirect_days is 30 days; an absent block is no redirect.
    expect(paths(off({}), medium)).toEqual(["offboarding.redirect_days"]);
    expect(paths(off({}), off({ redirect_days: 30 }))).toEqual([]);
    expect(paths(medium, ceil)).toEqual([]);
  });

  test("person content: removing the check or raising its threshold widens", () => {
    const pc = (threshold: number): Policy => ({
      ...medium,
      procedures: { person_content: { threshold } },
    });
    expect(paths(pc(0.5), pc(0.5))).toEqual([]);
    expect(paths(pc(0.3), pc(0.5))).toEqual([]);
    expect(paths(pc(0.5), medium)).toEqual([]);
    expect(paths(pc(0.7), pc(0.5))).toEqual(["procedures.person_content.threshold"]);
    expect(paths(medium, pc(0.5))).toEqual(["procedures.person_content"]);
  });
});

// Card GV9 (ADR 0072, decisions 10 and 12; ADR 0073, decision 30 of its
// amendment): the policy block the sensitivity cards read, added under ADR
// 0002's decision D2 (the policy document keeps its own version, held at 1,
// ADR 0002's amendment of card GV9). Absent by default and from every
// registered preset; every option refused by the loader, at its key, naming
// the card that builds it: GV10 the categories, the defaults and the
// clearances; GV11 the labellers. Each of those cards deletes its rows; card
// GV10 deleted its three (policy/clearance.ts).
const GV9_NOT_BUILT = [{ path: ["sensitivity", "labellers"], card: "GV11" }];

/** Values the schema admits for each option, as YAML blocks before schema_version. */
const GV9_VALUES: Record<string, string[]> = {
  "sensitivity.categories": [
    "sensitivity:\n  categories: [general]\n",
    "sensitivity:\n  categories: [general, pay, health, security, plans, legal, performance]\n",
  ],
  "sensitivity.defaults": [
    "sensitivity:\n  defaults:\n    - { scope: person, class: semantic, level: private, category: general }\n",
    "sensitivity:\n  defaults:\n    - { scope: team, class: episodic, level: normal }\n    - { scope: org, class: semantic, category: general }\n",
  ],
  "sensitivity.clearance": [
    "sensitivity:\n  clearance:\n    - { member: role:payroll, reach: { pay: sensitive } }\n",
    "sensitivity:\n  clearance:\n    - { reader: team, purpose: support, reach: { general: normal, health: public } }\n    - { member: team:legal, reach: {} }\n",
  ],
  "sensitivity.labellers": [
    "sensitivity:\n  labellers:\n    secrets: { level: sensitive, category: security }\n",
    "sensitivity:\n  labellers:\n    pii: { category: health }\n    identifiers: { level: sensitive }\n",
    "sensitivity:\n  labellers: {}\n",
  ],
};

describe("the sensitivity block (card GV9): absent by default, refused until cards GV10 and GV11", () => {
  test("no registered preset, bundled preset or profile sets it", () => {
    for (const name of [...PRESETS, ...EXTRA_PRESETS])
      expect(loadPreset(name as PresetName).sensitivity).toBeUndefined();
    for (const name of ["twin", "knowledge"]) {
      const url = new URL(`../../../../pi-package/profiles/${name}.yaml`, import.meta.url);
      expect(parsePolicy(readFileSync(url, "utf8"), `${name}.yaml`).sensitivity).toBeUndefined();
    }
  });

  const cases = GV9_NOT_BUILT.flatMap(({ path, card }) =>
    (GV9_VALUES[path.join(".")] ?? []).map((block) => [path.join("."), card, block] as const),
  );
  test.each(cases)("%s is refused naming card %s, at its key: %j", (option, card, block) => {
    const text = withBlocks(block);
    // The schema admits the value; the refusal is the loader's.
    expect(Policy.safeParse(parseYaml(text)).success).toBe(true);
    const [p, ...rest] = problemsOf(text);
    expect(rest).toEqual([]);
    expect(p?.path).toEqual(option.split("."));
    expect(p?.message).toContain(`${option} is not built yet: card ${card} builds it`);
    const key = option.split(".").at(-1) as string;
    const lines = text.split("\n");
    const line = lines.findIndex((l) => l.trimStart().startsWith(`${key}:`));
    expect([p?.line, p?.col]).toEqual([line + 1, (lines[line] ?? "").indexOf(key) + 1]);
  });

  test("a block setting every option is refused once, for the labellers alone (card GV10 built the rest)", () => {
    const text = withBlocks(
      [
        "sensitivity:\n",
        "  categories: [general, pay, security]\n",
        "  defaults:\n    - { scope: person, class: semantic, level: private, category: general }\n",
        "  clearance:\n    - { member: role:payroll, reach: { pay: sensitive } }\n",
        "  labellers:\n    secrets: { level: sensitive, category: security }\n",
      ].join(""),
    );
    expect(problemsOf(text).map((p) => [p.path.join("."), p.message.split(":")[0]])).toEqual([
      ["sensitivity.labellers", "sensitivity.labellers is not built yet"],
    ]);
  });

  // Card GV10: the categories, defaults and clearances load, each category a
  // declared one (the schema's values above, with their categories declared).
  test.each([
    ...(GV9_VALUES["sensitivity.categories"] ?? []),
    "sensitivity:\n  categories: [general]\n  defaults:\n    - { scope: person, class: semantic, level: private, category: general }\n",
    "sensitivity:\n  defaults:\n    - { scope: team, class: episodic, level: normal }\n    - { scope: org, class: semantic, category: general }\n",
    "sensitivity:\n  categories: [general, pay]\n  clearance:\n    - { member: role:payroll, reach: { pay: sensitive } }\n",
    "sensitivity:\n  categories: [general, health]\n  clearance:\n    - { reader: team, reach: { general: normal, health: public } }\n    - { member: team:legal, reach: {} }\n",
  ])("loads since card GV10 built it: %j", (block) => {
    const policy = parsePolicy(withBlocks(block), "policy");
    expect(notBuiltOptions(policy)).toEqual([]);
    expect(policy.sensitivity).toBeDefined();
  });

  test("an empty block holds every option absent and loads as written", () => {
    const policy = parsePolicy(withBlocks("sensitivity: {}\n"), "test.yaml");
    expect(policy.sensitivity).toEqual({});
    expect(notBuiltOptions(policy)).toEqual([]);
  });

  test.each([
    ["sensitivity.categories", "sensitivity:\n  categories: []\n"],
    ["sensitivity.categories.1", "sensitivity:\n  categories: [general, Pay]\n"],
    ["sensitivity.categories.0", "sensitivity:\n  categories: [two words]\n"],
    [
      "sensitivity.defaults.0.level",
      "sensitivity:\n  defaults:\n    - { scope: person, class: semantic, level: secret }\n",
    ],
    [
      "sensitivity.defaults.0.scope",
      "sensitivity:\n  defaults:\n    - { scope: squad, class: semantic, level: normal }\n",
    ],
    [
      "sensitivity.defaults.0",
      "sensitivity:\n  defaults:\n    - { scope: person, class: semantic }\n",
    ],
    [
      "sensitivity.clearance.0",
      "sensitivity:\n  clearance:\n    - { member: role:payroll, reach: { pay: top } }\n",
    ],
    [
      "sensitivity.clearance.0",
      "sensitivity:\n  clearance:\n    - { reader: team, purpose: Support, reach: { general: normal } }\n",
    ],
    [
      "sensitivity.labellers.secrets.level",
      "sensitivity:\n  labellers:\n    secrets: { level: secret }\n",
    ],
  ])("%s out of its shape is refused by the schema: %j", (option, block) => {
    const text = withBlocks(block);
    expect(Policy.safeParse(parseYaml(text)).success).toBe(false);
    const problems = problemsOf(text);
    expect(
      problems.some((p) => p.path.join(".").startsWith(option)),
      JSON.stringify(problems),
    ).toBe(true);
    expect(problems.every((p) => !p.message.includes("not built yet"))).toBe(true);
  });

  test("a clearance names a group or a reader level, not both and not neither", () => {
    for (const entry of [
      "{ member: team:legal, reader: team, reach: { legal: sensitive } }",
      "{ reach: { legal: sensitive } }",
      "{ member: team:legal }",
    ])
      expect(
        Policy.safeParse(parseYaml(withBlocks(`sensitivity:\n  clearance:\n    - ${entry}\n`)))
          .success,
        entry,
      ).toBe(false);
  });

  test.each([
    ["sensitivity", "sensitivity:\n  tiers: []\n"],
    ["sensitivity.labellers", "sensitivity:\n  labellers:\n    payroll: { level: private }\n"],
  ])("an unknown option inside %s is reported", (block, yaml) => {
    const problems = problemsOf(withBlocks(yaml));
    expect(
      problems.some((p) => p.path.join(".") === block && /unknown field/.test(p.message)),
    ).toBe(true);
  });

  const medium = loadPreset("medium");
  const set: Policy = {
    ...medium,
    sensitivity: {
      categories: ["general", "pay"],
      clearance: [{ member: "role:payroll", reach: { pay: "sensitive" } }],
    },
  };
  test("readers of an already-parsed policy take it since card GV10; the Cedar export refuses clearance", async () => {
    expect(notBuiltOptions(set)).toEqual([]);
    expect(() => exportCedar(set)).toThrow(CedarExportError);
    expect(() => exportCedar(set)).toThrow("does not translate clearance");
    const { plane, db } = fresh(medium);
    await expect(plane.simulate({ id: "w", actors: {}, steps: [] }, set)).resolves.toBeDefined();
    expect(allEvents(db)).toEqual([]);
    expect(policyDiff(medium, set).changes.map((c) => c.path)).toEqual(["sensitivity"]);
    // An empty block, and categories without clearance, decide nothing: exported as absent.
    expect(exportCedar({ ...medium, sensitivity: {} })).toEqual(exportCedar(medium));
    expect(exportCedar({ ...medium, sensitivity: { categories: ["general", "pay"] } })).toEqual(
      exportCedar(medium),
    );
  });

  test("the diff lists the block, and the widening check classifies it as widening", () => {
    expect(structuralChanges(medium, set).map((c) => [c.path, c.change])).toEqual([
      ["sensitivity", "added"],
    ]);
    expect(POLICY_WIDENING.sensitivity.widens).toBe(true);
  });
});
