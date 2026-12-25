// Acceptance for card GV10 (ADR 0072 decisions 4, 8 and 12; ADR 0073
// decisions 1, 2 and 30): clearance in policy. An item carries a level and a
// category; a policy declares its categories, a default per scope level and
// class, and a clearance per group, purpose and category; the read filter
// keeps an item above the reader's clearance out of its reach, as a withheld
// item is (ADR 0069, decision 4). The pure rule first, then the loader, then
// the rule through the real Plane: a read, a read by id, a narrowed read, a
// guard (and its text index), who-can-read and explain-absent.
import { describe, expect, test } from "vitest";
import { countingDb } from "../../../bench/count.ts";
import type { Actor } from "../../../src/actor.ts";
import { InvalidCallError } from "../../../src/actor.ts";
import type { Db, Param } from "../../../src/db/db.ts";
import { readPurpose } from "../../../src/plane/read-reason.ts";
import { createPlane } from "../../../src/plane.ts";
import { parseCaseSuite, runCaseSuite } from "../../../src/policy/cases.ts";
import { CedarExportError, exportCedar } from "../../../src/policy/cedar.ts";
import {
  CLEARANCE_ID,
  clearanceOf,
  clearanceOn,
  clearanceReaders,
  cleared,
  effectiveCategory,
  effectiveLevel,
  purposeProblem,
} from "../../../src/policy/clearance.ts";
import { ceilingWidenings, structuralChanges } from "../../../src/policy/diff.ts";
import { PolicyError, parsePolicy } from "../../../src/policy/load.ts";
import { importedWrite } from "../../../src/portable.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { UNINDEXED, useProjectionReads } from "../../helpers/projection.ts";
import { clearedFor } from "../../property/oracle.ts";
import { AT, fresh, id, item, testPolicy } from "../plane/helpers.ts";

/** A policy that sets clearance by category, membership, level and purpose. */
function clearancePolicy(over: Partial<Policy> = {}): Policy {
  return testPolicy({
    purposes: {
      list: ["payroll", "support", "planning"],
      reach: [
        { purpose: "support", level: "normal" },
        { purpose: "planning", level: "private", category: "pay" },
      ],
    },
    sensitivity: {
      categories: ["general", "pay", "health"],
      defaults: [
        { scope: "team", class: "semantic", level: "normal" },
        { scope: "team", class: "procedural", level: "private", category: "pay" },
      ],
      clearance: [
        {
          member: "team:legal",
          reach: { general: "sensitive", pay: "sensitive", health: "sensitive" },
        },
        { member: "team:hr", reach: { general: "private", health: "private" } },
        { reader: "person", reach: { general: "private", pay: "private" } },
        { member: "team:payroll", purpose: "payroll", reach: { pay: "sensitive" } },
        { reader: "person", purpose: "payroll", reach: { general: "normal" } },
        { reader: "person", purpose: "support", reach: { general: "sensitive", pay: "sensitive" } },
        {
          reader: "person",
          purpose: "planning",
          reach: { general: "sensitive", pay: "sensitive" },
        },
      ],
    },
    ...over,
  });
}

const person = (name: string, ...memberships: string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...memberships],
  source: "user",
});

const owner = person("omar", "team:platform", "team:legal", "team:payroll", "team:eng", "team:hr");
const legal = person("lena", "team:platform", "team:legal");
const eng = person("eve", "team:platform", "team:eng");
const payroll = person("pat", "team:platform", "team:payroll");

const labelled = (
  n: number,
  sensitivity: MemoryItem["sensitivity"] | undefined,
  category: string | undefined,
  over: Partial<MemoryItem> = {},
): MemoryItem =>
  item(n, {
    ...(sensitivity === undefined ? {} : { sensitivity }),
    ...(category === undefined ? {} : { category }),
    schema_version: sensitivity === undefined && category === undefined ? 1 : 2,
    content: `payroll note number ${n}`,
    ...over,
  } as Partial<MemoryItem>);

