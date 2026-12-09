// Acceptance for card TW40 (ADR 0052's amendment of 2026-12-05): a person
// declares a consent opt-out for their own person scope through the plane,
// not the policy file, and withdraws it, each change one event. Real Plane
// over the fake adapter under the twin profile.
//
// - Dana declares an opt-out on a topic; her agent's write naming it is
//   denied under engram/write/consent, with a reason that names the declared
//   opt-out by its id (never a policy index) and repeats neither the content
//   nor the topic; a write after she withdraws it is allowed.
// - A window is Incognito: every write inside it is refused, and the first
//   write at its end passes.
// - Her own acceptance of a covered candidate is refused while the opt-out
//   holds (ADR 0052, consequences), and allowed once she withdraws it.
// - A declaration by anyone but the owner acting as user is refused, and so
//   is a withdrawal by her agent: an agent narrows its person's memory, only
//   the person widens it again.
// - Each declaration and withdrawal is one event.
// - With no declared row, the same workload gives events and check answers
//   byte for byte equal to main's (consent-workload.ts, the golden).
// - After Dana declares an opt-out and is offboarded, no row of a
//   person-keyed side table names her, and the deletion report counts the
//   rows removed per table.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { itemById } from "../../../src/items.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import type { Actor } from "../../../src/plane.ts";
import {
  CONSENT_DECLARE_ID,
  CONSENT_ID,
  CONSENT_OWNER_ID,
  CONSENT_UNKNOWN_ID,
  CONSENT_WITHDRAW_ID,
} from "../../../src/policy/consent.ts";
import { PROMOTE_OWNER_PERSON_ID } from "../../../src/policy/promotion.ts";
import { importedWrite } from "../../../src/portable.ts";
import { PERSON_TABLES } from "../../../src/side-tables.ts";
import { dana, danaAgent, noDeclaredRowGolden, T1, T2, T3, TWIN } from "./consent-workload.ts";
import { fresh, id, item } from "./helpers.ts";

const sam: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "team:core"],
  source: "user",
};

const mine = (n: number, content: string) =>
  item(n, { scope: "person:dana", owner: "person:dana", content });

