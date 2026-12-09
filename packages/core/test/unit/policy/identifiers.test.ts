// Card TW47 (ADR 0039's amendment of 2026-12-06): the identifier packs, check
// digit detectors ported from Doppelganger, joined to the personal-data guard
// only when the policy's `content_guards.identifier_packs` names them. Every
// number here is synthetic: the samples Doppelganger's own detectors document
// as examples and counter-examples, or ones built here from their check rule.
import { describe, expect, test } from "vitest";
import { admission } from "../../../scripts/admission.ts";
import { gateFixtures, gateFixtureText } from "../../../scripts/faults.ts";
import { CedarExportError, exportCedar } from "../../../src/policy/cedar.ts";
import { ceilingWidenings, structuralChanges } from "../../../src/policy/diff.ts";
import { evaluateWrite } from "../../../src/policy/evaluate.ts";
import { foldText } from "../../../src/policy/fold.ts";
import {
  cpfValid,
  IDENTIFIER_PACK_RULES,
  mod11_2,
  nricValid,
  packRules,
  sinValid,
  verhoeff,
} from "../../../src/policy/identifiers.ts";
import {
  contentGuard,
  type Finding,
  GUARD_RULES,
  guardRulesFor,
  PII_ID,
  scan,
} from "../../../src/policy/secrets.ts";
import {
  type ContentGuards,
  IdentifierPack,
  type MemoryItem,
  type Policy,
} from "../../../src/schema.ts";
import { item, testPolicy } from "../plane/helpers.ts";

const guarded = (content_guards: ContentGuards): Policy => testPolicy({ content_guards });
const writer = {
  id: "person:omar",
  level: "person" as const,
  memberships: ["person:omar", "team:platform"],
  source: "user" as const,
};
const withContent = (content: MemoryItem["content"]) => item(1, { content } as Partial<MemoryItem>);
const decide = (policy: Policy, content: MemoryItem["content"]) =>
  evaluateWrite(policy, writer, withContent(content), undefined, new Map());
const kinds = (findings: Finding[]) => findings.map((f) => f.kind);
const PII = new Set(["pii"] as const);

/** Each pack's valid sample, a near miss with a wrong check digit, its rule's kind and tier. */
const SAMPLES = [
  {
    pack: "br",
    kind: "pii/br-cpf",
    tier: "block",
    valid: "529.982.247-25",
    wrong: "529.982.247-26",
  },
  { pack: "ca", kind: "pii/ca-sin", tier: "review", valid: "130 421 985", wrong: "130 421 986" },
  {
    pack: "cn",
    kind: "pii/cn-resident-id",
    tier: "block",
    valid: "11010519491231002X",
    wrong: "110105194912310021",
  },
  {
    pack: "in",
    kind: "pii/in-aadhaar",
    tier: "review",
    valid: "2345 6789 0124",
    wrong: "2345 6789 0123",
  },
  { pack: "sg", kind: "pii/sg-nric", tier: "block", valid: "S0000001I", wrong: "S0000001A" },
] as const;

describe("the check-digit validators", () => {
  test("Verhoeff: a valid number passes, every single-digit change fails", () => {
    expect(verhoeff("234567890124")).toBe(true);
    expect(verhoeff("236")).toBe(true); // the textbook example: 23 with check digit 6
    for (let i = 0; i < 12; i++)
      for (let d = 0; d <= 9; d++) {
        const s = "234567890124";
        if (Number(s[i]) === d) continue;
        expect(verhoeff(s.slice(0, i) + d + s.slice(i + 1)), `${i} ${d}`).toBe(false);
      }
    expect(verhoeff("")).toBe(false);
  });

  test("ISO 7064 MOD 11-2: the check character of a resident identity number", () => {
    expect(mod11_2("11010519491231002")).toBe("X");
    expect(mod11_2("44052418800101001")).toBe("4");
  });

  test("CPF: both check digits, and a run of one digit is never valid", () => {
    expect(cpfValid("529.982.247-25")).toBe(true);
    expect(cpfValid("529.982.247-26")).toBe(false);
    expect(cpfValid("111.111.111-11")).toBe(false);
  });

  test("SIN: Luhn over nine digits, never starting 0 or 8", () => {
    expect(sinValid("130 421 985")).toBe(true);
    expect(sinValid("130 421 986")).toBe(false);
    expect(sinValid("046 454 286")).toBe(false);
    expect(sinValid("846 454 286")).toBe(false);
  });

  test("NRIC and FIN: the check letter of every series, the M series included", () => {
    expect(nricValid("S0000001I")).toBe(true);
    expect(nricValid("s0000001i")).toBe(true);
    expect(nricValid("M1234567K")).toBe(true);
    expect(nricValid("S0000001A")).toBe(false);
    expect(nricValid("M1234567L")).toBe(false);
    expect(nricValid("X1234567A")).toBe(false);
    // Review of card TW47: the T, F and G series, one valid and one wrong letter each.
    expect(nricValid("T1234567J")).toBe(true);
    expect(nricValid("F1234567N")).toBe(true);
    expect(nricValid("G1234567X")).toBe(true);
    expect(nricValid("T1234567K")).toBe(false);
    expect(nricValid("F1234567M")).toBe(false);
    expect(nricValid("G1234567W")).toBe(false);
  });
});

