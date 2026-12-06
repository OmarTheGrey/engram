// Card TW40's review (F6, F7, F8): @engram/view's consent words, the one
// labelling `engram consent`, the terminal interface's consent and profile
// screens and the inspector draw. They label what the plane answered and
// decide nothing.
import type { EventAttestation } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import { consentNotice, consentWhose, consentWords, TOPIC_MATCH_NOTE } from "../src/consent.ts";

const attested = (over: Partial<EventAttestation>): EventAttestation =>
  ({
    seq: 1,
    event_id: "e",
    status: "attested",
    method: "api_key",
    surface: "http",
    requester: "person:dana",
    own: true,
    delegated: false,
    source: "user",
    issuer: null,
    subject: null,
    ...over,
  }) as EventAttestation;

describe("consent words", () => {
  it("says every write first for an opt-out with neither topic nor source, its window after (F8)", () => {
    expect(consentWords({ scope: "person:dana" })).toBe("every write");
    expect(
      consentWords({
        scope: "person:dana",
        since: "2026-12-05T09:00:00Z",
        until: "2026-12-05T10:00:00Z",
      }),
    ).toBe("every write, window [2026-12-05T09:00:00Z, 2026-12-05T10:00:00Z)");
    expect(consentWords({ scope: "person:dana", topic: "salary", except_topics: ["bonus"] })).toBe(
      'topic "salary", except "bonus"',
    );
  });

  it("names whose act a declaration was: the agent's mark first, then the attestation, else the person unverified (F6)", () => {
    expect(consentWhose({ agent: true, attestation: null })).toBe("your agent");
    expect(consentWhose({ agent: false, attestation: null })).toBe("you, unverified");
    expect(consentWhose({ agent: false, attestation: attested({}) })).toBe("your key");
    expect(
      consentWhose({ agent: false, attestation: attested({ method: "insecure_loopback" }) }),
    ).toBe("self-asserted");
  });

  it("gives a notice only when there are unseen agent opt-outs of every write (F6)", () => {
    expect(consentNotice({ notices: 0 })).toBeNull();
    expect(consentNotice({ notices: 1 })).toMatch(/^Your agent declared an opt-out of every write/);
    expect(consentNotice({ notices: 2 })).toMatch(/^Your agent declared 2 opt-outs/);
  });

  it("says a topic matches whole words only (F7)", () => {
    expect(TOPIC_MATCH_NOTE).toContain("whole words only");
    expect(TOPIC_MATCH_NOTE).toContain("paraphrase");
  });
});
