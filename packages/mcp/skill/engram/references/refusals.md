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
| failure | The plane could not complete the call (the store, the server). | Retry once. If it fails again, tell the user what failed, with the message. |
| log_unavailable | The connection to the log's database was lost in the middle of the call. A step may have been committed whose answer never came; the message says what is known. | A tool that only reads: ask once more. `memory_write`: make the same call again with the `item_id` the line gives, never without it: a call without it stores a new item, so the memory could be stored twice. Any other: do not repeat it yet. When the message names events that stand, that part is done. For an act of several items, compare what is there with what you asked and make only the rest. If you cannot tell, tell the user. |
| lease_lost | Another Engram server took over the log this session's server was writing. | Do not make the call again here: every one is refused. Tell the user the session has to use the server that holds the log. |
| not implemented | The operation answers 501: a later card builds it. The line names the card. | Carry on without it. Mention it if the user asked for it. |
| confirm | A confirm token was unknown, spent, expired, or issued for other arguments. | Call the tool again without `confirm` for a fresh plan and token, read the plan, then confirm it. |

## Why a deny is final

The plane decides by policy, and the same call under the same policy gets the same answer. A rephrase, a wider or narrower scope chosen to slip past a rule, a fact split across writes, or an edit of the store's files would each be an attempt to get around the rule, and each is recorded. The hook blocks direct store edits and records the attempt as a bypass. Report the deny instead; the user or the policy's owner changes the policy if the rule is wrong.

## What delegated authority allows, and what it still denies

- Allowed: accepting your own held candidate in your own person scope (the owner's acceptance, ADR 0049), through a confirm token whose plan names the hold's rule and reason.
- Allowed, as the user's act on a plan (card TW62): confirming a guess, withdrawing an opt-out or marking one seen, releasing a withhold or resuming, answering or declining a question asked of the user, importing or staging their own words as theirs, making a key of theirs, and a declaration or withhold beyond your 30-day bound. Each is refused with no plan (`engram/delegated/plan`) or a plan that no longer names what it would change (`engram/delegated/stale`): ask for a fresh plan. Each is recorded as yours for them and a notice to them until seen.
- Denied: an episodic candidate's acceptance (it needs corroboration), a procedure's (it needs its replay validation), and a guard-held item's while it carries a live grant (it needs a second reviewer).
- Denied until accepted: a grant on a candidate in your own person scope (`engram/grant/candidate`). A grant lets another person read the item: ask the user first, and only when the user asks for both, check its content, accept it, then grant it.
- Denied: accepting your own candidate while it carries a live grant (`engram/promote/owner-grants`). Remove its grants, accept it, then grant again, each when the user asks for it.
- Denied when the policy sets `procedures.person_content`: admitting a procedure that holds one of its person scope's own items (`engram/promote/person-content`), even when its replay passes. It stays a candidate, unchanged. Never reword, split or paraphrase it to get under the threshold. Tell the user the reason; whether to edit the procedure to remove what it carries is the user's decision, and an edited procedure is replayed again before it is presented. `memory_procedure_check` says so first: its `admission` names the rule that holds it (the example below).
- Denied: reviewing your own write, or one whose owner you act as, in a shared scope where the review rules ask for someone else (ADR 0026).
- Denied: a write past a budget or ceiling, or of a class or source the policy does not admit there.
- Denied: an item or a grant that names someone by a broken character, or content nested more than 64 levels deep (`engram/write/text`). The reason names the field. Take the id again from the tool that gave it, or flatten the content; never guess the missing character.
- Denied when the policy turns `protect_trusted` on: a model-sourced write that would change or evict a more trusted active item, or change one held for review. Without it, sources are not ranked at write, and recall ranks by relevance, confidence and recency.

## Records the store holds and memory does not

When `memory_read` or `memory_get` ends with `engram: 2 records of the memory store were refused when last judged`, what those files say now is in no answer. Memory holds an earlier version of each, or none, and each is judged again only once its content changes, a changed policy notwithstanding. You see the line only when the store is yours or your user's. Tell the user, with the rule. `memory_events` with an `item_id` from the line gives the reason. Mending the file is the user's act: never edit the store or store its words again with `memory_write` to get past the rule.

## A procedure that holds your own content

Under `procedures.person_content`, the check reports the hold before you present anything for admission: `admission.held_for` names `engram/promote/person-content` though the replay passes. The admission is then the plane's deny, final for this session.

<!-- engram-call policy: {"procedures": {"person_content": {"threshold": 0.5}}} -->
<!-- engram-call facts: [{"facet": "preferences", "key": "deploys", "value": "deploy the billing service only after the Tuesday standup"}] -->
<!-- engram-call procedure: {"body": "# Deploy billing\n\nUse when shipping billing.\n\n## Steps\n\n1. Deploy the billing service only after the Tuesday standup.\n2. Watch the error rate.\n", "tools": []} -->

```engram-call
tool: memory_procedure_check
args: {"item_id": "$procedure", "replay": "$replay"}
expect: plan
save: token=confirm
```

```engram-call
tool: memory_procedure_check
args: {"item_id": "$procedure", "replay": "$replay", "confirm": "$token"}
expect: ok
save: held=admission.held_for
```

```engram-call
tool: memory_procedure_admit
args: {"item_id": "$procedure", "to": "person:dana", "replay": "$replay"}
expect: plan
save: admit=confirm
```

```engram-call
tool: memory_procedure_admit
args: {"item_id": "$procedure", "to": "person:dana", "replay": "$replay", "confirm": "$admit"}
expect: deny
```