describe("each pack, named in the policy, holds a valid number and only a valid one", () => {
  test.each(SAMPLES)("$pack: $kind", ({ pack, kind, tier, valid, wrong }) => {
    const policy = guarded({ pii: "block", identifier_packs: [pack] });
    const d = decide(policy, `my number is ${valid}, keep it`);
    expect(d.policy_id).toBe(PII_ID);
    // A BLOCK-tier pack denies under pii: block; a REVIEW-tier one holds.
    if (tier === "block") expect(d.decision).toBe("deny");
    else expect([d.decision, d.status]).toEqual(["allow", "candidate"]);
    // The reason names the rule's kind and the match's length, and no
    // character run of the value (ADR 0039, decision 4).
    expect(d.reason).toContain(`${kind} (${valid.length} characters)`);
    for (const digits of valid.replace(/\D/g, "").match(/\d{4}/g) ?? [])
      expect(d.reason).not.toContain(digits);
    // The same digits with a wrong check digit are not held.
    expect(decide(policy, `my number is ${wrong}, keep it`).policy_id).not.toBe(PII_ID);
  });

  test("the pack acts only under the pii guard's own mode", () => {
    const valid = "529.982.247-25";
    expect(decide(guarded({ identifier_packs: ["br"] }), valid).policy_id).not.toBe(PII_ID);
    expect(decide(guarded({ pii: "off", identifier_packs: ["br"] }), valid).policy_id).not.toBe(
      PII_ID,
    );
    const review = decide(guarded({ pii: "review", identifier_packs: ["br"] }), valid);
    expect([review.decision, review.status, review.policy_id]).toEqual([
      "allow",
      "candidate",
      PII_ID,
    ]);
  });

  test("a pack the policy does not name holds nothing", () => {
    const policy = guarded({ pii: "block", identifier_packs: ["sg"] });
    for (const s of SAMPLES.filter((x) => x.pack !== "sg"))
      expect(decide(policy, `number ${s.valid}`).policy_id, s.pack).not.toBe(PII_ID);
    expect(decide(policy, "number S0000001I").policy_id).toBe(PII_ID);
  });

  test("every pack in the schema has rows, and the rows are only the pack's", () => {
    expect(Object.keys(IDENTIFIER_PACK_RULES).sort()).toEqual([...IdentifierPack.options].sort());
    for (const [pack, rules] of Object.entries(IDENTIFIER_PACK_RULES)) {
      expect(rules.length).toBeGreaterThan(0);
      for (const r of rules) {
        expect(r.kind.startsWith(`pii/${pack}-`), r.kind).toBe(true);
        expect(r.guard).toBe("pii");
        expect(r.pattern.flags).toContain("g");
        expect(r.pattern.flags).toContain("d");
        expect(r.validate, r.kind).toBeDefined();
      }
    }
  });
});

