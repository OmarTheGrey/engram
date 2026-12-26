// The mark of a policy or membership change on the inspector's timeline (card
// GV32b, ADR 0073 decision 17), so a reader sees where the policy moved
// without reading reasons. By the event's op and rule, never by a reason's
// words. Here and not in packages/view, which the terminal interface shares
// and which names no rule id (packages/cli/test/tui/no-policy.test.ts).
import type { MemoryEvent } from "./api/index.ts";

/** The rule a recorded policy change is appended under (core's POLICY_CHANGE_ID). */
export const POLICY_CHANGE_RULE = "engram/policy/change";
/** The rule a recorded membership change is appended under (core's MEMBERSHIP_CHANGE_ID). */
export const MEMBERSHIP_CHANGE_RULE = "engram/membership/change";

/** The mark of a governance change, or null for any other event. */
export function governanceMark(
  e: Pick<MemoryEvent, "op" | "policy_id">,
): "policy change" | "membership change" | null {
  if (e.op !== "gate") return null;
  if (e.policy_id === POLICY_CHANGE_RULE) return "policy change";
  if (e.policy_id === MEMBERSHIP_CHANGE_RULE) return "membership change";
  return null;
}
