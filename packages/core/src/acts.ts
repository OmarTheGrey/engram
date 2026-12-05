// Who an act made with a credential is recorded as (card TW38). ADR 0060
// divides an agent's acts in two: content (a write of content, a read, a
// lint) is made as the content actor, source model; a governance act (an
// approval, a grant, a promotion, a resolve, a retention sweep, the procedure
// queue, an erasure) as the authority actor, the person with source user,
// attested as delegated. A key marked for delegation (`engram key create
// --delegate`, ADR 0060 decision 5) is that authority actor's credential, so
// it is an agent's: what it writes as content is the model's, as the MCP
// session records its own content, and its governance acts stay the
// person's; any act not named governance is the model's, so the rule fails
// closed. The HTTP routes and the MCP tools each name which side they are on
// (`acts`); this is the one rule that reads it.
import { leastTrusted } from "./policy/promotion.ts";
import type { MemoryItem } from "./schema.ts";

type Kind = MemoryItem["provenance"]["kind"];

/**
 * Which side of ADR 0060's division an operation is on: `content` (it
 * writes or reads content as the agent), `authority` (a governance act), or
 * `none` (no actor's source bears on it: the policy tools, a simulation, the
 * surface's own plumbing).
 */
export type ActRole = "content" | "authority" | "none";

/**
 * The source an act made with a credential carries: the credential's own,
 * except that an act made with a key marked for delegation is the model's
 * (the least trusted of `model` and the key's source), since such a key is
 * an agent's, unless the act is a governance act, which keeps the key's
 * source, the person's, and which a surface attests as delegated (ADR 0060,
 * decision 5). It fails closed (review of card TW38): an act on no side, or
 * one a route forgot to place, is the model's, never the person's.
 */
export function actingSource(source: Kind, delegate: boolean, acts: ActRole): Kind {
  return delegate && acts !== "authority" ? leastTrusted([source, "model"]) : source;
}