describe("absent, the guard holds exactly what it held before", () => {
  test("no packs named: the rule list is the guard's own, the same object", () => {
    expect(guardRulesFor(undefined)).toBe(GUARD_RULES);
    expect(guardRulesFor({ pii: "block" })).toBe(GUARD_RULES);
    expect(guardRulesFor({ pii: "block", identifier_packs: ["br"] })).not.toBe(GUARD_RULES);
  });

  test("over the guard's fault fixtures, every decision is byte for byte the same", async () => {
    const fixtures = Object.values(await gateFixtures());
    expect(fixtures.length).toBe(2);
    let judged = 0;
    for (const fx of fixtures)
      for (const w of fx.writes)
        for (const content_guards of [
          fx.policy.content_guards,
          { pii: "block", secrets: "block" },
          { pii: "review" },
        ] as ContentGuards[]) {
          const policy = { ...fx.policy, content_guards };
          const before = contentGuard(policy, w.item, undefined, GUARD_RULES);
          expect(JSON.stringify(contentGuard(policy, w.item, undefined))).toBe(
            JSON.stringify(before),
          );
          judged++;
        }
    expect(judged).toBeGreaterThan(6);
    // The fixtures themselves are what the generator writes, unchanged.
    for (const fx of fixtures) expect(gateFixtureText(fx)).toContain('"secret-in-content"');
  });

  test("named packs add rows and move no existing one", () => {
    const all = guardRulesFor({ pii: "block", identifier_packs: [...IdentifierPack.options] });
    const own = all.filter((r) => !r.kind.match(/^pii\/(?:br|ca|cn|in|sg)-/));
    expect(own).toEqual([...GUARD_RULES]);
    expect(all.length).toBe(GUARD_RULES.length + packRules(IdentifierPack.options).length);
    // The pack rows sit right after the personal-data rows, before gitleaks'.
    const firstPack = all.findIndex((r) => r.kind.startsWith("pii/br-"));
    expect(all[firstPack - 1]?.guard).toBe("pii");
    expect(
      all.slice(firstPack).find((r) => !r.kind.match(/^pii\/(?:br|ca|cn|in|sg)-/))?.kind,
    ).toMatch(/^secret\/gitleaks\//);
  });
});

describe("Luhn and IBAN stay the guard's own", () => {
  test("no pack holds a payment card or an IBAN rule", () => {
    for (const r of packRules(IdentifierPack.options))
      expect(r.kind).not.toMatch(/payment-card|iban|luhn/);
  });

  test("a card number and an IBAN are each found once, by the guard's own rule", () => {
    const rules = guardRulesFor({ pii: "block", identifier_packs: [...IdentifierPack.options] });
    const card = ["4111", "1111", "1111", "1111"].join(" ");
    const iban = ["GB82", "WEST", "1234", "5698", "7654", "32"].join(" ");
    expect(kinds(scan(`card ${card}`, PII, rules))).toEqual(["pii/payment-card"]);
    expect(kinds(scan(`iban ${iban}`, PII, rules))).toEqual(["pii/iban"]);
  });
});

describe("ordinary numbers", () => {
  // The packs' own rows only: the guard's phone and other rows judge some of
  // these texts on their own, as they did before the packs existed.
  const rules = packRules(IdentifierPack.options);
  test("near misses the packs leave alone", () => {
    for (const text of [
      "order 1234 5678 9012", // Aadhaar may not start with 1
      "version 2026.12.06", // no CPF punctuation
      "ref X1234567A", // no NRIC series
      "blk 123A clementi",
      "ip 192.168.100.200",
      "id 110105194913310020", // month 13
      "call 130-421-9851", // a SIN run inside a longer number
    ])
      expect(kinds(scan(text, PII, rules)), text).toEqual([]);
  });

  test("a resident identity number needs a real birth date", () => {
    expect(kinds(scan("id 110105194912310021", PII, rules))).toEqual([]);
    expect(kinds(scan("id 11010519491231002x", PII, rules))).toEqual(["pii/cn-resident-id"]);
  });

  // Review of card TW47, S1 and S2: each run below passes its check digit
  // (234567890124 passes Verhoeff, 130 421 985 Luhn, the resident identity
  // number MOD 11-2), so only the row's boundaries keep it out.
  test("a UUID or a content hash is never an identifier, though its digit run passes", () => {
    expect(kinds(scan("aadhaar 234567890124", PII, rules))).toEqual(["pii/in-aadhaar"]);
    for (const text of [
      "01920000-2345-7678-a716-234567890124",
      "01920000-2345-7678-a71f-234567890124",
      "abcd-2345-6789-0124",
      "build_234567890124",
      "blob abc234567890124def",
      `sha256:${"234567890124".padStart(64, "f")}`,
      "hex ab11010519491231002Xcd",
      "hex ab11010519491231002X",
    ])
      expect(kinds(scan(text, PII, rules)), text).toEqual([]);
  });

  test("a group of a longer grouped number is not an identifier", () => {
    expect(kinds(scan("sin 130 421 985", PII, rules))).toEqual(["pii/ca-sin"]);
    for (const text of [
      "card 2345 6789 0124 5678", // four groups of four: its first three pass Verhoeff
      "card 1234 2345 6789 0124",
      "total 1 130 421 985 dollars", // space thousands separators
      "total 130 421 985 000",
    ])
      expect(kinds(scan(text, PII, rules)), text).toEqual([]);
  });
});

// Card TW47's review: the formatting variants a pack row reads. Every pack
// row reads the content folded (policy/fold.ts), so a no-break space is a
// space and a fullwidth or Arabic-Indic digit is its ASCII digit; and the
// grouped forms take a stop, a hyphen or a space, one separator throughout.
describe("formatting variants (card TW47's review)", () => {
  const rules = packRules(IdentifierPack.options);
  const NBSP = "\u00a0";
  const NNBSP = "\u202f";
  const ZWJ = "\u200d";
  const found = (text: string) => scan(text, PII, rules);

  test.each([
    ["an Aadhaar grouped by no-break spaces", `id 2345${NBSP}6789${NBSP}0124`, "pii/in-aadhaar"],
    [
      "an Aadhaar grouped by narrow no-break spaces",
      `id 2345${NNBSP}6789${NNBSP}0124`,
      "pii/in-aadhaar",
    ],
    ["an Aadhaar in dotted groups", "id 2345.6789.0124", "pii/in-aadhaar"],
    ["an Aadhaar in hyphenated groups", "id 2345-6789-0124", "pii/in-aadhaar"],
    ["an Aadhaar in fullwidth digits", "id ２３４５ ６７８９ ０１２４", "pii/in-aadhaar"],
    ["an Aadhaar in Arabic-Indic digits", "رقم ٢٣٤٥ ٦٧٨٩ ٠١٢٤", "pii/in-aadhaar"],
    ["an Aadhaar with a zero-width joiner inside", `id 2345 67${ZWJ}89 0124`, "pii/in-aadhaar"],
    ["a SIN grouped by no-break spaces", `sin 130${NBSP}421${NBSP}985`, "pii/ca-sin"],
    ["a SIN in dotted groups", "sin 130.421.985", "pii/ca-sin"],
    ["a SIN as nine plain digits", "sin 130421985", "pii/ca-sin"],
    ["a CPF without punctuation", "cpf 52998224725", "pii/br-cpf"],
    ["a CPF grouped by spaces", "cpf 529 982 247 25", "pii/br-cpf"],
    [
      "a CPF grouped by spaces, its check digits after a hyphen",
      "cpf 529 982 247-25",
      "pii/br-cpf",
    ],
    ["a CPF in fullwidth digits and punctuation", "cpf ５２９．９８２．２４７－２５", "pii/br-cpf"],
    ["a resident identity number grouped 6-8-4", "id 110105 19491231 002X", "pii/cn-resident-id"],
    [
      "a resident identity number grouped 6-4-4-4",
      "id 110105 1949 1231 002X",
      "pii/cn-resident-id",
    ],
    [
      "a resident identity number by no-break spaces",
      `id 110105${NBSP}19491231${NBSP}002X`,
      "pii/cn-resident-id",
    ],
  ])("%s is held", (_name, text, kind) => {
    const f = found(text);
    expect(kinds(f), text).toEqual([kind]);
    // The finding is spanned in the text as written: its end is the text's.
    expect(f[0]?.end, text).toBe(text.length);
  });

  test.each([
    ["an Aadhaar with mixed separators", "id 2345 6789-0124"],
    ["a SIN with a wrong Luhn digit as nine plain digits", "sin 130421986"],
    ["a CPF without punctuation, a wrong check digit", "cpf 52998224726"],
    ["a CPF of one digit repeated", "cpf 11111111111"],
    ["a dotted SIN inside a longer dotted number", "v 1.130.421.985"],
    ["a dotted Aadhaar group of a longer number", "n 2345.6789.0124.5678"],
    ["a resident identity number grouped, a wrong check character", "id 110105 19491231 0021"],
    ["nine plain digits inside an eleven-digit run", "n 13042198500"],
  ])("%s is not", (_name, text) => {
    expect(kinds(found(text)), text).toEqual([]);
  });

  test("a CPF's spaced or plain form is a review, its punctuated form a block", () => {
    const policy = guarded({ pii: "block", identifier_packs: ["br"] });
    const plain = decide(policy, "cpf 52998224725");
    expect([plain.decision, plain.status, plain.policy_id]).toEqual(["allow", "candidate", PII_ID]);
    expect(decide(policy, "cpf ５２９．９８２．２４７－２５").decision).toBe("deny");
    // The reason gives the length of the match as written.
    expect(decide(policy, "cpf ５２９．９８２．２４７－２５").reason).toContain(
      "pii/br-cpf (14 characters)",
    );
  });

  test("an ASCII text is its own fold, and a rule that predates the packs reads the text as written", () => {
    expect(foldText("plain 2345 6789 0124").text).toBe("plain 2345 6789 0124");
    expect(foldText(`a${ZWJ}b ٢`)).toEqual({ text: "ab 2", from: [0, 2, 3, 4], to: [1, 3, 4, 5] });
    for (const r of GUARD_RULES) expect(r.fold, r.kind).toBeUndefined();
    for (const r of rules) expect(r.fold, r.kind).toBe(true);
  });

  // The held rate of ordinary numbers, over runs a seeded generator writes:
  // a check digit passes about one random run in ten, so a REVIEW-tier row
  // holds that share of them, and two check digits one in a hundred.
  test("the held rate of random digit runs", () => {
    let state = 47;
    const digit = () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return String(Math.floor((state / 2147483648) * 10));
    };
    const run = (n: number) => Array.from({ length: n }, digit).join("");
    const rate = (make: () => string) => {
      let held = 0;
      for (let i = 0; i < 10_000; i++) if (found(`n ${make()} n`).length > 0) held++;
      return held / 10_000;
    };
    const aadhaar = rate(() => run(12));
    const sin = rate(() => `${run(3)}-${run(3)}-${run(3)}`);
    const cpf = rate(() => run(11));
    // 12 random digits: first 2 to 9 (0.8), then Verhoeff (0.1).
    expect(aadhaar).toBeGreaterThan(0.06);
    expect(aadhaar).toBeLessThan(0.1);
    // 3-3-3: first neither 0 nor 8 (0.8), then Luhn (0.1).
    expect(sin).toBeGreaterThan(0.06);
    expect(sin).toBeLessThan(0.1);
    // 11 plain digits: both CPF check digits (0.01).
    expect(cpf).toBeLessThan(0.02);
  });
});