describe("the rule, pure", () => {
  const p = clearancePolicy();

  test("a policy without sensitivity and purposes turns nothing on, and every reader is cleared", () => {
    const plain = testPolicy();
    expect(clearanceOn(plain)).toBe(false);
    expect(cleared(plain, eng, labelled(1, "sensitive", "health"))).toBe(true);
    expect(clearedFor(plain, eng, labelled(1, "sensitive", "health"))).toBe(true);
    expect(clearanceReaders(plain, labelled(1, "sensitive", "health"))).toBeUndefined();
  });

  test("the effective level is the highest of the label and the default; normal without one", () => {
    expect(effectiveLevel(p, labelled(1, undefined, undefined))).toBe("normal");
    expect(effectiveLevel(p, labelled(1, "public", undefined))).toBe("normal");
    expect(effectiveLevel(p, labelled(1, "sensitive", undefined))).toBe("sensitive");
    // A default of private for team procedural items: a label below it changes nothing.
    expect(effectiveLevel(p, labelled(1, "normal", undefined, { class: "procedural" }))).toBe(
      "private",
    );
    expect(effectiveLevel(p, labelled(1, undefined, undefined, { scope: "person:omar" }))).toBe(
      "normal",
    );
  });

  test("the effective category is the stated one, else the default's, else general", () => {
    expect(effectiveCategory(p, labelled(1, undefined, "health"))).toBe("health");
    expect(effectiveCategory(p, labelled(1, undefined, undefined, { class: "procedural" }))).toBe(
      "pay",
    );
    expect(effectiveCategory(p, labelled(1, undefined, undefined))).toBe("general");
  });

  test("membership entries decide before the reader level, the higher of two per category", () => {
    // Legal and HR both: legal's sensitive wins in health and general.
    const both = person("bo", "team:legal", "team:hr");
    expect(Object.fromEntries(clearanceOf(p, both))).toEqual({
      general: "sensitive",
      pay: "sensitive",
      health: "sensitive",
    });
    // HR alone reaches nothing in pay: a category it does not name.
    expect(Object.fromEntries(clearanceOf(p, person("hu", "team:hr")))).toEqual({
      general: "private",
      health: "private",
    });
    // No membership entry matches: the person level's entry.
    expect(Object.fromEntries(clearanceOf(p, eng))).toEqual({ general: "private", pay: "private" });
  });

  test("a purpose reads its own entries; a reach caps them per category or across all, never raising", () => {
    // Payroll: sensitive in pay, nothing in health, nothing in general.
    expect(Object.fromEntries(clearanceOf(p, payroll, "payroll"))).toEqual({ pay: "sensitive" });
    // A person level reader for payroll reaches general at normal only.
    expect(Object.fromEntries(clearanceOf(p, eng, "payroll"))).toEqual({ general: "normal" });
    // Support's reach (normal, every category) lowers sensitive to normal.
    expect(Object.fromEntries(clearanceOf(p, eng, "support"))).toEqual({
      general: "normal",
      pay: "normal",
    });
    // Planning's reach names pay only: general stays sensitive.
    expect(Object.fromEntries(clearanceOf(p, eng, "planning"))).toEqual({
      general: "sensitive",
      pay: "private",
    });
    // A reach above the clearance never raises it.
    const high = clearancePolicy({
      purposes: { list: ["payroll"], reach: [{ purpose: "payroll", level: "sensitive" }] },
    });
    expect(Object.fromEntries(clearanceOf(high, eng, "payroll"))).toEqual({ general: "normal" });
  });

  test("payroll reaches a sensitive pay item and not a normal health item", () => {
    expect(cleared(p, payroll, labelled(1, "sensitive", "pay"), "payroll")).toBe(true);
    expect(cleared(p, payroll, labelled(2, "normal", "health"), "payroll")).toBe(false);
    expect(clearedFor(p, payroll, labelled(1, "sensitive", "pay"), "payroll")).toBe(true);
    expect(clearedFor(p, payroll, labelled(2, "normal", "health"), "payroll")).toBe(false);
  });

  test("the owner always reads its own; an undeclared stored category reaches nobody else", () => {
    const mine = labelled(1, "sensitive", "health", { owner: eng.id });
    expect(cleared(p, eng, mine)).toBe(true);
    const lost = labelled(2, "public", "travel");
    expect(cleared(p, legal, lost)).toBe(false);
    expect(clearedFor(p, legal, lost)).toBe(false);
    expect(cleared(p, owner, lost)).toBe(true);
    expect(clearanceReaders(p, lost)).toMatchObject({ declared: false, entries: [] });
  });

  test("a purpose is one the policy lists; a policy without the list takes none", () => {
    expect(purposeProblem(p, undefined)).toBeNull();
    expect(purposeProblem(p, "payroll")).toBeNull();
    expect(purposeProblem(p, "marketing")).toMatch(/not one policy test lists/);
    expect(purposeProblem(testPolicy(), "payroll")).toMatch(/lists no purposes/);
  });

  test("who-can-read's clearance block names the entries that reach an item and the purposes that stop", () => {
    expect(clearanceReaders(p, labelled(1, "sensitive", "pay"))).toEqual({
      level: "sensitive",
      category: "pay",
      declared: true,
      entries: [
        { group: "member team:legal", purpose: null, reaches: "sensitive" },
        { group: "member team:payroll", purpose: "payroll", reaches: "sensitive" },
        { group: "reader person", purpose: "support", reaches: "sensitive" },
        { group: "reader person", purpose: "planning", reaches: "sensitive" },
      ],
      stopped: ["planning", "support"],
    });
  });

  test("the policy test cases name the rule clearance decides by", () => {
    expect(CLEARANCE_ID).toBe("engram/read/clearance");
  });
});

