---
id: repo-employee001
title: Employee001, self-hosted AI twins of real employees with consent, approvals, a hash-chained audit log and a handover interview
authors: Dolev Hayut
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, governance, typescript, provenance]
engram: [twin, govern, plane]
code: https://github.com/dolevhayut/Employee001
sources_read: [gh api repos/dolevhayut/Employee001 (metadata, LICENSE, README, tree), src/lib/self-interview.ts]
---

## Claim
An employee twin can be built from the person's own account of their work as nine plain Markdown files plus per-twin memory, asked by colleagues and by their agents over MCP, and kept in bounds by consent, an approval queue and an audit log, without fine-tuning.

## Method
Each twin is nine files: CONTEXT, EXPERTISE, PROJECTS, PEOPLE, DECISIONS, PREFERENCES, TONE, BOUNDARIES, EMPLOYMENT. They are written by a builder from either the employee's own text or an "Interview me" of about eight questions (`src/lib/self-interview.ts`: one question under 30 words at a time over six topics, one being "the questions people ask them most, with their usual answer"), plus documents; or, after an invited colleague consents and connects their own tools through Composio with a 30 to 360 day lookback, a read-only builder reads that history. Colleagues "Ask" one twin, "Ask the company" (routed to one to three twins, each claim cited), or hold a "Team Meeting" of twins. Write actions wait in an approval queue that expires as a deny; deletes and payments are always blocked; every tool call is appended to a SHA-256 hash-chained `audit.jsonl`. Peers can read each other's profile files, while memory and chats stay private per twin. "Relay" interviews a leaver and, with consent, keeps a read-only "Former <role>" twin answering from the profile and approved handover notes. Messages a twin sends start with "AI twin of <name>:". The MCP server offers `list_twins`, `get_twin_profile`, `search_org_brain` and `ask_twin` (answer-only, rate and cost limited).

## Key numbers
- Builder budget: 120 turns and 5 dollars per colleague build (README).
- Approvals expire as a deny after 10 minutes in chat and 6 hours in background work (README).
- 14 generic marketplace role agents (README).
- 15 stars, created 2026-05-13, last push 2026-11-30, MIT (gh api, 2026-12-05).
- Fidelity or usefulness evaluation: none stated in the sources read.

## What Engram borrows
The facet vocabulary (the nine names) for twin profile items, the interview loop's shape for building a twin from the employee's own answers, the Relay handover interview as the way role knowledge is written into the role scope at offboarding, and the "AI twin of <name>" disclosure prefix (docs/research/twin/03-open-source.md, TWOS-1, TWOS-2, TWOS-4). Port mode for the interview text under MIT with a notice; names and contracts as ideas.

## What Engram does differently
Employee001's boundary is the folder: every peer reads every profile file, and the model is trusted to stay within its prompt. Engram checks each read against item-level, class-scoped, expiring grants and logs a reason for every decision; consent opt-outs act at the write gate; erasure is crypto-shredded with a signed receipt.

## Risk to our claims
Employee001 already delivers the lead's employee-twin story end to end with a consent step, a hash chain and an MCP server, in TypeScript, under MIT. If reviewers see it, Engram's twin must show what item-level governance adds (a grant that narrows a colleague's view, an explained denial, a provable erasure), or it will look like a slower copy.

## Open question
Does a colleague's question usually need one facet (expertise) or several (decisions plus people), and so how fine must facet grants be to matter?

## Notes
Runs twins on the Claude Agent SDK with Claude subscriptions, API keys, Bedrock, Vertex AI, Foundry or a local model; default model names in its README. Hard-disallows Bash and worktree tools through `disallowedTools` and a PreToolUse hook. Its README compares itself with Paperclip, Cabinet, Distilly, GBrain and openbot on whether the modelled person consents. Licence MIT at commit afe39b3f. The npm version (0.10.0) and test coverage were read from the README and file names only.
