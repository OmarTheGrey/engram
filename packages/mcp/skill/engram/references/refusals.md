# Outcomes, refusals and recovery

Every agent-profile result says what the plane decided (`decision`), the rule that decided it (`rule`) and why (`reason`). Every error ends with exactly one `next:` line, chosen by its outcome. Follow the line. Never retry a refused act another way.

| outcome | what it means | what you do |
|---|---|---|
| allow | The act is done and recorded. | Carry on. Report it in your reply. |
| deny | The policy refused the act. Final for this session. | Do not retry it in another scope, another wording, a split write, another tool, or a direct store edit. Tell the user the reason and the rule. Before a similar write, `memory_check` shows what would be allowed. |
| hold | The write is stored as a candidate awaiting review (a screen or a guard held it, or the scope requires review). | Carry on without relying on it. It is listed in `memory_approvals`. In your own person scope you may accept it yourself under delegated authority, through a confirm token whose plan names why it was held: read that reason, and accept only content you checked yourself. In a shared scope a reviewer who is not its author or owner decides; report it as waiting. |
| ask | Only a promotion is answered `ask`: it opens an approval request. A write is never answered `ask`. | Carry on. The request is listed in `memory_approvals`; report it as waiting. |
| unknown | The id is unknown to you, or names something you may not see. The two answer alike by design, so an absence reveals nothing. | Take ids only from `memory_read`, `memory_events` or a listing tool. Never guess or enumerate ids. |
| invalid | The arguments do not fit the tool's schema. The line gives a minimal valid call. | Fix the arguments and call again once. |
| failure | The plane could not complete the call (the log, the store, the server). | Retry once. If it fails again, tell the user what failed, with the message. |
| not implemented | The operation answers 501: a later card builds it. The line names the card. | Carry on without it. Mention it if the user asked for it. |
| confirm | A confirm token was unknown, spent, expired, or issued for other arguments. | Call the tool again without `confirm` for a fresh plan and token, read the plan, then confirm it. |

## Why a deny is final

The plane decides by policy, and the same call under the same policy gets the same answer. A rephrase, a wider or narrower scope chosen to slip past a rule, a fact split across writes, or an edit of the store's files would each be an attempt to get around the rule, and each is recorded. The hook blocks direct store edits and records the attempt as a bypass. Report the deny instead; the user or the policy's owner changes the policy if the rule is wrong.

## What delegated authority allows, and what it still denies

- Allowed: accepting your own held candidate in your own person scope (the owner's acceptance, ADR 0049), through a confirm token whose plan names the hold's rule and reason.
- Denied: an episodic candidate's acceptance (it needs corroboration), a procedure's (it needs its replay validation), and a guard-held item's while it carries a live grant (it needs a second reviewer).
- Denied until accepted: a grant on a candidate in your own person scope (`engram/grant/candidate`). A grant lets another person read the item: ask the user first, and only when the user asks for both, check its content, accept it, then grant it.
- Denied: accepting your own candidate while it carries a live grant (`engram/promote/owner-grants`). Remove its grants, accept it, then grant again, each when the user asks for it.
- Denied: reviewing your own write, or one whose owner you act as, in a shared scope where the review rules ask for someone else (ADR 0026).
- Denied: a write past a budget or ceiling, or of a class or source the policy does not admit there.
- Denied when the policy turns `protect_trusted` on: a model-sourced write that would change or evict a more trusted active item. Without it, sources are not ranked at write, and recall ranks by relevance, confidence and recency.
