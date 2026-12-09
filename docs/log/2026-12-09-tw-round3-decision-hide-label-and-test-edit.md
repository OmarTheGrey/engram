---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW-ROUND3
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-09-tw19-decision-hide-label-tool.md
  - docs/log/2026-12-09-tw62-change-review-fix-pass.md
  - docs/decisions/0070-the-voice-profile.md
supersedes: none
---

**What.** Two smaller choices of the round, each the lead's to overturn. Hiding a draft's AI label (`twin_voice_hide_label`, card TW19) is open to an agent under delegated authority only accountably, on a confirm token, attested delegated and left as a notice to the person, and never to a model-sourced act. Card TW62's builder edited its own acceptance test so that a notice the agent marked seen stays listed, and the edit was accepted.

**Why.** The first follows the lead's rule of 2026-12-09 and the label's purpose (ADR 0063, decision 9). The second: AGENTS.md says not to modify the acceptance test, but the card and its test were written in this round, and the review asked for the behaviour (finding 3).

**Result.** The review of card TW19 had found the label hidden for model and delegate keys alike; its fix pass closed that.

**Consequence.** None beyond the record.
