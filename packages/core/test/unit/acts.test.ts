// Card TW38: the source an act made with a credential carries (src/acts.ts).
import { describe, expect, it } from "vitest";
import { type ActRole, actingSource, leastTrusted } from "../../src/index.ts";

const KINDS = ["user", "document", "tool", "model", "import", "compaction", "external"] as const;
const ROLES: ActRole[] = ["content", "authority", "none"];

describe("actingSource", () => {
  it("records a delegate key's content act as the model's", () => {
    expect(actingSource("user", true, "content")).toBe("model");
  });

  it("fails closed: a delegate key's act on no side is the model's too; only a governance act keeps the key's source", () => {
    expect(actingSource("user", true, "none")).toBe("model");
    expect(actingSource("user", true, "authority")).toBe("user");
  });

  it("every (source, delegate, acts): the model's unless the key is plain or the act is governance", () => {
    for (const kind of KINDS)
      for (const delegate of [false, true])
        for (const role of ROLES)
          expect(actingSource(kind, delegate, role), `${kind} ${delegate} ${role}`).toBe(
            delegate && role !== "authority" ? leastTrusted([kind, "model"]) : kind,
          );
  });

  it("never changes the source of a key not marked for delegation", () => {
    for (const kind of KINDS)
      for (const role of ROLES)
        expect(actingSource(kind, false, role), `${kind} ${role}`).toBe(kind);
  });

  it("never raises a source: a delegate's content act is the least trusted of model and the key's", () => {
    for (const kind of KINDS) {
      const got = actingSource(kind, true, "content");
      expect(got, kind).toBe(leastTrusted([kind, "model"]));
      expect(leastTrusted([got, kind]), kind).toBe(got);
    }
  });
});
