---
id: repo-work-trace-export-formats
title: "Where a person's work traces live and how they export: Claude Code transcripts, Codex threads, Slack exports, Teams export APIs, Gmail Takeout"
authors: Anthropic; OpenAI; Slack; Microsoft; Google (via secondary sources)
venue: vendor documentation, read 2026-12-05
year: 2026
tier: new
topics: [twin, ingestion, import, provenance]
engram: [twin, distill, plane]
code: none found
sources_read: [https://code.claude.com/docs/en/claude-directory, gh api repos/openai/codex/contents/sdk/typescript/README.md, https://slack.com/help/articles/220556107-How-to-read-Slack-data-exports, https://learn.microsoft.com/en-us/microsoftteams/export-teams-content, https://help.openai.com/en/articles/7260999 (search summary), https://support.claude.com/en/articles/9450526 (search summary), search summaries on Gmail Takeout]
---

## Claim
The richest record of a knowledge worker's own words is already on their machine (agent transcripts) or one export away (Slack, Gmail Takeout, ChatGPT and Claude exports); only Teams is reachable solely through a tenant administrator's export API.

## Method
Read Anthropic's `.claude` directory page in full, the Codex SDK README passage on sessions, Slack's export help page and Microsoft's Teams export page; the ChatGPT, Claude and Gmail export facts are from search summaries.

## Key numbers
- Claude Code: `projects/<project>/<session>.jsonl` holds "messages, tool calls, and tool results, plus the system prompt, tool definitions, and parameters"; deleted after `cleanupPeriodDays`, "The default is 30 days and the minimum is 1"; "Transcripts and history are not encrypted at rest"; a credential a tool reads "is written to" the transcript; `history.jsonl` keeps typed prompts until deleted.
- Codex: "Threads are persisted in `~/.codex/sessions`" (SDK README); the dated rollout layout is third-party only.
- Slack: one folder per conversation, one JSON file per day; `channels.json`, `groups.json`, `dms.json`, `mpims.json`, `users.json`; files appear as links, not content.
- Teams: `users/{id}/chats/getAllMessages`, `teams/{id}/channels/getAllMessages`, transcripts as VTT; protected APIs with application permissions such as `Chat.Read.All` that "Only an administrator can approve" (section "Prerequisites to access Teams Export APIs"); messages deleted by users "can be accessed using export APIs up to 21 days from the time of deletion" (section "What's supported by the Teams Export APIs?", bullet "User Deleted Messages").
- ChatGPT: ZIP with `conversations.json` or numbered files and an `index.html` viewer; no self-serve export in Business and Enterprise workspaces (search summary).

## What Engram borrows
The reader list and keep-or-drop rules of `docs/research/twin/06-ingestion-and-interop.md` (F2, F3, TW-ING-2): keep the person's own prompts and messages verbatim at `import`, keep agent replies only as `model`, drop tool results, system prompts and file contents, run the secret guard on every row, and record each source's hash because transcripts are swept.

## What Engram does differently
Vendors export everything; Engram stages only what the person wrote, as candidates the person reviews, under the write gate.

## Risk to our claims
Every format is undocumented beyond the pages above and can change; readers must be versioned and fail closed. Real exports hold personal data, so fixtures stay synthetic (AGENTS.md rule 12).

## Open question
Should `engram ingest` warn when a transcript is close to its sweep date, since the source then disappears and `source-changed` can never re-check it?

## Notes
Complements `repo-chatgpt-claude-memory-formats` (ChatGPT's `mapping` tree) and `claude-code-auto-memory` (the memory folder, which the files adapter already adopts).