const BASE = `id: test-policy
version: 1
write:
  - { scope: person, allowed_sources: [user, model], confidence_floor: 0.5, forbidden_classes: [], requires_review: false }
  - { scope: role, allowed_sources: [user], confidence_floor: 0.5, forbidden_classes: [], requires_review: false }
  - { scope: team, allowed_sources: [user], confidence_floor: 0.5, forbidden_classes: [], requires_review: false }
  - { scope: org, allowed_sources: [user], confidence_floor: 0.5, forbidden_classes: [], requires_review: false }
read:
  matrix:
    - { reader: person, may_read: [person, team, org] }
    - { reader: role, may_read: [role, org] }
    - { reader: team, may_read: [team, org] }
    - { reader: org, may_read: [org] }
  honour_grants: true
retention: []
promotion:
  episodic_to_semantic: { confirmations: 3, or_review: true }
  procedural: { replay_k: 4, replay_n: 5 }
lints:
  enabled: []
  thresholds: {}
schema_version: 1
`;

const SENSITIVE = `purposes:
  list: [payroll, support]
  reach:
    - { purpose: support, level: normal }
    - { purpose: payroll, level: private, category: general }
sensitivity:
  categories: [general, pay, health]
  defaults:
    - { scope: team, class: semantic, level: private, category: general }
  clearance:
    - { member: "team:legal", reach: { general: sensitive, pay: sensitive, health: sensitive } }
    - { reader: person, reach: { general: private } }
    - { member: "team:payroll", purpose: payroll, reach: { pay: sensitive } }
`;

const problems = (text: string): string[] => {
  try {
    parsePolicy(text, "t.yaml");
    return [];
  } catch (e) {
    if (!(e instanceof PolicyError)) throw e;
    return e.problems.map((p) => `${p.path.join(".")}: ${p.message}`);
  }
};

