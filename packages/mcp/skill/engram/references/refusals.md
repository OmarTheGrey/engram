# Outcomes, refusals and recovery

Every agent-profile result says what the plane decided (`decision`), the rule that decided it (`rule`) and why (`reason`). Every error ends with exactly one `next:` line, chosen by its outcome. Follow the line. Never retry a refused act another way.

| outcome | what it means | what you do |
|---|---|---|
| allow | The act is done and recorded. | Carry on. Report it in your reply. |
| deny | The policy refused the act. Final for this session. | Do not retry it in another scope, another wording, a split write, another tool, or a direct store edit. Tell the user the reason and the rule. Before a similar write, `memory_check` shows what would be allowed. |
| hold | The write is stored as a candidate awaiting review (a screen held it, or the scope requires review). | Carry on without relying on it. It is listed in `memory_approvals`. Under delegated authority you may review it only if you are neither its author nor its owner; otherwise report it as waiting. |
| ask | As hold: the policy wants a person's or reviewer's decision. | As hold. |
| unknown | The id is unknown to you, or names something you may not see. The two answer alike by design, so an absence reveals nothing. | Take ids only from `memory_read`, `memory_events` or a listing tool. Never guess or enumerate ids. |
| invalid | The arguments do not fit the tool's schema. The line gives a minimal valid call. | Fix the arguments and call again once. |
| failure | The plane could not complete the call (the log, the store, the server). | Retry once. If it fails again, tell the user what failed, with the message. |
| not implemented | The operation answers 501: a later card builds it. The line names the card. | Carry on without it. Mention it if the user asked for it. |
| confirm | A confirm token was unknown, spent, expired, or issued for other arguments. | Call the tool again without `confirm` for a fresh plan and token, read the plan, then confirm it. |

## Why a deny is final

The plane decides by policy, and the same call under the same policy gets the same answer. A rephrase, a wider or narrower scope chosen to slip past a rule, a fact split across writes, or an edit of the store's files would each be an attempt to get around the rule, and each is recorded. The hook blocks direct store edits and records the attempt as a bypass. Report the deny instead; the user or the policy's owner changes the policy if the rule is wrong.

## Denies to expect under delegated authority

- Self-review: approving, rejecting or promoting your own write, or one whose owner you act as, where the review rules ask for someone else.
- A screen hold with live grants: a held item stays held while a grant would expose it.
- A budget or ceiling: the scope is full, or the class or source is below what the policy admits.
- The trust order: a model-sourced write never changes or evicts a more trusted active item.
