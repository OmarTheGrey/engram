---
date: 2026-12-02
author: claude-agent
type: failure
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/scripts/tui-video.ts
supersedes: none
---

**What.** The first recordings failed three ways.

**Why.** Each was found by running the script twice and by rendering frames in Chromium for a look.

**Result.** Two runs differed in 177 characters, all inside log verify's digests, which led to decision `digest-stand-ins`. The CSS rule `text{font:...;fill:...}` overrode every run's fill and weight attributes, because CSS beats presentation attributes. That left inverse rows as blank bars, so the style now sets only family and size. Rows were also drawn with no left margin. Separately, Esc from a form that was filled and run raises "Leave this form?", so the script answers y.

**Consequence.** Fixed before the first commit of the recording.