describe("the loader", () => {
  test("a policy setting categories, defaults, clearance, purposes.list and purposes.reach loads", () => {
    const p = parsePolicy(`${BASE}${SENSITIVE}`, "t.yaml");
    expect(p.sensitivity?.clearance).toHaveLength(3);
    expect(p.purposes?.reach?.[1]).toEqual({
      purpose: "payroll",
      level: "private",
      category: "general",
    });
  });

  test("categories must declare general, each once", () => {
    const text = `${BASE}sensitivity:\n  categories: [pay, pay]\n`;
    expect(problems(text)).toEqual([
      "sensitivity.categories: the categories do not declare general, which an item takes when neither its label nor a default names a category",
      "sensitivity.categories.1: a second entry for category pay",
    ]);
  });

  test("a category the policy does not declare is refused in a default, a clearance and a reach", () => {
    const text = `${BASE}purposes:
  list: [payroll]
  reach:
    - { purpose: payroll, level: normal, category: travel }
sensitivity:
  categories: [general, pay]
  defaults:
    - { scope: team, class: semantic, category: health }
  clearance:
    - { reader: person, reach: { general: private, legal: sensitive } }
`;
    expect(problems(text)).toEqual([
      'purposes.reach.0.category: category "travel" is not one the policy declares (sensitivity.categories: general, pay)',
      'sensitivity.defaults.0.category: category "health" is not one the policy declares (sensitivity.categories: general, pay)',
      'sensitivity.clearance.0.reach.legal: category "legal" is not one the policy declares (sensitivity.categories: general, pay)',
    ]);
  });

  test("without categories, general alone is declared", () => {
    expect(
      problems(
        `${BASE}sensitivity:\n  clearance:\n    - { reader: person, reach: { general: private } }\n`,
      ),
    ).toEqual([]);
    expect(
      problems(
        `${BASE}sensitivity:\n  clearance:\n    - { reader: person, reach: { pay: private } }\n`,
      ),
    ).toEqual([
      'sensitivity.clearance.0.reach.pay: category "pay" is not one the policy declares (sensitivity.categories: general)',
    ]);
  });

  test("one group and purpose named twice, a second default, and a clearance for an unlisted purpose are refused", () => {
    const text = `${BASE}purposes:
  list: [payroll]
sensitivity:
  defaults:
    - { scope: team, class: semantic, level: private }
    - { scope: team, class: semantic, level: normal }
  clearance:
    - { member: "team:legal", reach: { general: private } }
    - { member: "team:legal", reach: { general: sensitive } }
    - { member: "team:legal", purpose: payroll, reach: { general: sensitive } }
    - { reader: person, purpose: audit, reach: { general: sensitive } }
`;
    expect(problems(text)).toEqual([
      "sensitivity.defaults.1.scope: a second default for team semantic",
      "sensitivity.clearance.1: a second clearance for member team:legal",
      'sensitivity.clearance.3.purpose: purpose "audit" is not in purposes.list; a read can declare only a listed purpose, so this clearance would never apply',
    ]);
  });

  test("purposes.reach takes one entry per purpose and category", () => {
    const text = `${BASE}purposes:
  list: [support]
  reach:
    - { purpose: support, level: normal }
    - { purpose: support, level: private }
    - { purpose: support, level: normal, category: general }
`;
    expect(problems(text)).toEqual([
      "purposes.reach.1.purpose: a second reach entry for purpose support",
    ]);
  });

  test("purposes.forbid stays card TW20's and sensitivity.labellers card GV11's", () => {
    expect(
      problems(
        `${BASE}purposes:\n  list: [audit]\n  forbid:\n    - { purpose: audit, levels: [person] }\n`,
      ),
    ).toEqual([
      "purposes.forbid: purposes.forbid is not built yet: card TW20 builds it; until then leave it out (absent is today's behaviour)",
    ]);
    expect(
      problems(`${BASE}sensitivity:\n  labellers:\n    secrets: { level: sensitive }\n`),
    ).toEqual([
      "sensitivity.labellers: sensitivity.labellers is not built yet: card GV11 builds it; until then leave it out (absent is today's behaviour)",
    ]);
  });
});

/** A fresh plane under `policy` holding `items`, each written by its owner. */
async function seeded(policy: Policy, items: MemoryItem[]) {
  const env = fresh(policy);
  for (const it of items) {
    const writer = { ...owner, id: it.owner, memberships: [...owner.memberships, it.owner] };
    const r = await env.plane.write(writer, it, AT);
    expect(r.event.decision, r.event.reason).toBe("allow");
  }
  return env;
}

