// The next step a reason gives its actor (card TW3's review, finding 5): core
// ends such a reason with a fixed mark and the step in words
// (`NEXT_STEP_MARK` in @engram/core, which a test holds equal to this), and
// the inspector draws the step on a line of its own. A display split, made
// here in the inspector rather than in @engram/view, whose views carry a
// reason only whole (the TUI's no-policy guard); it decides nothing.
export const NEXT_STEP_MARK = "; next step: ";

/** A reason split into what was decided and its next step in words, when it has one. */
export function reasonAndNext(reason: string): { reason: string; next: string | null } {
  const at = reason.lastIndexOf(NEXT_STEP_MARK);
  return at === -1
    ? { reason, next: null }
    : { reason: reason.slice(0, at), next: reason.slice(at + NEXT_STEP_MARK.length) };
}
