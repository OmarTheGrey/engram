// What a right answer is, for each entry that is asked and answered in words
// or data (card GV59a). Each was run once on the prepared world, read, and
// written here as the least a right answer holds: what it says, how many
// there are, which events the log gains. One that is empty says why that is
// what it is asked for. The entries whose rightness a rule gives (a key that
// redraws, a page, a target's exit code) have theirs in ../inventory.ts.
import type { Answer } from "../entry.ts";

export const ANSWERS: Readonly<Record<string, Answer>> = {
  "cli/read": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/read#everything": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/read#purpose": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/read#server": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/read#letta": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/read#mcp-memory": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/read --item": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/guard": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/guard#store": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/guard#audience": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/guard#otlp": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/guard#candidates": {
    says: "2 items returned",
    appends: {
      read: 1,
    },
  },
  "cli/guard#server": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/guard#deadline": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/guard#batch": {
    says: "[1-9]\\d* items? returned",
    appends: {
      read: 1,
    },
  },
  "cli/guard stats": {
    says: "guards: \\d+",
  },
  "cli/guard stats#slo": {
    says: "guards: \\d+",
  },
  "cli/write": {
    appends: {
      write: 1,
    },
  },
  "cli/write#server": {
    appends: {
      write: 1,
    },
  },
  "cli/write#export": {
    appends: {
      write: 1,
    },
  },
  "cli/write#letta": {
    appends: {
      write: 1,
    },
  },
  "cli/write#mcp-memory": {
    appends: {
      write: 1,
    },
  },
  "cli/write#fact": {
    appends: {
      write: 1,
    },
  },
  "cli/check": {
    says: "^check a write[\\s\\S]*\\nallow: ",
  },
  "cli/promote": {
    appends: {
      promote: 1,
    },
  },
  "cli/supersede": {
    says: "supersedes it from",
  },
  "cli/supersede#accept": {
    appends: {
      write: 1,
    },
  },
  "cli/grants": {
    appends: {
      update: 1,
    },
  },
  "cli/grants --facet": {
    says: "will change 1 fact",
  },
  "cli/grants --facet#confirm": {
    appends: {
      update: 1,
    },
  },
  "cli/review list": {
    says: "[1-9]\\d* pending",
  },
  "cli/review list#batch": {
    says: "[1-9]\\d* pending requests",
  },
  "cli/review approve": {
    appends: {
      promote: 1,
    },
  },
  "cli/review approve#batch": {
    appends: {
      promote: 13,
    },
  },
  "cli/review reject": {
    appends: {
      retire: 1,
    },
  },
  "cli/review answer": {
    appends: {
      retire: 1,
      write: 1,
    },
  },
  "cli/explain": {
    says: "[1-9]\\d* explanation",
  },
  "cli/explain --absent": {
    says: "absent at the match stage",
  },
  "cli/explain --absent#guard": {
    says: "absent at the match stage",
  },
  "cli/events": {
    says: "may see: [1-9]\\d* events",
  },
  "cli/events#attestations": {
    says: "whose act: ",
  },
  "cli/events#after": {
    says: "after seq 5: [1-9]\\d* events",
  },
  "cli/consent list": {
    says: "[1-9]\\d* declared opt-outs",
  },
  "cli/consent declare": {
    appends: {
      gate: 1,
    },
  },
  "cli/consent withdraw": {
    appends: {
      gate: 1,
    },
  },
  "cli/consent seen": {
    appends: {
      gate: 1,
    },
  },
  "cli/withhold list": {
    says: "[1-9]\\d* withhold",
  },
  "cli/withhold set": {
    appends: {
      gate: 1,
    },
  },
  "cli/withhold release": {
    appends: {
      gate: 1,
    },
  },
  "cli/pause": {
    appends: {
      gate: 1,
    },
  },
  "cli/resume": {
    appends: {
      gate: 1,
    },
  },
  "cli/notices list": {
    says: "[1-9]\\d* acts? your agent made",
  },
  "cli/notices seen": {
    appends: {
      gate: 1,
    },
  },
  "cli/retain": {
    says: "allow, \\d+ expired",
  },
  "cli/lint": {
    appends: {
      lint: 1,
    },
  },
  "cli/simulate": {
    says: "[1-9]\\d* steps",
  },
  "cli/policy": {
    says: "^# perf\\.world v1",
  },
  "cli/policy test": {
    says: "(\\d+) of \\1 cases passed",
  },
  "cli/policy diff": {
    says: "[1-9]\\d* changes",
  },
  "cli/policy history": {
    says: "[1-9]\\d* changes?, shown to",
  },
  "cli/export": {
    says: "exported [1-9]\\d* items",
    appends: {
      read: 1,
    },
  },
  "cli/export#portable": {
    says: "exported [1-9]\\d* items",
    appends: {
      read: 1,
    },
  },
  "cli/export#encrypted": {
    says: "encrypted with a passphrase",
    appends: {
      read: 1,
    },
  },
  "cli/export#recipient": {
    says: "encrypted to 1 recipient",
    appends: {
      read: 1,
    },
  },
  "cli/export --subject": {
    says: "subject access export for person:dana",
    appends: {
      read: 1,
    },
  },
  "cli/import": {
    says: "[1-9]\\d* allowed, 0 denied",
    appends: {
      write: 2,
    },
  },
  "cli/import#claude": {
    says: "[1-9]\\d* allowed, 0 denied",
    appends: {
      write: 7,
    },
  },
  "cli/erase": {
    says: "[1-9]\\d* items? erased",
    appends: {
      retire: 4,
    },
  },
  "cli/erase#reclaim": {
    says: "[1-9]\\d* items? erased",
    appends: {
      retire: 4,
    },
  },
  "cli/who-can-read": {
    says: "every member of person:dana",
  },
  "cli/who-can-read#scope": {
    says: "every member of team:x",
  },
  "cli/scopes": {
    says: "[1-9]\\d* scopes",
    appends: {
      read: 1,
    },
  },
  "cli/twin profile": {
    says: "[1-9]\\d* facts?",
    appends: {
      read: 1,
    },
  },
  "cli/twin confirm": {
    appends: {
      write: 2,
    },
  },
  "cli/twin confirm#check": {
    says: "check: allow",
  },
  "cli/twin voice": {
    appends: {
      write: 2,
    },
  },
  "cli/twin voice#show": {
    says: "confirmed active",
    appends: {
      read: 1,
    },
  },
  "cli/twin voice#lock": {
    appends: {
      gate: 1,
    },
  },
  "cli/twin voice#unlock": {
    appends: {
      gate: 1,
    },
  },
  "cli/twin voice#seen": {
    appends: {
      gate: 1,
    },
  },
  "cli/twin voice#prompt": {
    says: "the drafting prompt",
    appends: {
      read: 1,
    },
  },
  "cli/twin voice#label": {
    says: "style match",
    appends: {
      read: 1,
    },
  },
  "cli/twin ask": {
    says: "[1-9]\\d* items? of evidence",
    appends: {
      read: 1,
    },
  },
  "cli/twin disclosures": {
    says: "[1-9]\\d* asks of your twin",
  },
  "cli/twin answer": {
    says: "[1-9]\\d* items? still standing",
  },
  "cli/twin answer#waiting": {
    says: "[1-9]\\d* asks of",
  },
  "cli/twin answer#reply": {
    appends: {
      write: 1,
    },
  },
  "cli/twin ask-person": {
    appends: {
      write: 1,
    },
  },
  "cli/twin asks": {
    says: "directly: [1-9]\\d*",
  },
  "cli/twin interview": {
    appends: {
      read: 1,
      write: 1,
    },
  },
  "cli/twin interview#list": {
    says: "of 13 answered",
    appends: {
      read: 1,
    },
  },
  "cli/twin interview#dry-run": {
    says: "13 questions",
  },
  "cli/twin interview#typed": {
    appends: {
      read: 2,
      write: 1,
    },
  },
  "cli/twin hold list": {
    says: "[1-9]\\d* mark",
  },
  "cli/twin hold mark": {
    appends: {
      gate: 1,
    },
  },
  "cli/twin hold unmark": {
    appends: {
      gate: 1,
    },
  },
  "cli/twin held list": {
    says: "[1-9]\\d* pending",
  },
  "cli/twin held release": {
    appends: {
      write: 1,
    },
  },
  "cli/twin held edit": {
    appends: {
      write: 1,
    },
  },
  "cli/twin held decline": {
    appends: {
      retire: 1,
    },
  },
  "cli/twin delivered": {
    says: "[1-9]\\d* answer",
  },
  "cli/mcp install": {
    says: "server entry: .* created",
  },
  "cli/mcp install#codex": {
    says: "nothing was written \\(codex\\)",
  },
  "cli/mcp install#cursor": {
    says: "nothing was written \\(cursor\\)",
  },
  "cli/mcp install#vscode": {
    says: "nothing was written \\(vscode\\)",
  },
  "cli/mcp install#gemini": {
    says: "nothing was written \\(gemini\\)",
  },
  "cli/mcp install#devin": {
    says: "nothing was written \\(devin\\)",
  },
  "cli/mcp install#opencode": {
    says: "nothing was written \\(opencode\\)",
  },
  "cli/mcp install#claude-desktop": {
    says: "nothing was written \\(claude-desktop\\)",
  },
  "cli/mcp install#generic": {
    says: "nothing was written \\(generic\\)",
  },
  "cli/hook install": {
    says: "installed: .* created",
  },
  "cli/hook install#codex": {
    says: "installed: .* created",
  },
  "cli/key create": {
    says: "the key is shown once",
  },
  "cli/key list": {
    says: "active",
  },
  "cli/key revoke": {
    says: "revoked at",
  },
  "cli/operator-key create": {
    says: "written to",
  },
  "cli/operator-key rotate": {
    says: "[1-9]\\d* data keys? and",
    appends: {
      retire: 1,
    },
  },
  "cli/doctor": {
    says: "ok +digest key",
  },
  "cli/doctor#serve": {
    says: "ok +digest key",
  },
  "cli/doctor#gateway": {
    says: "ok +digest key",
  },
  "cli/discover": {
    says: "[1-9]\\d* harness memory files outside",
  },
  "cli/ingest scan": {
    says: "[1-9]\\d* source files read",
  },
  "cli/ingest stage": {
    appends: {
      write: 3,
    },
  },
  "cli/ingest stage#dry-run": {
    says: "[1-9]\\d* prompts would be staged",
  },
  "cli/log verify": {
    says: "ok +links",
  },
  "cli/log verify#signed": {
    says: "log verify: OK",
  },
  "cli/log verify#projection": {
    says: "--projection: OK",
  },
  "cli/log checkpoint": {
    says: "checkpoint \\d+ of",
  },
  "cli/log rollup": {
    says: "[1-9]\\d* read events",
  },
  "cli/log seal": {
    says: "sealed|segment 1 of",
  },
  "cli/log rebuild": {
    says: "rebuilt in place from every event",
  },
  "cli/log rebuild#full": {
    says: "rebuilt in place from every event",
  },
  "cli/log rebuild#fast": {
    says: "rebuilt in place from every event",
  },
  "cli/audit export": {
    says: "written to .*, signed",
  },
  "cli/audit verify": {
    says: "audit verify: OK",
  },
  "cli/audit ropa": {
    says: "record of processing under",
  },
  "cli/verify-receipt": {
    says: "verify-receipt: valid",
  },
  "cli/consent (alias)": {
    says: "[1-9]\\d* declared opt-outs",
  },
  "cli/withhold (alias)": {
    says: "[1-9]\\d* withhold",
  },
  "cli/notices (alias)": {
    says: "[1-9]\\d* acts? your agent made",
  },
  "cli/twin hold (alias)": {
    says: "[1-9]\\d* mark",
  },
  "cli/twin held (alias)": {
    says: "[1-9]\\d* pending",
  },
  "cli/(no command)": {
    says: "usage: engram",
  },
  "cli/--help": {
    says: "commands:",
  },
  "cli/-h": {
    says: "commands:",
  },
  "cli/help": {
    says: "commands:",
  },
  "cli/help <command>": {
    says: "engram guard",
  },
  "cli/<command> --help": {
    says: "engram mcp",
  },
  "cli/<command> -h": {
    says: "engram guard",
  },
  "cli/(unknown command)": {
    says: 'did you mean "read"',
  },
  "cli/(unknown flag)": {
    says: "did you mean --policy",
  },
  "hook/claude-code": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/claude-code#long": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/claude-code#powershell": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/claude-code#read": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/claude-code#edit": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/claude-code#write": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/claude-code#own-tool": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/claude-code#blocked": {
    says: '"permissionDecision":"deny"',
    appends: {
      bypass_blocked: 1,
    },
  },
  "hook/claude-code#blocked-write": {
    says: '"permissionDecision":"deny"',
    appends: {
      bypass_blocked: 1,
    },
  },
  "hook/codex": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/codex#powershell": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/codex#patch": {
    empty: "the call goes on: the hook says nothing and exits 0",
  },
  "hook/codex#blocked": {
    says: '"permissionDecision":"deny"',
    appends: {
      bypass_blocked: 1,
    },
  },
  "hook/codex#blocked-patch": {
    says: '"permissionDecision":"deny"',
    appends: {
      bypass_blocked: 1,
    },
  },
  "hook/decide": {
    // GOES_ON (packages/cli/src/hook-guard.ts): to the process that watches it silence is no answer.
    says: "^\\u0003\\s*$",
  },
  "hook/decide#blocked": {
    says: '"permissionDecision":"deny"',
    appends: {
      bypass_blocked: 1,
    },
  },
  "hook/late": {
    appends: {
      bypass_blocked: 1,
    },
  },
  "http/POST /items": {
    appends: {
      write: 1,
    },
  },
  "http/POST /items/check": {
    says: '^\\{"decision":"allow"',
  },
  "http/POST /read": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /read#everything": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /read/{itemId}": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#deadline": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#audience": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#batch": {
    counts: ["items", 1],
    appends: {
      read: 8,
    },
  },
  "http/POST /guard#key-first": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#key": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#jwt": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#store": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#noninterference": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#export": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#candidates": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard#purpose": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard/stats": {
    says: '"guards":\\d+',
  },
  "http/POST /guard/view-as": {
    counts: ["rows", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /guard/withheld": {
    says: '"minimum":5',
    counts: ["purposes", 1],
  },
  "http/POST /scopes": {
    counts: ["scopes", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /explain/{readId}": {
    counts: ["explanations", 1],
  },
  "http/POST /explain-absent": {
    says: '"stage":"match"',
  },
  "http/POST /promote": {
    appends: {
      promote: 1,
    },
  },
  "http/POST /approvals": {
    counts: ["requests", 1],
  },
  "http/POST /approvals/batch": {
    counts: ["plan.will", 1],
  },
  "http/POST /approvals/batch#accept": {
    counts: ["plan.will", 1],
    appends: {
      promote: 13,
    },
  },
  "http/POST /approvals/approve": {
    appends: {
      promote: 1,
    },
  },
  "http/POST /approvals/refuse": {
    appends: {
      retire: 1,
    },
  },
  "http/POST /approvals/answer": {
    appends: {
      retire: 1,
      write: 1,
    },
  },
  "http/POST /procedures": {
    counts: ["procedures", 1],
  },
  "http/POST /procedures/check": {
    counts: ["tasks", 1],
  },
  "http/POST /procedures/admit": {
    appends: {
      promote: 1,
    },
  },
  "http/POST /grants": {
    appends: {
      update: 1,
    },
  },
  "http/POST /consent": {
    counts: ["declared", 1],
  },
  "http/POST /consent/declare": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /consent/withdraw": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /consent/seen": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /withhold": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /withhold/release": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /pause": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /resume": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /withholds": {
    counts: ["withholds", 1],
  },
  "http/POST /who-can-read/item": {
    counts: ["readers", 1],
  },
  "http/POST /who-can-read/scope": {
    counts: ["readers", 1],
  },
  "http/POST /retain": {
    says: '^\\{"decision":"allow"',
  },
  "http/POST /events": {
    counts: ["events", 1],
  },
  "http/POST /events#page": {
    counts: ["events", 1],
  },
  "http/POST /events#counts": {
    counts: ["counts.rows", 1],
  },
  "http/POST /events/attestations": {
    counts: ["attestations", 1],
  },
  "http/POST /diff": {
    counts: ["entries", 1],
  },
  "http/POST /export": {
    counts: ["rows", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /export/subject": {
    counts: ["bundle.rows", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /erase": {
    counts: ["report.erased.items", 1],
    appends: {
      retire: 4,
    },
  },
  "http/POST /audit/export": {
    counts: ["statement.subject", 1],
  },
  "http/POST /audit/export#step": {
    says: '"(?:progress|statement)":\\{',
  },
  "http/GET /policy": {
    counts: ["policy.write", 1],
  },
  "http/POST /policy/test": {
    counts: ["results", 1],
  },
  "http/POST /policy/diff": {
    counts: ["changes", 1],
  },
  "http/POST /policy/history": {
    counts: ["changes", 1],
  },
  "http/POST /lint": {
    counts: ["findings", 1],
    appends: {
      lint: 1,
    },
  },
  "http/POST /findings": {
    counts: ["findings", 1],
  },
  "http/POST /findings/resolve": {
    appends: {
      write: 1,
    },
  },
  "http/POST /knowledge/sources": {
    counts: ["sources", 1],
  },
  "http/POST /knowledge/lineage": {
    counts: ["hashes", 1],
  },
  "http/POST /knowledge/conflicts": {
    counts: ["conflicts", 1],
  },
  "http/POST /knowledge/conflicts/resolve": {
    appends: {
      write: 1,
    },
  },
  "http/POST /simulate": {
    counts: ["baseline.outcomes", 1],
  },
  "http/POST /distill": {
    says: '"code":"not_implemented"',
  },
  "http/POST /supersede": {
    counts: ["head.chain", 1],
  },
  "http/POST /twin/profile": {
    counts: ["profile.facets.expertise.confirmed", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /twin/ask": {
    counts: ["evidence.items", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /twin/answer/evidence": {
    counts: ["evidence.items", 1],
  },
  "http/POST /twin/answer": {
    counts: ["answer.citations", 1],
    appends: {
      write: 1,
    },
  },
  "http/POST /twin/hold/marks": {
    counts: ["marks", 1],
  },
  "http/POST /twin/hold/mark": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /twin/hold/unmark": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /twin/held": {
    counts: ["held", 1],
  },
  "http/POST /twin/held/release": {
    counts: ["delivered.citations", 1],
    appends: {
      write: 1,
    },
  },
  "http/POST /twin/held/edit": {
    counts: ["answer.citations", 1],
    appends: {
      write: 1,
    },
  },
  "http/POST /twin/delivered": {
    counts: ["deliveries", 1],
  },
  "http/POST /twin/disclosures": {
    counts: ["entries", 1],
  },
  "http/POST /twin/ask-person": {
    appends: {
      write: 1,
    },
  },
  "http/POST /twin/asks": {
    counts: ["asks", 1],
  },
  "http/POST /twin/interview": {
    counts: ["state.topics", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /twin/interview/answer": {
    counts: ["item.content.value", 1],
    appends: {
      read: 1,
      write: 1,
    },
  },
  "http/POST /twin/facts": {
    counts: ["open", 1],
    appends: {
      write: 1,
    },
  },
  "http/POST /twin/grants": {
    counts: ["plan.add", 1],
  },
  "http/POST /twin/grants#act": {
    counts: ["plan.add", 1],
    appends: {
      update: 1,
    },
  },
  "http/POST /twin/confirm": {
    appends: {
      write: 2,
    },
  },
  "http/POST /twin/confirm/check": {
    says: '^\\{"decision":"allow"',
  },
  "http/POST /twin/voice": {
    counts: ["voice.voice.habits", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /twin/voice/write": {
    counts: ["voice.habits", 1],
    appends: {
      write: 2,
    },
  },
  "http/POST /twin/voice/lock": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /twin/voice/seen": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /twin/voice/prompt": {
    says: '"answered":true',
    appends: {
      read: 1,
    },
  },
  "http/POST /twin/voice/label": {
    counts: ["answer.citations", 1],
    appends: {
      read: 1,
    },
  },
  "http/POST /twin/voice/label-hidden": {
    counts: ["answer.citations", 1],
    appends: {
      gate: 1,
      read: 1,
    },
  },
  "http/POST /acts/plan": {
    says: '"plan":"withdraw opt-out',
  },
  "http/POST /notices": {
    counts: ["notices", 1],
  },
  "http/POST /notices/seen": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /items/import": {
    appends: {
      write: 1,
    },
  },
  "http/POST /keys/record": {
    appends: {
      gate: 1,
    },
  },
  "http/POST /bypass": {
    appends: {
      bypass_blocked: 1,
    },
  },
  "http/GET /viewer": {
    says: '"id":"person:dana"',
  },
  "http/GET /health": {
    says: '"status":"ok"',
  },
  "http/serve get path": {
    says: '"bearer_methods_supported"',
  },
  'http/serve on ["GET", "HEAD"] "*"': {
    says: "^<!doctype html>|^<!DOCTYPE html>",
  },
  "http/serve notFound": {
    says: "no such route",
  },
  "http/gateway get HEALTH_PATH": {
    says: '"status":"ok"',
  },
  "http/gateway post CHAT_PATH": {
    says: "freeze",
    appends: {
      read: 1,
    },
  },
  "http/gateway post CHAT_PATH#whole": {
    counts: ["engram.citations", 1],
    appends: {
      read: 1,
    },
  },
  "http/gateway post CHAT_PATH#strict": {
    says: "freeze",
    appends: {
      read: 1,
    },
  },
  "http/gateway notFound": {
    says: "not_found",
  },
  "http/mcp all MCP_PATH": {
    says: '"serverInfo"',
  },
  "mcp/agent/memory_context": {
    counts: ["scopes", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/memory_read": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/memory_get": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/memory_check": {
    says: "would get allow",
  },
  "mcp/agent/memory_write": {
    appends: {
      write: 1,
    },
  },
  "mcp/agent/memory_explain": {
    counts: ["explanations", 1],
  },
  "mcp/agent/memory_why_not": {
    says: '"stage": ?"match"',
  },
  "mcp/agent/memory_guard": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/memory_guard_stats": {
    says: "[1-9]\\d* guards",
    appends: {
      read: 1,
    },
  },
  "mcp/agent/memory_view_as": {
    counts: ["rows", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/memory_withheld_counts": {
    says: "withheld recall under",
  },
  "mcp/agent/memory_supersede": {
    counts: ["head.chain", 1],
  },
  "mcp/agent/memory_simulate": {
    counts: ["baseline.outcomes", 2],
    appends: {
      read: 1,
      write: 1,
    },
  },
  "mcp/agent/memory_events": {
    counts: ["events", 1],
  },
  "mcp/agent/memory_who_can_read": {
    counts: ["readers", 1],
  },
  "mcp/agent/memory_diff": {
    counts: ["entries", 1],
  },
  "mcp/agent/memory_policy_history": {
    counts: ["changes", 1],
  },
  "mcp/agent/memory_export": {
    counts: ["rows", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/memory_approvals": {
    counts: ["requests", 1],
  },
  "mcp/agent/memory_approve": {
    appends: {
      promote: 1,
    },
  },
  "mcp/agent/memory_approve_batch": {
    counts: ["entries", 1],
    appends: {
      gate: 1,
      promote: 13,
    },
  },
  "mcp/agent/memory_reject": {
    appends: {
      retire: 1,
    },
  },
  "mcp/agent/memory_promote": {
    appends: {
      promote: 1,
    },
  },
  "mcp/agent/memory_grants": {
    appends: {
      update: 1,
    },
  },
  "mcp/agent/memory_retain": {
    says: '"decision": ?"allow"',
  },
  "mcp/agent/memory_lint": {
    counts: ["findings", 1],
    appends: {
      lint: 1,
    },
  },
  "mcp/agent/memory_findings": {
    counts: ["findings", 1],
  },
  "mcp/agent/memory_resolve_finding": {
    appends: {
      write: 1,
    },
  },
  "mcp/agent/memory_sources": {
    counts: ["sources", 1],
  },
  "mcp/agent/memory_lineage": {
    counts: ["hashes", 1],
  },
  "mcp/agent/memory_conflicts": {
    counts: ["conflicts", 1],
  },
  "mcp/agent/memory_resolve_conflict": {
    appends: {
      write: 1,
    },
  },
  "mcp/agent/memory_procedures": {
    counts: ["procedures", 1],
  },
  "mcp/agent/memory_procedure_check": {
    counts: ["tasks", 1],
  },
  "mcp/agent/memory_procedure_admit": {
    appends: {
      promote: 1,
    },
  },
  "mcp/agent/memory_distill": {
    says: "not implemented",
  },
  "mcp/agent/memory_policy": {
    counts: ["policy.write", 1],
  },
  "mcp/agent/memory_policy_test": {
    counts: ["results", 1],
  },
  "mcp/agent/memory_policy_diff": {
    counts: ["changes", 1],
  },
  "mcp/agent/twin_profile": {
    counts: ["facets.expertise", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/twin_ask": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/twin_disclosures": {
    counts: ["entries", 1],
  },
  "mcp/agent/twin_answer_evidence": {
    counts: ["items", 1],
  },
  "mcp/agent/twin_answer": {
    appends: {
      write: 1,
    },
  },
  "mcp/agent/twin_hold": {
    appends: {
      gate: 1,
    },
  },
  "mcp/agent/twin_held": {
    appends: {
      write: 1,
    },
  },
  "mcp/agent/twin_delivered": {
    empty:
      "no one has answered dana after a review; http/POST /twin/delivered has sam's, which holds one",
  },
  "mcp/agent/twin_ask_person": {
    appends: {
      write: 1,
    },
  },
  "mcp/agent/twin_interview": {
    counts: ["questions", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/twin_interview_answer": {
    appends: {
      read: 1,
      write: 1,
    },
  },
  "mcp/agent/twin_fact": {
    counts: ["open", 1],
    appends: {
      write: 1,
    },
  },
  "mcp/agent/twin_grant_facet": {
    counts: ["entries", 1],
    appends: {
      update: 1,
    },
  },
  "mcp/agent/twin_confirm": {
    appends: {
      write: 2,
    },
  },
  "mcp/agent/memory_consent": {
    counts: ["declared", 1],
  },
  "mcp/agent/memory_consent_declare": {
    appends: {
      gate: 1,
    },
  },
  "mcp/agent/memory_consent_withdraw": {
    appends: {
      gate: 1,
    },
  },
  "mcp/agent/twin_withholds": {
    counts: ["withholds", 1],
  },
  "mcp/agent/twin_withhold": {
    appends: {
      gate: 1,
    },
  },
  "mcp/agent/twin_voice": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/twin_voice_learn": {
    appends: {
      write: 1,
    },
  },
  "mcp/agent/twin_voice_lock": {
    appends: {
      gate: 1,
    },
  },
  "mcp/agent/twin_voice_seen": {
    appends: {
      gate: 1,
    },
  },
  "mcp/agent/twin_voice_confirm": {
    appends: {
      read: 3,
      write: 3,
    },
  },
  "mcp/agent/twin_voice_draft": {
    appends: {
      read: 1,
    },
  },
  "mcp/agent/twin_voice_label": {
    appends: {
      read: 1,
    },
  },
  "mcp/agent/twin_voice_hide_label": {
    appends: {
      gate: 1,
      read: 1,
    },
  },
  "mcp/agent/twin_notices": {
    counts: ["notices", 1],
  },
  "mcp/agent/memory_import": {
    counts: ["decisions", 1],
    appends: {
      write: 7,
    },
  },
  "mcp/agent/memory_export_subject": {
    says: "[1-9]\\d* items",
    appends: {
      read: 1,
    },
  },
  "mcp/agent/memory_erase": {
    counts: ["report.erased.items", 1],
    appends: {
      retire: 4,
    },
  },
  "mcp/agent/engram_audit_export": {
    says: "[1-9]\\d* events counted",
  },
  "mcp/agent/engram_ingest_scan": {
    says: "[1-9]\\d* source files read",
  },
  "mcp/agent/memory_ingest": {
    counts: ["decisions", 1],
    appends: {
      write: 5,
    },
  },
  "mcp/agent/engram_doctor": {
    says: "every check passed|warn",
  },
  "mcp/agent/engram_discover": {
    counts: ["projects", 1],
  },
  "mcp/agent/engram_key_create": {
    says: "the key is in",
  },
  "mcp/agent/engram_key_list": {
    counts: ["keys", 1],
  },
  "mcp/agent/engram_key_revoke": {
    says: "revoked at",
  },
  "mcp/agent/engram_operator_key_create": {
    says: "created",
  },
  "mcp/agent/engram_operator_key_rotate": {
    counts: ["data_keys", 1],
    appends: {
      retire: 1,
    },
  },
  "mcp/agent/engram_signing_key_create": {
    says: "private key in",
  },
  "mcp/agent/engram_log_verify": {
    says: "UNSIGNED",
  },
  "mcp/agent/engram_log_checkpoint": {
    says: "recorded",
  },
  "mcp/agent/engram_log_rollup": {
    counts: ["cuts", 1],
  },
  "mcp/agent/engram_log_seal": {
    counts: ["cuts", 1],
  },
  "mcp/agent/engram_log_rebuild": {
    says: "rebuilt",
  },
  "mcp/agent/engram_audit_verify": {
    says: 'audit_verify: OK|"verdict":"OK"',
  },
  "mcp/agent/engram_audit_ropa": {
    says: "printed",
  },
  "mcp/agent/engram_verify_receipt": {
    says: 'receipt: valid|"verdict":"valid"',
  },
  "mcp/agent/engram_hook_install": {
    says: "installed: .* created",
  },
  "mcp/agent/engram_gateway_probe": {
    counts: ["released", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/engram_install": {
    counts: ["changes", 1],
  },
  "mcp/c7/memory_write": {
    appends: {
      write: 1,
    },
  },
  "mcp/c7/memory_read": {
    says: "<engram:item",
    appends: {
      read: 1,
    },
  },
  "mcp/c7/memory_explain": {
    says: '"rank": 1',
  },
  "mcp/c7/memory_simulate": {
    says: '"step": 0',
    appends: {
      write: 1,
    },
  },
  "mcp/c7/memory_supersede": {
    says: '"proposals": \\[\\s*\\{',
  },
  "mcp/c7/memory_why_not": {
    says: '"stage": "match"',
  },
  "mcp/c7/memory_approvals": {
    says: '"requests": \\[\\s*\\{',
  },
  "mcp/c7/memory_approve": {
    says: "only a user-sourced actor can approve",
    appends: {
      promote: 1,
    },
  },
  "mcp/c7/memory_reject": {
    says: "only a user-sourced actor can approve",
    appends: {
      retire: 1,
    },
  },
  "mcp/agent/ping": {
    empty: "an empty result is a ping's whole answer",
  },
  "mcp/agent/initialize": {
    says: "Engram governs this memory",
  },
  "mcp/agent/tools/list": {
    counts: ["tools", 80],
  },
  "mcp/agent/resources/list": {
    counts: ["resources", 1],
  },
  "mcp/agent/resources/templates/list": {
    counts: ["resourceTemplates", 1],
  },
  "mcp/agent/prompts/list": {
    counts: ["prompts", 1],
  },
  "mcp/c7/ping": {
    empty: "an empty result is a ping's whole answer",
  },
  "mcp/c7/initialize": {
    says: '"name":"engram"',
  },
  "mcp/c7/tools/list": {
    counts: ["tools", 4],
  },
  "mcp/over a server/initialize": {
    says: "Engram governs this memory",
  },
  "mcp/over a server/tools/list": {
    counts: ["tools", 80],
  },
  "mcp/over a server/memory_read": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/over a server/memory_guard": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/over a server/memory_write": {
    appends: {
      write: 1,
    },
  },
  "mcp/http/initialize": {
    says: "Engram governs this memory",
  },
  "mcp/http/tools/list": {
    counts: ["tools", 80],
  },
  "mcp/http/memory_read": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/http/memory_guard": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/http/memory_write": {
    appends: {
      write: 1,
    },
  },
  "mcp/noninterference/memory_read": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/noninterference/memory_guard": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/resource context": {
    counts: ["contents", 1],
    appends: {
      read: 1,
    },
  },
  "mcp/agent/resource policy": {
    counts: ["contents", 1],
  },
  "mcp/agent/resource skill": {
    counts: ["contents", 1],
  },
  "mcp/agent/resource item": {
    says: "<engram:item",
    appends: {
      read: 1,
    },
  },
  "mcp/agent/resource skill-reference": {
    counts: ["contents", 1],
  },
  "mcp/agent/prompt engram_orient": {
    counts: ["messages", 1],
  },
  "mcp/agent/prompt engram_recall_before_acting": {
    counts: ["messages", 1],
  },
  "mcp/agent/prompt engram_remember": {
    counts: ["messages", 1],
  },
  "mcp/agent/prompt engram_correct_fact": {
    counts: ["messages", 1],
  },
  "mcp/agent/prompt engram_audit_item": {
    counts: ["messages", 1],
  },
  "mcp/agent/prompt engram_review_queue": {
    counts: ["messages", 1],
  },
  "mcp/agent/prompt engram_twin_answer": {
    counts: ["messages", 1],
  },
  "mcp/agent/prompt engram_twin_voice": {
    counts: ["messages", 1],
  },
  "mcp/agent/prompt engram_twin_draft": {
    counts: ["messages", 1],
  },
  "mcp/agent/prompt engram_twin_interview": {
    counts: ["messages", 1],
  },
  "pi/load": {
    counts: ["registered", 10],
  },
  "pi/memory_write": {
    appends: {
      write: 1,
    },
  },
  "pi/memory_read": {
    counts: ["details.items", 1],
    appends: {
      read: 1,
    },
  },
  "pi/memory_explain": {
    counts: ["details.explanations", 1],
  },
  "pi/memory_simulate": {
    counts: ["details.baseline.outcomes", 2],
  },
  "pi/twin_answer_evidence": {
    counts: ["details.item_ids", 1],
  },
  "pi/twin_answer": {
    counts: ["details.check.cited_item_ids", 1],
    appends: {
      write: 1,
    },
  },
  "pi/twin_voice_learn": {
    appends: {
      write: 1,
    },
  },
  "pi/twin_voice_draft": {
    appends: {
      read: 1,
    },
  },
  "pi/twin_voice_label": {
    appends: {
      read: 1,
    },
  },
  "pi/tool_call": {
    empty: "the call goes on",
  },
  "pi/tool_call#blocked": {
    says: '"block":true',
    appends: {
      bypass_blocked: 1,
    },
  },
  "pi/user_bash": {
    empty: "the command goes on",
  },
  "pi/before_agent_start": {
    counts: ["message.details.items", 1],
    appends: {
      read: 1,
    },
  },
  "pi/context": {
    counts: ["messages", 1],
  },
  "pi/session_before_compact": {
    says: "engram:memory omitted",
  },
  "pi/session_before_tree": {
    says: "engram:memory omitted",
  },
  "pi/session_shutdown": {
    empty: "it closes the workspace and answers nothing",
  },
  "pi/engram-interview": {
    appends: {
      read: 1,
    },
  },
  "pi/engram-voice": {
    appends: {
      read: 1,
    },
  },
  "pi/engram-full-check": {
    empty: "the example's store holds nothing the log does not, so the check records nothing",
  },
  "kit/recall": {
    counts: ["details.items", 1],
    appends: {
      read: 1,
    },
  },
  "kit/recall#guard": {
    counts: ["details.items", 1],
    appends: {
      read: 1,
    },
  },
  "kit/remember": {
    appends: {
      write: 1,
    },
  },
  "kit/ready": {
    empty: "it answers nothing when the credential is the kit's, and rejects when it is not",
  },
  "kit/check": {
    says: '"decision":"allow"',
  },
  "kit/explain": {
    counts: ["explanations", 1],
  },
  "kit/get": {
    appends: {
      read: 1,
    },
  },
  "kit/scopes": {
    counts: ["scopes", 1],
    appends: {
      read: 1,
    },
  },
  "ai-sdk/middleware.transformParams": {
    says: "<engram:item",
    appends: {
      read: 1,
    },
  },
  "ai-sdk/middleware.transformParams#read": {
    says: "<engram:item",
    appends: {
      read: 1,
    },
  },
  "ai-sdk/tools.remember": {
    appends: {
      write: 1,
    },
  },
  "ai-sdk/tools.recall": {
    says: "<engram:item",
    appends: {
      read: 1,
    },
  },
  "plane/write": {
    appends: {
      write: 1,
    },
  },
  "plane/checkWrite": {
    says: '"decision":"allow"',
  },
  "plane/read": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "plane/readById": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "plane/guard": {
    counts: ["items", 1],
    appends: {
      read: 1,
    },
  },
  "plane/viewAs": {
    counts: ["rows", 1],
    appends: {
      read: 1,
    },
  },
  "plane/listScopes": {
    counts: ["scopes", 1],
    appends: {
      read: 1,
    },
  },
  "plane/promote": {
    appends: {
      promote: 1,
    },
  },
  "plane/changeGrants": {
    appends: {
      update: 1,
    },
  },
  "plane/declareConsent": {
    appends: {
      gate: 1,
    },
  },
  "plane/confirm": {
    appends: {
      write: 2,
    },
  },
  "plane/checkConfirm": {
    says: '"decision":"allow"',
  },
  "plane/withdrawConsent": {
    appends: {
      gate: 1,
    },
  },
  "plane/consent": {
    counts: ["declared", 1],
  },
  "plane/seeConsent": {
    appends: {
      gate: 1,
    },
  },
  "plane/withhold": {
    appends: {
      gate: 1,
    },
  },
  "plane/release": {
    appends: {
      gate: 1,
    },
  },
  "plane/pause": {
    appends: {
      gate: 1,
    },
  },
  "plane/resume": {
    appends: {
      gate: 1,
    },
  },
  "plane/withholds": {
    counts: ["withholds", 1],
  },
  "plane/voiceLock": {
    says: '"locked":false',
  },
  "plane/lockVoice": {
    appends: {
      gate: 1,
    },
  },
  "plane/hideVoiceLabel": {
    appends: {
      gate: 1,
    },
  },
  "plane/voicePaths": {
    counts: ["", 1],
  },
  "plane/seeVoiceNotice": {
    appends: {
      gate: 1,
    },
  },
  "plane/planPersonAct": {
    says: "withdraw opt-out",
  },
  "plane/importAsPerson": {
    appends: {
      write: 1,
    },
  },
  "plane/recordKey": {
    appends: {
      gate: 1,
    },
  },
  "plane/notices": {
    counts: ["notices", 1],
  },
  "plane/seeNotice": {
    appends: {
      gate: 1,
    },
  },
  "plane/approvals": {
    counts: ["", 1],
  },
  "plane/refuse": {
    appends: {
      retire: 1,
    },
  },
  "plane/askPerson": {
    appends: {
      write: 1,
    },
  },
  "plane/answerAsk": {
    appends: {
      retire: 1,
      write: 1,
    },
  },
  "plane/asks": {
    counts: ["", 1],
  },
  "plane/expireRequests": {
    says: '"decision":"allow"',
  },
  "plane/revalidate": {
    appends: {
      retire: 1,
    },
  },
  "plane/retain": {
    says: '"decision":"allow"',
  },
  "plane/lint": {
    counts: ["findings", 1],
    appends: {
      lint: 1,
    },
  },
  "plane/simulate": {
    counts: ["baseline.outcomes", 1],
  },
  "plane/distill": {
    says: "not implemented",
  },
  "plane/recordBypass": {
    appends: {
      bypass_blocked: 1,
    },
  },
  "plane/explain": {
    counts: ["", 1],
  },
  "plane/explainAbsent": {
    says: '"stage":"match"',
  },
  "plane/export": {
    counts: ["rows", 1],
    appends: {
      read: 1,
    },
  },
  "plane/whoCanReadItem": {
    counts: ["readers", 1],
  },
  "plane/whoCanRead": {
    counts: ["readers", 1],
  },
  "plane/events": {
    counts: ["", 1],
  },
  "store/fake/write": {
    says: '"key":',
  },
  "store/fake/read": {
    says: '"content":',
  },
  "store/fake/delete": {
    empty: "a delete answers nothing",
  },
  "store/fake/deleteIf": {
    says: "deleted",
  },
  "store/fake/list": {
    counts: ["", 1],
  },
  "store/fake/search": {
    counts: ["", 1],
  },
  "store/fake/history": {
    counts: ["", 1],
  },
  "store/fake/survey": {
    counts: ["units", 1],
  },
  "store/fake/matches": {
    says: "true",
  },
  "store/files/write": {
    says: '"key":',
  },
  "store/files/read": {
    says: '"content":',
  },
  "store/files/delete": {
    empty: "a delete answers nothing",
  },
  "store/files/deleteIf": {
    says: "deleted",
  },
  "store/files/list": {
    counts: ["", 1],
  },
  "store/files/search": {
    counts: ["", 1],
  },
  "store/files/diagnostics": {
    empty: "the example's store has nothing wrong with it",
  },
  "store/files/matches": {
    says: "true",
  },
  "store/files/derivedFields": {
    empty: "the example's record has no field the store derived",
  },
  "store/sealed files/write": {
    says: '"key":',
  },
  "store/sealed files/read": {
    says: '"content":',
  },
  "store/sealed files/delete": {
    empty: "a delete answers nothing",
  },
  "store/sealed files/list": {
    counts: ["", 1],
  },
  "store/letta/write": {
    says: '"key":',
  },
  "store/letta/read": {
    says: '"content":',
  },
  "store/letta/delete": {
    empty: "a delete answers nothing",
  },
  "store/letta/deleteIf": {
    says: "deleted",
  },
  "store/letta/list": {
    counts: ["", 1],
  },
  "store/letta/matches": {
    says: "true",
  },
  "store/letta/search": {
    counts: ["", 1],
  },
  "store/letta/history": {
    counts: ["", 1],
  },
  "store/letta/diagnostics": {
    empty: "the example's store has nothing wrong with it",
  },
  "store/sealed letta/write": {
    says: '"key":',
  },
  "store/sealed letta/read": {
    says: '"content":',
  },
  "store/sealed letta/delete": {
    empty: "a delete answers nothing",
  },
  "store/sealed letta/list": {
    counts: ["", 1],
  },
  "store/mcp-memory/write": {
    says: '"key":',
  },
  "store/mcp-memory/read": {
    says: '"content":',
  },
  "store/mcp-memory/delete": {
    empty: "a delete answers nothing",
  },
  "store/mcp-memory/deleteIf": {
    says: "deleted",
  },
  "store/mcp-memory/list": {
    counts: ["", 1],
  },
  "store/mcp-memory/search": {
    counts: ["", 1],
  },
  "store/mcp-memory/diagnostics": {
    empty: "the example's store has nothing wrong with it",
  },
  "store/mcp-memory/matches": {
    says: "true",
  },
  "store/mcp-memory/derivedFields": {
    empty: "the example's record has no field the store derived",
  },
  "store/mem0/write": {
    says: '"key":',
  },
  "store/mem0/read": {
    says: '"content":',
  },
  "store/mem0/delete": {
    empty: "a delete answers nothing",
  },
  "store/mem0/deleteIf": {
    says: "deleted",
  },
  "store/mem0/list": {
    counts: ["", 1],
  },
  "store/mem0/search": {
    counts: ["", 1],
  },
  "task/sync before a read": {
    counts: ["report.sweeps", 1],
  },
  "task/sync before a read#changed": {
    counts: ["report.sweeps", 1],
    appends: {
      write: 1,
    },
  },
  "task/background adoption": {
    counts: ["passes", 2],
  },
  "task/background adoption#first": {
    counts: ["adopted", 2],
  },
  "task/retention sweep": {
    says: '"decision":"allow"',
  },
  "task/decision export": {
    counts: ["lines", 1],
  },
  "task/membership watch": {
    says: '"events":\\[\\]',
  },
  "task/text index built at open": {
    says: "true",
  },
  "task/approval tables filled at open": {
    says: '"done":',
  },
  "task/approval tables filled at open#whole": {
    says: '"done":true',
  },
  "task/approval tables filled beside a server": {
    says: '"pages":1',
  },
  "task/timeline's tables, filled at open": {
    says: '"moved":true',
  },
  "task/timeline's tables, filled behind the answers": {
    says: '"moved":true',
  },
  "task/migrations at open": {
    counts: ["", 1],
  },
  "task/migrations at open#current": {
    empty: "a current log has no migration to run",
  },
  "task/policy recorded at open": {
    says: '"event":null',
  },
  "task/workspace opened": {
    says: '"opened":true',
  },
  "task/workspace opened#shred": {
    says: '"opened":true',
  },
  "task/terminal log check": {
    says: '^\\["ok"',
  },
};
