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
  eventVersion,
  GuardMode,
  IdentifierPack,
  InjectionScreen,
  itemVersion,
  LABELLED_VERSION,
  MemoryEvent,
  MemoryItem,
  POLICY_HASH_VERSION,
  POLICY_SCHEMA_VERSION,
  Policy,
  PolicySha256,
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

  // Card GV32 raised the persisted contracts to 3; they still read 1 and 2.
  test("the persisted contracts are at version 3 and read 1 and 2, the policy document at 1", () => {
    expect(SCHEMA_VERSION).toBe(3);
    expect(LABELLED_VERSION).toBe(2);
    expect(POLICY_HASH_VERSION).toBe(3);
    expect(POLICY_SCHEMA_VERSION).toBe(1);
    for (const v of [1, 2, 3]) {
      expect(MemoryItem.safeParse({ ...item, schema_version: v }).success, `item ${v}`).toBe(true);
      expect(MemoryEvent.safeParse({ ...event, schema_version: v }).success, `event ${v}`).toBe(
        true,
      );
    }
    for (const v of [0, 4])
      expect(MemoryEvent.safeParse({ ...event, schema_version: v }).success, `event ${v}`).toBe(
        false,
      );
    expect(Policy.safeParse(policy).success).toBe(true);
    expect(Policy.safeParse({ ...policy, schema_version: 2 }).success).toBe(false);
    expect(Policy.safeParse({ ...policy, schema_version: 3 }).success).toBe(false);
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

// Card GV32, the schema change (ADR 0073 decision 17): an event may name the
// sha256 of the policy that decided it (`policy_sha256`, the policy's
// canonical JSON hashed as receipts and audit reports hash it, in bare hex).
// A record is still written at the lowest version that holds it: an event
// naming a policy's sha256 is version 3, every other event 1 or 2 as before.
describe("the policy's sha256 on an event (card GV32)", () => {
  const event = read(join(FIXTURES, "MemoryEvent", "valid", "write-allowed.json"));
  const labelled = read(join(FIXTURES, "MemoryEvent", "valid", "labelled-write.json"));
  const sha = "a".repeat(64);

  test("the field is an optional sha256 in bare lowercase hex", () => {
    for (const ok of [sha, "0123456789abcdef".repeat(4)])
      expect(PolicySha256.safeParse(ok).success, ok).toBe(true);
    for (const bad of [
      `sha256:${sha}`,
      "A".repeat(64),
      "a".repeat(63),
      "a".repeat(65),
      "g".repeat(64),
      "",
    ])
      expect(PolicySha256.safeParse(bad).success, bad).toBe(false);
    const at3 = { ...event, schema_version: 3 };
    expect(MemoryEvent.safeParse({ ...at3, policy_sha256: sha }).success).toBe(true);
    expect(MemoryEvent.safeParse({ ...at3, policy_sha256: `sha256:${sha}` }).success).toBe(false);
    expect(MemoryEvent.safeParse({ ...at3, policy_sha256: null }).success).toBe(false);
  });

  test("an event naming its policy's sha256 is version 3; at 1 or 2 it is refused", () => {
    for (const v of [1, 2]) {
      const old = MemoryEvent.safeParse({ ...event, policy_sha256: sha, schema_version: v });
      expect(old.success, `event ${v}`).toBe(false);
      expect(old.error?.issues[0]?.message).toMatch(/names its policy's sha256 .* version 3/);
    }
    // With a labelled item too: the event at 3, its item at 2.
    const both = { ...labelled, policy_sha256: sha, schema_version: 3 };
    expect(MemoryEvent.safeParse(both).success).toBe(true);
    expect(MemoryEvent.safeParse({ ...both, schema_version: 2 }).success).toBe(false);
    expect(eventVersion(MemoryEvent.parse(event))).toBe(1);
    expect(eventVersion(MemoryEvent.parse(labelled))).toBe(2);
    expect(eventVersion(MemoryEvent.parse(both))).toBe(3);
    // An event at 3 needs no sha256: a reader of version 3 reads it.
    expect(MemoryEvent.safeParse({ ...event, schema_version: 3 }).success).toBe(true);
  });

  test("an event without the field is stored as before: no key, and its stored form parses to itself", () => {
    for (const value of [event, labelled]) {
      const stored = JSON.stringify(MemoryEvent.parse(value));
      expect(stored).not.toMatch(/policy_sha256/);
      expect(JSON.stringify(MemoryEvent.parse(JSON.parse(stored)))).toBe(stored);
    }
    const named = JSON.stringify(
      MemoryEvent.parse({ ...event, policy_sha256: sha, schema_version: 3 }),
    );
    expect(JSON.stringify(MemoryEvent.parse(JSON.parse(named)))).toBe(named);
  });

  // Card GV32b (card GV32's final review): zod and the generated JSON Schema
  // agree over the whole version matrix: event versions 0 to 4, an item at
  // versions 1 to 3 or none, with and without the policy's sha256, and the
  // item labelled by neither, a level, a category or both (160 cases).
  const validate = ajv.getSchema("MemoryEvent.json");
  const labels: Record<string, Record<string, string>> = {
    unlabelled: {},
    level: { sensitivity: "private" },
    category: { category: "pay" },
    both: { sensitivity: "normal", category: "pay" },
  };
  const cases = [0, 1, 2, 3, 4].flatMap((ev) =>
    ([null, 1, 2, 3] as const).flatMap((iv) =>
      [false, true].flatMap((named) =>
        Object.keys(labels).map((label) => ({ ev, iv, named, label })),
      ),
    ),
  );
  test("the matrix holds 160 cases", () => expect(cases).toHaveLength(160));
  test.each(cases)(
    "zod and JSON Schema agree: event $ev, item $iv, sha256 $named, $label",
    ({ ev, iv, named, label }) => {
      const value = {
        ...labelled,
        item:
          iv === null
            ? null
            : {
                ...labelled.item,
                sensitivity: undefined,
                category: undefined,
                ...labels[label],
                schema_version: iv,
              },
        ...(named ? { policy_sha256: sha } : {}),
        schema_version: ev,
      };
      const json = JSON.parse(JSON.stringify(value));
      const z = MemoryEvent.safeParse(json).success;
      expect(validate?.(json), JSON.stringify(validate?.errors)).toBe(z);
      // What the rule says, so the agreement is not two wrong answers.
      const itemOk = iv === null || iv >= (label === "unlabelled" ? 1 : 2);
      const expected =
        ev >= 1 && ev <= 3 && itemOk && (iv === null || ev >= iv) && (!named || ev === 3);
      expect(z).toBe(expected);
    },
  );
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
