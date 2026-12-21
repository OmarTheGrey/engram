// Card GV31's fix pass: the view logic the inspector's event table and the
// TUI share, on events a server under responses.noninterference answers
// (no seq): each event keeps its own attestation, and findings keep the
// order they were found in.
import type { EventAttestation, MemoryEvent } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import { findingGroups, foundOrder } from "../src/findings.ts";
import {
  attestationBadge,
  attestationChips,
  attestationsByEvent,
  COUNTS_EITHER,
  COUNTS_NOT_ANSWERED,
  COUNTS_PREDATE,
  countsNote,
  eventFields,
  eventName,
  explainView,
} from "../src/view.ts";

const event = (id: string, actor: string, ts: string): MemoryEvent =>
  ({
    id,
    ts,
    op: "read",
    item_id: null,
    actor,
    scope_from: null,
    scope_to: null,
    decision: "allow",
    reason: "returned 0",
    policy_id: "preset.medium/read/person",
    schema_version: 1,
  }) as unknown as MemoryEvent;

const attestation = (eventId: string, method: string, requester: string): EventAttestation =>
  ({
    event_id: eventId,
    status: "attested",
    surface: "http",
    method,
    delegated: method === "delegated",
    requester,
    own: false,
    issuer: null,
    subject: null,
    source: "user",
    source_basis: "provenance",
    act: null,
  }) as unknown as EventAttestation;

describe("attestations joined by event id, with no seq in the answer", () => {
  const events = [event("e1", "person:ann", "t1"), event("e2", "person:ann", "t2")];
  const marks = attestationsByEvent([
    attestation("e1", "api_key", "person:ann"),
    attestation("e2", "delegated", "person:ann"),
  ]);

  it("each event is given its own attestation, not the last one", () => {
    const badges = events.map((e) => attestationBadge(marks.get(e.id), true)?.label);
    expect(badges[0]).not.toBe(badges[1]);
    expect(marks.get("e1")?.method).toBe("api_key");
    expect(marks.get("e2")?.method).toBe("delegated");
  });

  it("the chips count one badge per event", () => {
    const chips = attestationChips(events, marks, "person:ann");
    expect(chips.reduce((n, c) => n + c.count, 0)).toBe(2);
    expect(chips).toHaveLength(2);
  });

  it("an event's fields show a dash for the seq it was not given", () => {
    expect(eventFields(events[0] as MemoryEvent)).toContainEqual(["seq", "-"]);
  });
});

// Card GV31's third fix pass: what is not answered is said to be not
// answered, from the server's signal, and an event without a seq is named by
// its id, so no screen prints "event undefined".
describe("what the views say of fields the option does not answer", () => {
  it("words a read's missing counts by the signal, and truthfully without one", () => {
    expect(countsNote(true)).toBe(COUNTS_NOT_ANSWERED);
    expect(countsNote(false)).toBe(COUNTS_PREDATE);
    expect(countsNote(undefined)).toBe(COUNTS_EITHER);
    expect(COUNTS_EITHER).toContain("--noninterference");
    expect(COUNTS_EITHER).toContain("predates");
  });

  it("an explanation with counts null carries the note; with counts, none", () => {
    const read = { ...event("r1", "person:ann", "t1"), op: "read" } as MemoryEvent;
    const answer = (counts: unknown) =>
      ({ read_id: "r1", explanations: [], counts }) as unknown as Parameters<typeof explainView>[2];
    const nulled = explainView({ id: "person:ann" }, read, answer(null), new Map(), true);
    expect(nulled.kind === "own" && nulled.countsNote).toBe(COUNTS_NOT_ANSWERED);
    const counted = explainView(
      { id: "person:ann" },
      read,
      answer({ returned: 1, candidates: 1, filtered: 0 }),
    );
    expect(counted.kind === "own" && counted.countsNote).toBeNull();
  });

  it("names an event by its seq, or by its id when it has none", () => {
    expect(eventName({ id: "e1", seq: 4 })).toBe("event 4");
    expect(eventName({ id: "e1" })).toBe("event e1");
    expect(eventName(event("e2", "person:ann", "t1"))).not.toContain("undefined");
  });
});

describe("findings in the order they were found, with no seq", () => {
  const finding = (id: string, ts: string) =>
    ({ id, ts, lint_id: "duplicate", scope: "team:x", severity: "warn" }) as unknown as Parameters<
      typeof findingGroups
    >[0][number];

  it("sorts by time, then id, where the seq is absent", () => {
    const later = finding("b", "2026-12-14T09:00:02.000Z");
    const earlier = finding("c", "2026-12-14T09:00:01.000Z");
    const tie = finding("a", "2026-12-14T09:00:02.000Z");
    expect([later, earlier, tie].sort(foundOrder).map((f) => f.id)).toEqual(["c", "a", "b"]);
    const [group] = findingGroups([later, earlier, tie]);
    expect(group?.findings.map((f) => f.id)).toEqual(["c", "a", "b"]);
  });
});
