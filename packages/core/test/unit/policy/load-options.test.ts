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
import { policyDiff, structuralChanges } from "../../../src/policy/diff.ts";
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
import { Policy } from "../../../src/schema.ts";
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
  // at bda5d83e before that card's change, as card E2.8 took the presets'.
  // The members' dogfood runs on twin.yaml (the Twin plan, section 4, rule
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
// holds options already built (D4, D5).
const TW39_NOT_BUILT = [
  { path: ["confirmation"], card: "TW8" },
  { path: ["purposes"], card: "TW20" },
  { path: ["offboarding"], card: "TW28" },
  { path: ["procedures", "person_content"], card: "TW42" },
];

/** Values the schema admits for each option, as YAML blocks before schema_version. */
const TW39_VALUES: Record<string, string[]> = {
  confirmation: [
    "confirmation: {}\n",
    'confirmation:\n  delegated: "off"\n',
    'confirmation:\n  delegated: "on"\n',
  ],
  purposes: [
    "purposes:\n  list: [evaluation]\n",
    "purposes:\n  list: [support, evaluation]\n  forbid: []\n",
    "purposes:\n  list: [support, evaluation]\n  forbid:\n    - { purpose: evaluation, levels: [person] }\n",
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
  test("the shared table holds one row per option, naming TW8, TW20, TW28 and TW42", () => {
    expect(NOT_BUILT_YET).toEqual(TW39_NOT_BUILT);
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

  test("a policy setting all four is refused four times, in the table's order", () => {
    const text = withBlocks(
      [
        TW39_VALUES.confirmation?.[2],
        TW39_VALUES.purposes?.[2],
        TW39_VALUES.offboarding?.[3],
        TW39_VALUES["procedures.person_content"]?.[0],
      ].join(""),
    );
    expect(problemsOf(text).map((p) => p.path.join("."))).toEqual([
      "confirmation",
      "purposes",
      "offboarding",
      "procedures.person_content",
    ]);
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
      "purposes",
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
});

describe("readers of an already-parsed policy refuse the Twin plan's options (card TW39)", () => {
  const medium = loadPreset("medium");
  const SET: [string, string, Policy][] = [
    ["confirmation", "TW8", { ...medium, confirmation: {} }],
    ["confirmation", "TW8", { ...medium, confirmation: { delegated: "off" } }],
    ["confirmation", "TW8", { ...medium, confirmation: { delegated: "on" } }],
    ["purposes", "TW20", { ...medium, purposes: { list: ["evaluation"] } }],
    [
      "purposes",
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
    [
      "procedures.person_content",
      "TW42",
      { ...medium, procedures: { person_content: { threshold: 0.5 } } },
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
    ]);
  });

  test("policyDiff refuses a candidate or ceiling that sets one, as the loader would, naming its card", () => {
    expect(() => policyDiff(medium, set)).toThrow(InvalidCallError);
    for (const card of ["TW8", "TW20", "TW28", "TW42"])
      expect(() => policyDiff(medium, set)).toThrow(`card ${card} builds it`);
    expect(() => policyDiff(medium, medium, set)).toThrow("ceiling");
  });
});