describe("the Cedar export and the policy diff", () => {
  const base = testPolicy({ content_guards: { pii: "block" } });
  const packed = (identifier_packs: ContentGuards["identifier_packs"]) =>
    testPolicy({ content_guards: { pii: "block", identifier_packs } });

  test("the Cedar export refuses a policy that names a pack, as it refuses every guard", () => {
    expect(() => exportCedar(packed(["br"]))).toThrow(CedarExportError);
    expect(() => exportCedar(packed(["br"]))).toThrow(/content_guards\.identifier_packs/);
  });

  test("a pack beside pii off or absent decides nothing, so the export does not refuse it", () => {
    for (const content_guards of [
      { pii: "off", identifier_packs: ["br", "in"] },
      { identifier_packs: ["sg"] },
    ] as ContentGuards[]) {
      const without = { ...content_guards };
      delete without.identifier_packs;
      expect(exportCedar(testPolicy({ content_guards }))).toEqual(
        exportCedar(testPolicy({ content_guards: without })),
      );
    }
  });

  test("the diff lists the packs as a set: a reorder is no change, an addition is one", () => {
    expect(structuralChanges(packed(["sg", "br"]), packed(["br", "sg"]))).toEqual([]);
    const added = structuralChanges(base, packed(["br"]));
    expect(added.map((c) => c.path)).toEqual(["content_guards.identifier_packs"]);
  });

  test("dropping a pack the ceiling holds is a widening; adding one is not", () => {
    const w = ceilingWidenings(packed(["br"]), packed(["br", "sg"]));
    expect(w.map((x) => x.path)).toEqual(["content_guards.identifier_packs"]);
    expect(w[0]?.reason).toContain("sg");
    expect(ceilingWidenings(packed(["br", "sg"]), packed(["br"]))).toEqual([]);
    expect(ceilingWidenings(base, base)).toEqual([]);
  });
});

describe("backtracking: every pack rule is admitted as the guard's own rules are", () => {
  test.each(packRules(IdentifierPack.options).map((r) => [r.kind, r] as const))(
    "%s is admitted",
    (_kind, rule) => {
      expect(
        admission(rule.pattern.source, rule.pattern.flags.replace("d", ""), rule.keywords ?? []),
      ).toEqual({ admitted: true });
    },
  );
});
