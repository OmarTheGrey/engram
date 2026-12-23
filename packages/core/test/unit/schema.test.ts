// Acceptance for step-0 task S0.7: every fixture under fixtures/schema/ is
// accepted or rejected identically by the Zod schema and by the generated JSON
// Schema in sdk/schema/, and both agree with the fixture's folder (valid or
// invalid).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { describe, expect, test } from "vitest";
import {
  CATEGORY_MAX,
  Category,
  CONTRACTS,
  ContentGuards,
  GuardMode,
  IdentifierPack,
  InjectionScreen,
  itemVersion,
  MemoryEvent,
  MemoryItem,
  POLICY_SCHEMA_VERSION,
  Policy,
  SCHEMA_VERSION,
  SensitivityLevel,
  SHARED,
  Trust,
  TrustSwitch,
} from "../../src/schema.ts";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const SDK = join(ROOT, "sdk", "schema");
const FIXTURES = join(ROOT, "fixtures", "schema");

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats.default(ajv);
for (const file of readdirSync(SDK).filter((f) => f.endsWith(".json"))) {
  ajv.addSchema(JSON.parse(readFileSync(join(SDK, file), "utf8")));
}

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const list = (dir: string) => readdirSync(dir).filter((f) => f.endsWith(".json"));

test("sdk/schema holds exactly one generated file per contract and shared definition", () => {
  expect(list(SDK).sort()).toEqual(
    [...Object.keys(CONTRACTS), ...Object.keys(SHARED)].map((n) => `${n}.json`).sort(),
  );
});

// Card GV9, the version split (ADR 0002's amendment of card GV9): the
// persisted contracts are at version 2 and read version 1 too; the policy
// document keeps a version of its own, held at 1, since C3 and C4 hash it
// into their prompts.
describe("the version split (card GV9)", () => {
  const item = read(join(FIXTURES, "MemoryItem", "valid", "semantic-team.json"));
  const event = read(join(FIXTURES, "MemoryEvent", "valid", "write-allowed.json"));
  const policy = read(join(FIXTURES, "Policy", "valid", "knowledge.json"));

  test("the persisted contracts are at version 2, the policy document at 1", () => {
    expect(SCHEMA_VERSION).toBe(2);
    expect(POLICY_SCHEMA_VERSION).toBe(1);
    for (const v of [1, 2]) {
      expect(MemoryItem.safeParse({ ...item, schema_version: v }).success, `item ${v}`).toBe(true);
      expect(MemoryEvent.safeParse({ ...event, schema_version: v }).success, `event ${v}`).toBe(
        true,
      );
    }
    expect(Policy.safeParse(policy).success).toBe(true);
    expect(Policy.safeParse({ ...policy, schema_version: 2 }).success).toBe(false);
  });

  test("the label is an optional level and a category in a purpose's form", () => {
    expect(SensitivityLevel.options).toEqual(["public", "normal", "private", "sensitive"]);
    for (const c of ["pay", "health", "customer-support", "a1"])
      expect(Category.safeParse(c).success, c).toBe(true);
    for (const c of ["Pay", "pay roll", "-pay", "pay-", "", "1pay"])
      expect(Category.safeParse(c).success, c).toBe(false);
    // Bounded, since it is a key of the projection's label index (GV9 review).
    expect(Category.safeParse("a".repeat(CATEGORY_MAX)).success).toBe(true);
    expect(Category.safeParse("a".repeat(CATEGORY_MAX + 1)).success).toBe(false);
    expect(CATEGORY_MAX).toBe(64);
  });

  test("a record is at the lowest version that holds it: a label needs version 2", () => {
    const labelled = { ...item, sensitivity: "private", schema_version: 2 };
    expect(MemoryItem.safeParse(labelled).success).toBe(true);
    const old = MemoryItem.safeParse({ ...labelled, schema_version: 1 });
    expect(old.success).toBe(false);
    expect(old.error?.issues[0]?.message).toMatch(/version 1 .* holds no sensitivity or category/);
    expect(itemVersion(MemoryItem.parse(item))).toBe(1);
    expect(itemVersion(MemoryItem.parse(labelled))).toBe(2);
    expect(itemVersion(MemoryItem.parse({ ...item, category: "pay", schema_version: 2 }))).toBe(2);
    // An event at version 1 carries no version 2 item; at version 2, either.
    expect(MemoryEvent.safeParse({ ...event, item: labelled, schema_version: 1 }).success).toBe(
      false,
    );
    expect(MemoryEvent.safeParse({ ...event, item: labelled, schema_version: 2 }).success).toBe(
      true,
    );
    expect(MemoryEvent.safeParse({ ...event, schema_version: 2 }).success).toBe(true);
  });

  test("a version 1 record parses with no label key, and its stored form parses to itself", () => {
    for (const [schema, value] of [
      [MemoryItem, item],
      [MemoryEvent, event],
    ] as const) {
      const stored = JSON.stringify(schema.parse(value));
      expect(stored).not.toMatch(/"sensitivity"|"category"/);
      expect(JSON.stringify(schema.parse(JSON.parse(stored)))).toBe(stored);
    }
  });
});

// Card E2.8: the option names and values of ADRs 0039 and 0040 and card E2.8,
// pinned, so a renamed or added value is a deliberate schema change.
test("the content_guards and trust options and their values are exactly the registered ones", () => {
  expect(GuardMode.options).toEqual(["off", "review", "block"]);
  expect(InjectionScreen.options).toEqual(["off", "default", "hardened"]);
  expect(TrustSwitch.options).toEqual(["off", "on"]);
  const guards = ContentGuards.shape;
  expect(Object.keys(ContentGuards.shape)).toEqual([
    "secrets",
    "pii",
    "injection_screen",
    "max_content_bytes",
    "identifier_packs",
  ]);
  // Card TW47: the identifier packs, an optional list.
  expect(IdentifierPack.options).toEqual(["br", "ca", "cn", "in", "sg"]);
  expect(guards.identifier_packs.unwrap().element).toBe(IdentifierPack);
  expect(Object.keys(Trust.shape)).toEqual(["unattested_floor", "protect_trusted"]);
  expect(guards.secrets.unwrap()).toBe(GuardMode);
  expect(guards.pii.unwrap()).toBe(GuardMode);
  expect(guards.injection_screen.unwrap()).toBe(InjectionScreen);
  expect(Trust.shape.unattested_floor.unwrap()).toBe(TrustSwitch);
  expect(Trust.shape.protect_trusted.unwrap()).toBe(TrustSwitch);
});

describe.each(Object.keys(CONTRACTS))("%s", (name) => {
  const zod = CONTRACTS[name as keyof typeof CONTRACTS];
  const validate = ajv.getSchema(`${name}.json`);

  test.each(list(join(FIXTURES, name, "valid")))("accepts valid/%s in Zod and JSON Schema", (f) => {
    const value = read(join(FIXTURES, name, "valid", f));
    expect(zod.safeParse(value).error).toBeUndefined();
    expect(validate?.(value), JSON.stringify(validate?.errors)).toBe(true);
  });

  test.each(list(join(FIXTURES, name, "invalid")))(
    "rejects invalid/%s in Zod and JSON Schema",
    (f) => {
      const value = read(join(FIXTURES, name, "invalid", f));
      expect(zod.safeParse(value).success).toBe(false);
      expect(validate?.(value)).toBe(false);
    },
  );
});