describe("card TW40: a person declares an opt-out", () => {
  test("a declared topic denies her agent's covered write under engram/write/consent, naming the declared opt-out and not the content; a withdrawal ends it", async () => {
    const { plane, db } = fresh(TWIN);
    const before = plane.events().length;

    const declared = await plane.declareConsent(
      dana,
      { scope: "person:dana", topic: "salary" },
      T1,
    );
    expect(declared.decision, declared.event.reason).toBe("allow");
    expect(declared.event).toMatchObject({
      op: "gate",
      item_id: null,
      scope_to: "person:dana",
      policy_id: CONSENT_DECLARE_ID,
      actor: "person:dana",
    });
    expect(plane.events()).toHaveLength(before + 1);
    const optOut = declared.opt_out?.id as string;
    expect(optOut).toBeTruthy();

    const covered = mine(1, "Dana's salary review is in March, nonce71q.");
    const check = await plane.checkWrite(danaAgent, covered, T2);
    const w = await plane.write(danaAgent, covered, T2);
    expect(w.event.decision).toBe("deny");
    expect(w.event.policy_id).toBe(CONSENT_ID);
    expect(check).toMatchObject({ decision: "deny", policy_id: CONSENT_ID });
    expect(w.event.reason).toContain(`declared opt-out ${optOut} of person:dana`);
    expect(w.event.reason).not.toContain("consent.opt_outs[");
    expect(w.event.reason).not.toContain("nonce71q");
    expect(w.event.reason.toLowerCase()).not.toContain("salary");
    expect(w.event.item ?? null).toBeNull();
    expect(itemById(db, id(1))).toBeUndefined();

    // A write the topic does not cover passes.
    const other = await plane.write(danaAgent, mine(2, "Dana likes tea."), T2);
    expect(other.event.decision, other.event.reason).toBe("allow");

    const withdrawn = await plane.withdrawConsent(dana, optOut, T2);
    expect(withdrawn.decision, withdrawn.event.reason).toBe("allow");
    expect(withdrawn.event).toMatchObject({
      op: "gate",
      item_id: null,
      scope_to: "person:dana",
      policy_id: CONSENT_WITHDRAW_ID,
    });
    const after = await plane.write(danaAgent, { ...covered, id: id(3) }, T3);
    expect(after.event.decision, after.event.reason).toBe("allow");
    expect((await plane.consent(dana, "person:dana", T3)).declared).toEqual([]);
  });

  test("a window is Incognito: a write inside it is refused, and one at its end passes", async () => {
    const { plane } = fresh(TWIN);
    const d = await plane.declareConsent(dana, { scope: "person:dana", since: T1, until: T3 }, T1);
    expect(d.decision).toBe("allow");
    const inside = await plane.write(dana, mine(1, "Anything at all."), T2);
    expect(inside.event.policy_id).toBe(CONSENT_ID);
    expect(inside.event.reason).toContain(`declared opt-out ${d.opt_out?.id}`);
    expect(inside.event.reason).toContain(`window [${T1}, ${T3})`);
    const atEnd = await plane.write(dana, mine(2, "Anything at all."), T3);
    expect(atEnd.event.decision, atEnd.event.reason).toBe("allow");
    // Another person's scope is not covered.
    const sams = await plane.write(
      sam,
      item(3, { scope: "person:sam", owner: "person:sam", content: "Sam's note." }),
      T2,
    );
    expect(sams.event.decision, sams.event.reason).toBe("allow");
  });

  test("her own acceptance of a covered candidate is refused while the opt-out holds, and allowed after she withdraws it", async () => {
    const { plane } = fresh(TWIN);
    const { actor, item: row } = importedWrite(
      dana,
      {
        class: "semantic",
        content: "Dana pays the invoices on Fridays.",
        confidence: 0.7,
        valid_from: "2026-10-01T00:00:00Z",
        valid_to: null,
        ttl: null,
        status: "active",
        provenance: { kind: "user" },
        ref: "engram-bundle:tw40",
      },
      { id: id(1), scope: "person:dana", lineage: [] },
    );
    const w = await plane.write(actor, row, T1);
    expect(w.item?.status).toBe("candidate");

    const d = await plane.declareConsent(dana, { scope: "person:dana", topic: "invoices" }, T1);
    const refused = await plane.promote(dana, id(1), "person:dana", T2, { review: true });
    expect(refused.decision).toBe("deny");
    expect(refused.event.policy_id).toBe(CONSENT_ID);
    expect(refused.event.reason).toContain(`declared opt-out ${d.opt_out?.id}`);

    await plane.withdrawConsent(dana, d.opt_out?.id as string, T2);
    const accepted = await plane.promote(dana, id(1), "person:dana", T3, { review: true });
    expect(accepted.decision, accepted.event.reason).toBe("allow");
    expect(accepted.event.policy_id).toBe(PROMOTE_OWNER_PERSON_ID);
  });

  test("only the owner acting as user declares; her agent may not withdraw; each refusal is one event", async () => {
    const { plane } = fresh(TWIN);
    const count = () => plane.events().length;

    let n = count();
    const bySam = await plane.declareConsent(sam, { scope: "person:dana", topic: "salary" }, T1);
    expect(bySam.decision).toBe("deny");
    expect(bySam.event.policy_id).toBe(CONSENT_OWNER_ID);
    expect(count()).toBe(n + 1);

    n = count();
    const byAgent = await plane.declareConsent(
      danaAgent,
      { scope: "person:dana", topic: "salary" },
      T1,
    );
    expect(byAgent.decision).toBe("deny");
    expect(byAgent.event.policy_id).toBe(CONSENT_OWNER_ID);
    expect(count()).toBe(n + 1);
    expect((await plane.consent(dana, "person:dana", T1)).declared).toEqual([]);

    const mineDeclared = await plane.declareConsent(
      dana,
      { scope: "person:dana", topic: "salary" },
      T1,
    );
    const optOut = mineDeclared.opt_out?.id as string;

    n = count();
    const agentWithdraws = await plane.withdrawConsent(danaAgent, optOut, T2);
    expect(agentWithdraws.decision).toBe("deny");
    expect(agentWithdraws.event.policy_id).toBe(CONSENT_OWNER_ID);
    expect(count()).toBe(n + 1);

    n = count();
    const samWithdraws = await plane.withdrawConsent(sam, optOut, T2);
    expect(samWithdraws.decision).toBe("deny");
    expect(samWithdraws.event.policy_id).toBe(CONSENT_UNKNOWN_ID);
    // Sam learns nothing of Dana's scope: the refusal names none.
    expect(samWithdraws.event.scope_to).toBeNull();
    expect(samWithdraws.event.reason).not.toContain("person:dana");
    expect(count()).toBe(n + 1);

    const list = await plane.consent(dana, "person:dana", T2);
    expect(list.declared.map((o) => o.id)).toEqual([optOut]);
  });

  test("with no declared row, the workload's events and check answers are byte for byte main's", async () => {
    const golden = readFileSync(new URL("./consent-declared.golden.json", import.meta.url), "utf8");
    expect(await noDeclaredRowGolden()).toBe(golden);
  });

  test("after Dana declares an opt-out and is offboarded, no person-keyed row names her, and the report counts what was removed", async () => {
    const env = fresh(TWIN);
    await env.plane.write(dana, mine(1, "Dana prefers morning meetings."), T1);
    await env.plane.declareConsent(dana, { scope: "person:dana", topic: "salary" }, T1);
    await env.plane.declareConsent(dana, { scope: "person:dana", since: T2, until: T3 }, T1);
    await env.plane.declareConsent(sam, { scope: "person:sam", topic: "salary" }, T1);
    const naming = (who: string) =>
      PERSON_TABLES.flatMap((t) =>
        env.db
          .prepare(`SELECT * FROM ${t.table}`)
          .all()
          .filter((row) => Object.values(row).some((v) => String(v).includes(who))),
      );
    expect(naming("person:dana")).toHaveLength(2);

    const report = await offboard(env.deps, dana, { person: "person:dana", roles: [] }, T2);
    expect(report.decision, report.reason).toBe("allow");
    expect(naming("person:dana")).toEqual([]);
    expect(report.erased.side_table_rows).toEqual({
      consent_opt_outs: 2,
      withholds: 0,
      voice_locks: 0,
      review_marks: 0,
    });
    // Sam's row stays.
    expect(naming("person:sam")).toHaveLength(1);
  });
});