describe("through the real Plane", () => {
  const p = clearancePolicy();
  const items = () => [
    labelled(1, "sensitive", "pay"),
    labelled(2, "normal", "health"),
    labelled(3, undefined, undefined),
    labelled(4, "sensitive", "general"),
  ];

  test("a sensitive item is out of reach of a reader cleared to private, by membership and through a live grant", async () => {
    const env = await seeded(p, [
      ...items(),
      labelled(5, "sensitive", "general", {
        scope: "team:legal",
        grants: [{ to: eng.id, class: "semantic", mode: "read", expires: "2027-12-01T00:00:00Z" }],
      }),
    ]);
    const asEng = await env.plane.read(eng, { text: "payroll", at: AT });
    // Eve reaches general and pay at private: items 1 (sensitive pay), 2
    // (health) and 4 (sensitive) are out of her reach, uncounted.
    expect(asEng.items.map((i) => i.id)).toEqual([id(3)]);
    expect(asEng.filtered).toBe(0);
    // Through her grant on item 5, sensitive general: still out of reach.
    expect((await env.plane.readById(eng, id(5), { at: AT })).items).toEqual([]);
    // Lena of legal reads all of team:platform and team:legal.
    const asLegal = await env.plane.read(legal, { text: "payroll", at: AT });
    expect(asLegal.items.map((i) => i.id).sort()).toEqual([id(1), id(2), id(3), id(4), id(5)]);
  });

  test("under card GV3's oracle reads the reach keeps clearance too: a read by id, a guard over candidates and a read answer as on the indexed path (card GV10's review)", async () => {
    const answers = async (oracle: boolean) => {
      const env = await seeded(p, items());
      if (oracle) useProjectionReads(env.db, UNINDEXED);
      const byId = await env.plane.readById(eng, id(4), { at: AT });
      const g = await env.plane.guard(eng, {
        question: "payroll note",
        candidates: [id(1), id(4), id(3)],
        at: AT,
      });
      const r = await env.plane.read(eng, { text: "payroll", at: AT });
      return {
        byId: [byId.items.map((i) => i.id), byId.event.reason],
        guard: [g.items.map((i) => i.id), g.event.reason],
        read: [r.items.map((i) => i.id), r.event.reason],
      };
    };
    const indexed = await answers(false);
    expect(indexed.byId[0]).toEqual([]);
    expect(indexed.guard[0]).toEqual([id(3)]);
    expect(await answers(true)).toEqual(indexed);
  });

  test("a member of team:legal reads what a member of team:eng at the same level does not", async () => {
    const env = await seeded(p, items());
    expect((await env.plane.readById(legal, id(4), { at: AT })).items).toHaveLength(1);
    expect((await env.plane.readById(eng, id(4), { at: AT })).items).toHaveLength(0);
  });

  test("payroll's guard for payroll returns the pay item and no health item, on the text index too", async () => {
    const env = await seeded(p, items());
    const g = await env.plane.guard(payroll, {
      question: "payroll note",
      purpose: "payroll",
      at: AT,
    });
    expect(g.items.map((i) => i.id)).toEqual([id(1)]);
    expect(readPurpose(g.event)).toBe("payroll");
    expect(g.event.reason).toMatch(/; guard; purpose payroll$/);
    const indexed = createPlane({ ...env.deps, retrieval: { pipeline: "index" } });
    const gi = await indexed.guard(payroll, {
      question: "payroll note",
      purpose: "payroll",
      at: AT,
    });
    expect(gi.items.map((i) => i.id)).toEqual([id(1)]);
  });

  test("a purpose not in purposes.list is refused before the log is touched; a reach lowers what a reader reaches", async () => {
    const env = await seeded(p, items());
    await expect(
      env.plane.read(eng, { text: "payroll", at: AT, purpose: "marketing" }),
    ).rejects.toThrow(InvalidCallError);
    await expect(
      env.plane.guard(eng, { question: "payroll", at: AT, purpose: "marketing" }),
    ).rejects.toThrow(InvalidCallError);
    // Support (normal everywhere): item 3 (normal) only.
    const support = await env.plane.read(eng, { text: "payroll", at: AT, purpose: "support" });
    expect(support.items.map((i) => i.id)).toEqual([id(3)]);
    // Planning (sensitive general, private pay): items 3 and 4.
    const planning = await env.plane.read(eng, { text: "payroll", at: AT, purpose: "planning" });
    expect(planning.items.map((i) => i.id).sort()).toEqual([id(3), id(4)]);
    expect(readPurpose(planning.event)).toBe("planning");
  });

  test("an item above clearance is as an item never there: the answer, its counts and its shown reason alike", async () => {
    const shown = async (with5: boolean) => {
      const extra = with5 ? [labelled(5, "sensitive", "health", { status: "retired" })] : [];
      const env = await seeded(p, [...items(), ...extra]);
      const r = await env.plane.read(eng, { text: "payroll", at: AT });
      const byId = await env.plane.readById(eng, id(with5 ? 5 : 99), { at: AT });
      const who = await env.plane.whoCanReadItem(eng, id(with5 ? 5 : 99), AT);
      const absent = await env.plane.explainAbsent(eng, id(with5 ? 5 : 99), {
        text: "payroll",
        at: AT,
      });
      return {
        items: r.items.map((i) => i.id),
        filtered: r.filtered,
        reason: r.event.reason,
        byId: [byId.items.length, byId.filtered],
        who: [who.answered, who.reason.replace(id(with5 ? 5 : 99), "<id>")],
        absent: [absent.answered, absent.reason.replace(id(with5 ? 5 : 99), "<id>")],
      };
    };
    expect(await shown(true)).toEqual(await shown(false));
  });

  test("a confirmation of an item above clearance answers as for a missing id (the fix pass's probe P1)", async () => {
    // Item 2 (normal health, team:platform, person:omar's) is above eve's
    // clearance; id 99 was never written. Each refusal, the check's and the
    // act's deny event, must be word for word the same once the id is masked.
    const env = await seeded(p, items());
    const answer = async (n: number) => {
      const check = await env.plane.checkConfirm(eng, id(n), AT);
      const act = await env.plane.confirm(eng, id(n), AT);
      const mask = (s: string) => s.replaceAll(id(n), "<id>");
      return {
        check: { ...check, reason: mask(check.reason) },
        outcome: act.outcome,
        message: mask(act.message),
        policy_id: act.event?.policy_id,
        scope_to: act.event?.scope_to,
        reason: mask(act.event?.reason ?? ""),
      };
    };
    const hidden = await answer(2);
    expect(hidden.policy_id).toBe("engram/confirm/unknown");
    expect(hidden.scope_to).toBeNull();
    expect(hidden).toEqual(await answer(99));
  });

  test("a write under the id of an item above clearance answers as one by a writer the item is out of reach of (card TW11's F3)", async () => {
    // The fix pass's kit run met this case: eve is a member of the item's
    // scope, so the refusal names that scope's membership rule, worded as
    // for a writer who is no member of it, as a withheld item's is.
    const env = await seeded(p, items());
    const mine = labelled(2, undefined, undefined, { owner: eng.id, content: "eve's own words" });
    const outsider: Actor = { ...eng, memberships: [eng.id], source: "user" };
    const judged = async (who: Actor) => {
      const checked = await env.plane.checkWrite(who, mine, AT);
      const written = await env.plane.write(who, mine, AT);
      const { decision, reason, policy_id } = written.event;
      return { check: [checked.decision, checked.reason], event: [decision, reason, policy_id] };
    };
    const member = await judged({ ...eng, source: "user" });
    expect(member.event[2]).toBe("engram/write/membership");
    expect(member).toEqual(await judged(outsider));
    expect(JSON.stringify(member)).not.toContain("eve's own words");
  });

  test("a read by id and a guard over candidates do no more work for a scope holding more items above clearance (counted work)", async () => {
    // The fix pass's review: the out-of-reach count under clearance counted
    // a scope's items. Measured as GV8 measures work: statements, rows
    // returned, and, from each statement's plan, how the items table is
    // reached: by its key or the owner index only, never by the scope index
    // (which visits every item of the scope) nor whole.
    const work = async (hidden: number) => {
      const env = await seeded(p, [
        labelled(1, undefined, undefined),
        ...Array.from({ length: hidden }, (_, k) => labelled(100 + k, "sensitive", "general")),
      ]);
      const seen: [string, Param[]][] = [];
      const raw = env.db;
      const recorded: Db = {
        ...raw,
        dialect: raw.dialect,
        exec: (sql) => raw.exec(sql),
        transaction: (fn) => raw.transaction(fn),
        close: () => raw.close(),
        prepare: (sql) => {
          const s = raw.prepare(sql);
          const noted =
            <T>(f: (...q: Param[]) => T) =>
            (...q: Param[]): T => {
              seen.push([sql, q]);
              return f(...q);
            };
          return {
            run: noted((...q) => s.run(...q)),
            get: noted((...q) => s.get(...q)),
            all: noted((...q) => s.all(...q)),
          };
        },
      };
      const counter = countingDb(recorded);
      const plane = createPlane({ ...env.deps, db: counter.db });
      const byId = await plane.readById(eng, id(1), { at: AT });
      const guarded = await plane.guard(eng, {
        question: "payroll note",
        candidates: [id(1), id(100), id(99)],
        at: AT,
      });
      expect(byId.items.map((i) => i.id)).toEqual([id(1)]);
      expect(guarded.items.map((i) => i.id)).toEqual([id(1)]);
      const { statements, rows } = counter.counts();
      const reachedBy = new Set<string>();
      for (const [sql, params] of seen) {
        if (!/\bitems\b/.test(sql)) continue;
        for (const line of raw
          .prepare(`EXPLAIN QUERY PLAN ${sql}`)
          .all(...params)
          .map((r) => String(r.detail)))
          if (/^(SCAN|SEARCH) (items|i)\b/.test(line.trim()))
            reachedBy.add(line.trim().replace(/\(.*$/, "").trim());
      }
      return { statements, rows, reachedBy: [...reachedBy].sort() };
    };
    const small = await work(3);
    const large = await work(120);
    expect(large).toEqual(small);
    for (const how of large.reachedBy) {
      expect(how).not.toMatch(/^SCAN/);
      expect(how).not.toMatch(/items_scope|items_label|items_digest/);
    }
  });

  test("who-can-read refuses an uncleared asker and shows a cleared one the clearance by category", async () => {
    const env = await seeded(p, items());
    expect((await env.plane.whoCanReadItem(eng, id(1), AT)).answered).toBe(false);
    const asLegal = await env.plane.whoCanReadItem(legal, id(1), AT);
    expect(asLegal.answered).toBe(true);
    expect(asLegal.clearance).toMatchObject({
      level: "sensitive",
      category: "pay",
      declared: true,
    });
  });

  test("a narrowed read keeps only what clearance admits", async () => {
    const env = await seeded(p, items());
    const r = await env.plane.read(eng, {
      text: "payroll",
      at: AT,
      within: { scopes: ["team:platform"] },
    });
    expect(r.items.map((i) => i.id)).toEqual([id(3)]);
  });

  test("an item whose stored category the policy no longer declares is read by its owner alone", async () => {
    const env = await seeded(p, [labelled(1, "public", "travel", { owner: eng.id })]);
    expect((await env.plane.readById(eng, id(1), { at: AT })).items).toHaveLength(1);
    expect((await env.plane.readById(legal, id(1), { at: AT })).items).toHaveLength(0);
  });
});

describe("the diff, the ceiling, the Cedar export and the policy test", () => {
  const p = clearancePolicy();

  test("policyDiff shows each clearance per group, purpose and category", () => {
    const raised = clearancePolicy({
      sensitivity: {
        ...p.sensitivity,
        clearance: (p.sensitivity?.clearance ?? []).map((c) =>
          c.member === "team:hr" ? { ...c, reach: { ...c.reach, pay: "normal" as const } } : c,
        ),
      },
    });
    expect(structuralChanges(p, raised).map((c) => [c.path, c.change])).toEqual([
      ["sensitivity.clearance.member team:hr/*.reach.pay", "added"],
    ]);
  });

  test("raising a clearance, adding a category to one, a new entry, dropping a group's or the whole clearance widens", () => {
    const paths = (candidate: Policy, ceiling: Policy = p) =>
      ceilingWidenings(candidate, ceiling).map((w) => w.path);
    expect(paths(p)).toEqual([]);
    const withClearance = (clearance: NonNullable<Policy["sensitivity"]>["clearance"]) =>
      clearancePolicy({ sensitivity: { ...p.sensitivity, clearance } });
    const base = p.sensitivity?.clearance ?? [];
    // team:hr private in health -> sensitive: raised.
    expect(
      paths(
        withClearance(
          base.map((c) =>
            c.member === "team:hr"
              ? { ...c, reach: { ...c.reach, health: "sensitive" as const } }
              : c,
          ),
        ),
      ),
    ).toEqual(["sensitivity.clearance.member team:hr/*.reach.health"]);
    // A category added to team:hr's clearance.
    expect(
      paths(
        withClearance(
          base.map((c) =>
            c.member === "team:hr" ? { ...c, reach: { ...c.reach, pay: "public" as const } } : c,
          ),
        ),
      ),
    ).toEqual(["sensitivity.clearance.member team:hr/*.reach.pay"]);
    // A lowered clearance narrows.
    expect(
      paths(
        withClearance(
          base.map((c) =>
            c.member === "team:legal" ? { ...c, reach: { general: "normal" as const } } : c,
          ),
        ),
      ),
    ).toEqual([]);
    // A group's entry dropped: its members fall back to their level's.
    expect(paths(withClearance(base.filter((c) => c.member !== "team:hr")))).toEqual([
      "sensitivity.clearance.member team:hr/*",
    ]);
    // No clearance at all under a ceiling with one (its defaults dropped too:
    // team procedural items back to normal).
    expect(
      paths(clearancePolicy({ sensitivity: { categories: ["general", "pay", "health"] } })),
    ).toEqual(["sensitivity.clearance", "sensitivity.defaults.team/procedural.level"]);
  });

  test("lowering a default level, or moving a default to a category with a lower bar, widens", () => {
    // `security`, a category no clearance names, beside the policy's own.
    const withDefaults = (defaults: NonNullable<Policy["sensitivity"]>["defaults"]) =>
      clearancePolicy({
        sensitivity: {
          ...p.sensitivity,
          categories: ["general", "pay", "health", "security"],
          defaults,
        },
      });
    expect(
      ceilingWidenings(
        withDefaults([
          { scope: "team", class: "semantic", level: "normal" },
          { scope: "team", class: "procedural", level: "normal", category: "pay" },
        ]),
        p,
      ).map((w) => w.path),
    ).toEqual(["sensitivity.defaults.team/procedural.level"]);
    // From security (no clearance names it) to general: a lower bar.
    const healthy = withDefaults([
      { scope: "team", class: "semantic", level: "normal", category: "security" },
    ]);
    expect(
      ceilingWidenings(
        withDefaults([{ scope: "team", class: "semantic", level: "normal", category: "general" }]),
        healthy,
      ).map((w) => w.path),
    ).toEqual(["sensitivity.defaults.team/semantic.category"]);
  });

  test("a purpose's reach raised in one category widens there", () => {
    const loose = clearancePolicy({
      purposes: {
        list: ["payroll", "support", "planning"],
        reach: [
          { purpose: "support", level: "normal" },
          { purpose: "planning", level: "sensitive", category: "pay" },
        ],
      },
    });
    expect(ceilingWidenings(loose, p).map((w) => w.path)).toEqual(["purposes.reach.planning/pay"]);
  });

  test("the Cedar export refuses clearance and a purpose's reach; categories and defaults alone export as absent", () => {
    expect(() => exportCedar(p)).toThrow(CedarExportError);
    expect(() => exportCedar(p)).toThrow("sensitivity.clearance and purposes.reach");
    const inert = testPolicy({
      purposes: { list: ["payroll"] },
      sensitivity: { categories: ["general", "pay"], defaults: p.sensitivity?.defaults },
    });
    expect(exportCedar(inert)).toEqual(exportCedar(testPolicy()));
  });

  test("a policy test case names a label, a category and a purpose, and shows the clearance by category that decided", () => {
    const suite = parseCaseSuite(
      `suite: clearance
at: "2026-10-25T12:00:00Z"
actors:
  pat: { id: "person:pat", level: person, memberships: ["person:pat", "team:payroll", "team:platform"] }
items:
  pay: { scope: "team:platform", sensitivity: sensitive, category: pay }
  health: { scope: "team:platform", sensitivity: normal, category: health }
cases:
  - name: payroll reads the pay item
    read: { as: pat, item: pay, purpose: payroll }
    expect: { decision: allow }
  - name: payroll does not read the health item
    read: { as: pat, item: health, purpose: payroll }
    expect: { decision: deny, rule: engram/read/clearance, check: clearance }
  - name: a purpose the policy does not list
    read: { as: pat, item: pay, purpose: marketing }
    expect: { decision: deny, check: purpose }
  - name: a failing case shows the clearance
    read: { as: pat, item: health, purpose: payroll }
    expect: { decision: allow }
`,
      "clearance.yaml",
    );
    const full = clearancePolicy({
      read: {
        matrix: [
          { reader: "person", may_read: ["person", "role", "team", "org"] },
          { reader: "role", may_read: ["role", "org"] },
          { reader: "team", may_read: ["team", "org"] },
          { reader: "org", may_read: ["org"] },
        ],
        honour_grants: true,
      },
    });
    const report = runCaseSuite(full, suite);
    expect(report.results.map((r) => r.passed)).toEqual([true, true, true, false]);
    expect(report.results[1]?.got.clearance).toBe("pay:sensitive; item normal in health");
    expect(report.results[3]?.explanation).toContain(
      "clearance by category: pay:sensitive; item normal in health",
    );
  });
});

describe("a copy keeps its label (card GV52's row 48, this card's part)", () => {
  test("an imported row keeps its level and category", () => {
    const source = labelled(1, "sensitive", "pay");
    const { item: copy } = importedWrite(
      { ...owner, source: "user" },
      {
        class: source.class,
        content: source.content,
        confidence: source.confidence,
        valid_from: source.valid_from,
        valid_to: source.valid_to,
        ttl: source.ttl,
        status: "active",
        provenance: { kind: "user" },
        ref: "test",
        sensitivity: "sensitive",
        category: "pay",
      },
      { id: id(50), scope: owner.id, lineage: [] },
    );
    expect(copy).toMatchObject({ sensitivity: "sensitive", category: "pay", schema_version: 2 });
  });
});
