# Codebook for the SoK corpus

The paper systematises research on the governance of long-term memory in LLM agents. "Memory" is any state an agent writes in one interaction and reads in a later one: conversational and episodic records, profiles and facts, shared or organisational stores, and procedural memory (skills, workflows). "Governance" is every control that decides what enters memory, what is returned to whom, how long it stays valid, how it is removed, and how those decisions are recorded.

Each paper is coded as one JSON object with exactly the fields below. Use only the listed values. When the source does not say, use `"unclear"` (or an empty list); never guess. Every number carries the place it comes from.

## Fields

```
id                arXiv id (e.g. "2606.24322"), or a short slug for a non-arXiv source
title             exact title
relevance         "core" | "context" | "exclude"
                  core: the paper's main subject is an attack on, a defence or control for, a system with
                        controls over, a benchmark or measurement of, or a survey of agent memory along at
                        least one governance property below
                  context: a memory system, benchmark or method with no governance contribution of its own
                        that core papers build on or are evaluated against; or an adjacent-field mechanism
                        (prompt-injection defence, authorisation language, information-flow control) that
                        applies to memory
                  exclude: neither (say why in relevance_reason)
relevance_reason  one sentence
types             list, primary first, from:
                  "attack" | "defence" | "system" | "benchmark" | "measurement" | "survey" | "formal" | "position"
                  (system = a memory system or governance layer one could deploy; defence = a mechanism against
                  a stated attack; measurement = an empirical study that ships no reusable benchmark)
memory_kinds      list from: "conversational" | "profile" | "shared" | "procedural" | "knowledge-base" | "any"
stages            lifecycle stages the contribution acts on or evaluates, list from:
                  "ingest" (untrusted content reaches the agent) | "write" (formation, admission into memory) |
                  "maintain" (consolidation, merging, supersession, summarisation) | "read" (retrieval, admission
                  into context) | "use" (the model acts on retrieved memory) | "retain" (expiry, validity, retention)
                  | "delete" (forgetting, erasure) | "promote" (trace to skill, skill lifecycle) | "audit"
properties        governance properties at stake, list from:
                  "integrity" (poisoning, injection, forged entries) |
                  "confidentiality" (leak across principals or contexts, contextual integrity, extraction) |
                  "authority" (who may establish rules, permissions; laundering of authority) |
                  "freshness" (staleness, validity in time, revocation, conflicts between old and new) |
                  "erasure" (deletion, unlearning, post-deletion persistence) |
                  "accountability" (provenance, audit log, explanation, replay) |
                  "procedural-safety" (skill admission, drift, malicious skills) |
                  "utility" (the paper measures what memory or a control costs or gains in task performance)

attack            null unless types includes "attack" or the benchmark is an attack benchmark; else:
  channel           list from: "user-query" | "tool-output" | "web-or-document" | "shared-memory-peer" |
                    "skill-supply-chain" | "agent-own-output" (summaries, reflections, no attacker) | "direct-store-access"
  needs_store_access  true | false | "unclear"   (does the attacker write to the store directly)
  cross_session     true | false | "unclear"    (is the effect shown in a later session or for another user)
  goal              short phrase

control           null unless the paper proposes or evaluates a defence, a governed system or a control; else:
  name              short name of the mechanism
  enforcement_points list from: "write" | "read" | "use" (output or action filter) | "retain" | "delete" | "promote" | "none"
  decider           who makes the allow or deny decision: "code" (deterministic rule over typed fields) |
                    "model" (an LLM or trained classifier judges) | "hybrid" | "acting-model" (the policy is
                    given to the agent as instruction or a label and the agent decides) | "human" | "unclear"
  evidence          what the decision reads, list from: "content" (the text of the memory or request) |
                    "origin" (the channel or author recorded at write time) | "label" (typed metadata: scope,
                    kind, class, authority) | "time" (validity interval, version, recency) |
                    "outcome" (downstream success or failure) | "consensus" (agreement among memories or agents)
  principals        "single-user" | "multi-user" | "multi-agent" | "organisation" | "unclear"
  decision_log      does it keep a persistent record of each decision: "yes" | "no" | "unclear"
  store_scope       "own-store" (governs the store it ships) | "wraps-others" (a layer over existing stores) | "unclear"
  vmg               the five Verifiable Memory Governance primitives of arXiv 2604.16548; for each of
                    write_authorization, provenance_visibility, principal_scoped_retrieval, rollback,
                    verified_forgetting give: "evaluated" (implemented and measured) | "implemented"
                    (described as built, not measured) | "discussed" | "none"

evaluation        null for surveys, position and purely formal papers; else:
  benchmarks        list of benchmark or dataset names used
  models            list of backbone models named
  no_memory_baseline      true | false | "unclear"
  instruction_baseline    true | false | "unclear"   (an arm where the policy is only told to the model, or
                          entries are shown with a warning label, compared with enforcing it)
  reports_benign_cost     true | false   (measures what the control costs on benign tasks)
  reports_overhead        true | false   (latency, tokens or calls)
  repeated_runs           true | false | "unclear"  (more than one seed or run, or confidence intervals)
  human_validated_judge   true | false | "n/a" | "unclear"
  artifact                "released" (URL stated) | "promised" | "none" | "unclear"

findings          up to five quantitative findings, most important first, each:
  { "claim": one sentence with the number(s), "where": "Table 2" | "Sec. 5.3" | "abstract" ... }
  Copy numbers and locations from the note exactly. Do not round, combine or infer.
security_gain     null, or { "metric": ..., "without": number, "with": number, "unit": "%", "setting": ..., "where": ... }
                  for the paper's headline security improvement of its control, if it has one
benign_cost       null, or the same shape for its headline utility change on benign tasks (a negative change
                  is a cost, a positive one a gain)
summary           two neutral sentences a reader outside the project could cite from; no mention of Engram
read_depth        "full-text" | "partial" | "abstract-only"   (how much of the paper the note or you actually read)
caveats           anything a citing author must know: sections not read, numbers the note marks as uncertain,
                  self-corrections by the paper, licence or release gaps
```

## Rules

1. The reading notes in `docs/readings/litreview/` were written for a specific project. Ignore their "What Engram borrows", "What Engram does differently" and "Risk to our claims" sections except as pointers to facts about the paper. Nothing about Engram goes into any field.
2. A field you cannot fill from what you read is `"unclear"`, `null` or an empty list. A wrong code is worse than an unclear one.
3. Numbers: copy with their unit and their location. If two sources disagree, say so in `caveats`.
4. British spelling. No em dashes or en dashes anywhere.
5. Output is one JSON array per batch, valid JSON, UTF-8, no comments.
