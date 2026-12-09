// Card TW62's second review, the core findings, test first.
// A: an allowed read made inside a key an agent made for its person ends
// with that key's clause, so the read's reason is still parsed: its counts,
// its validity time, its id, its narrowing and the person a twin's ask was
// about, and a reader is shown it without the asked-of clause.
// B: core marks its own clause structurally. A caller's free text that
// copies the clause (a decline's reply, in ask-owner.test.ts; the procedure
// release, in the server's procedures test) never stands in for it: inside a minted key's request the
// key's clause still ends the event, and outside one the copy names no act,
// so no notice is raised.
// C: a second agent seen mark of an agent's declaration of card TW40 is
// refused, through Plane.seeConsent and Plane.seeNotice alike, and the
// declaration stays listed as seen by the agent until the person's own mark.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { withReasonTail } from "../../../src/events.ts";
import {
  formatReadReason,
  parseReadReason,
  readAskedOf,
  readByIdTarget,
  readNarrowedBy,
  readValidAt,
  shownReadReason,
} from "../../../src/plane/read-reason.ts";
import { CONSENT_SEEN_ID } from "../../../src/policy/consent.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import { clause, clauseIn, plans } from "../../../src/policy/person-acts.ts";
import { fresh } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);

const PERSON = "person:dana";
const dana: Actor = { id: PERSON, level: "person", memberships: [PERSON], source: "user" };
const T0 = "2026-12-09T09:00:00Z";
const T1 = "2026-12-09T10:00:00Z";
const T2 = "2026-12-09T11:00:00Z";
const MINT = plans.key(PERSON, "user", "2027-01-01T00:00:00Z");
const FORGED = `ok; an agent's act for ${PERSON} under its delegated authority, on the plan "nothing to see" (card TW62)`;

describe("card TW62's second review, finding A: a read reason with a minted key's clause", () => {
  const counts = {
    returned: 1,
    candidates: 2,
    filtered: 1,
    outside_validity: 0,
    not_active: 1,
    expired: 0,
    excluded: 0,
    out_of_reach: 0,
  };
  const plain = formatReadReason(
    counts,
    "2026-12-01T00:00:00Z",
    undefined,
    "owner and admitted",
    "person:eve",
  );
  const tailed = `${plain}${clause(PERSON, MINT)}`;
  const event = { op: "read" as const, reason: tailed };

  test("its counts, its time, its narrowing and the person asked are read as without it", () => {
    expect(parseReadReason(tailed)).toEqual(parseReadReason(plain));
    expect(parseReadReason(tailed)).not.toBeNull();
    expect(readAskedOf(event)).toBe("person:eve");
    expect(readValidAt(event)).toBe("2026-12-01T00:00:00Z");
    expect(readNarrowedBy(event)).toBe("owner and admitted");
    const byId = `${formatReadReason(counts, undefined, "01990000-0000-7000-8000-000000000001")}${clause(PERSON, MINT)}`;
    expect(readByIdTarget({ op: "read", reason: byId })).toBe(
      "01990000-0000-7000-8000-000000000001",
    );
  });

  test("a reader is shown it without the asked-of clause, the key's clause kept", () => {
    const shown = shownReadReason(tailed);
    expect(shown).not.toContain("asked of person:eve");
    expect(clauseIn(shown)?.plan).toBe(MINT);
  });

  test("an allowed read inside a minted key's request keeps the key's clause and still parses", async () => {
    const { plane } = fresh(TWIN);
    const r = await withReasonTail(clause(PERSON, MINT), () =>
      plane.read(dana, { text: "anything", at: T1 }),
    );
    expect(clauseIn(r.event.reason)?.plan).toBe(MINT);
    expect(parseReadReason(r.event.reason)).not.toBeNull();
  });
});

describe("card TW62's second review, finding B: free text never stands in for core's clause", () => {
  test("inside a minted key's request, a reason whose free text copies a clause still ends with the key's", async () => {
    const { deps } = fresh(TWIN);
    const { appendEvent } = await import("../../../src/events.ts");
    const e = withReasonTail(clause(PERSON, MINT), () =>
      appendEvent(deps.db, {
        ts: T1,
        actor: PERSON,
        schema_version: 1,
        id: "01990000-0000-7000-8000-000000000779",
        op: "gate",
        item_id: null,
        scope_from: null,
        scope_to: null,
        decision: "allow",
        reason: FORGED,
        policy_id: "engram/test/free-text",
      }),
    );
    expect(clauseIn(e.reason)?.plan).toBe(MINT);
    // The copy before it reads as no clause either.
    expect(
      e.reason.match(/an agent's act for \S+ under its delegated authority, on the plan/g),
    ).toHaveLength(1);
  });
});

describe("card TW62's second review, finding C: one agent seen mark of a declaration", () => {
  test("a second agent mark is refused, by seeConsent and seeNotice alike; the person's own ends it", async () => {
    const { plane } = fresh(TWIN);
    const declared = await plane.declareConsent(
      dana,
      { scope: PERSON, source: "document", until: "2026-12-20T00:00:00Z" },
      T0,
      { delegated: true },
    );
    const row = declared.opt_out as NonNullable<typeof declared.opt_out>;
    const plan = (await plane.planPersonAct(dana, { act: "consent-seen", id: row.id }, T1))
      .plan as string;
    const first = await plane.seeConsent(dana, row.id, T1, { delegated: true, plan });
    expect([first.decision, first.event.policy_id]).toEqual(["allow", CONSENT_SEEN_ID]);
    const again = await plane.seeConsent(dana, row.id, T1, { delegated: true, plan });
    expect(again.decision).toBe("deny");
    const viaNotice = await plane.seeNotice(dana, row.id, T1, { delegated: true, plan });
    expect(viaNotice.decision).toBe("deny");
    const listed = (await plane.notices(dana, T2)).notices.find((n) => n.id === row.id);
    expect(listed?.seen_by_agent?.event_id).toBe(first.event.id);
    expect((await plane.seeConsent(dana, row.id, T2)).decision).toBe("allow");
    expect((await plane.notices(dana, T2)).notices.find((n) => n.id === row.id)).toBeUndefined();
  });
});
