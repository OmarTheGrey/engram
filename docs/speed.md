# How long everything takes

Card [GV59](tasks/GV59.md) measures everything Engram does and makes it fast. This page is its baseline: what each thing took before any fix, ranked by the time it costs. Every table here is written by `packages/perf/baseline/speed_table.py` from the committed samples beside it, on any later commit alike; nothing in one is typed by hand. The same script writes the whole table as data to `.engram/speed/speed.json`.

It is an engineering baseline and not a result. No row of `research/results/MANIFEST.md` names it: a Govern row that serves no hypothesis is let in only when the pre-registration or a proposal names its file. Since 2027-01-02 proposal P13 names `research/results/gv-speed.json`, with the lead's approval; the file and its row come with card GV59f.

## The conditions

<!-- speed:condition -->
A baseline taken on a PC in use, never a quiet run: 0 of 827 cells were within the quiet limits. Other processes used 5.8 of its 32 cores on average over the cells and 18.1 in the worst second. 23 cells were taken again once the run was done, by a harness that also looks for a refusal on the screen, beside 13.4 cores of other work on average where the rest had 5.6. Intel(R) Core(TM) i9-14900HX, win32 10.0.26300, Node v24.14.0. Samples `e4653fed1c02`. The table's own sha256 is `b42614076eb92bfaa2433429384ba819327daf340c94f5a39cfb4971e6901e7d`.
<!-- /speed:condition -->

<!-- speed:yet -->
248 cells of the plan are not timed yet, the frozen products' entries: the run was stopped before them and goes on from there. They are not left out by plan. By surface: cli 52, console 83, http 45, mcp 38, pi 7, plane 23.
<!-- /speed:yet -->

The frozen products' entries are to be timed later, when the PC is idle. They can be added only from a checkout that has the baseline's product code (the packages as they stood at `1eaaf4626`), which the branch `gv59b-baseline-checkout` keeps with the harness as it is now: over any other the harness refuses this samples file.

It is the reduced baseline. By plan it leaves out:

- the small and the large size;
- SQLite with no store beside its log, and Postgres with one, for what is timed with the other;
- the store's files under a key of the terminal, a control of the console, a frozen product, a server's stop, and a tool or a call that asks a route timed with them; a key or a control that is refused with no store has them;
- the terminal's keys but one an action, at the screen that took longest, with typing, moving and scrolling at three;
- the console and the terminal on Postgres, and the tools and the acting commands there, whose routes are timed on it;
- the frozen products on Postgres, and more than one sample of each on SQLite;
- the Makefile's targets, and Linux.

The full one is `make speed FULL=1`.

## How a time is taken

Each entry is run through the surface a person or an agent uses: a command and a hook as a process of its own, a route over loopback, a tool over a pipe or HTTP, a key in a real pseudoconsole, a page in Chromium, a call in a process of its own. The world holds 10,000 items and 100,000 events; its person reaches 8 per cent of the items, and the store beside the SQLite log holds a file for every item. A sample whose answer is not the entry's is no time: it is refused, with why. A screen that says no has changed as one that says yes has, so a key and a control are held to what they show as well: an answer of 4xx or 5xx, a deny, an alert, the mark of a failure, an exit that is not 0, or a letter that a field took.

- The timed runs carry no counter. Processor time, memory, bytes and processes are read from outside, from the job object Windows keeps for the process tree; the console host Windows gives a console process is one of the processes.
- Files loaded, statements and rows come from another run with counters, and the causes from one more under a profiler. Those two are slower and are never a time.
- The world is put back in the same place before and after anything that uses it up.
- A percentile is shown only when the samples support it: 3 for a median, 20 for the 95th, 100 for the 99th. A row is `within` its budget only when every percentile the budget names is supported; `undecided` when it is not and the median is inside.
- Rows a statement visited are Postgres' own count and only for a command. SQLite's library gives none, so the statements that walk a table or an index from its start are counted there instead.

## The budgets

Card GV59 sets them, in milliseconds at the middle size, and each row is held to its class's. A class with no number here is reported against what stands beside it.

<!-- speed:budgets -->
| class | what | median | p95 | p99 | beside them |
|---|---|---|---|---|---|
| command | a CLI command on one item, one actor or one page of results, whole |  | 500 |  |  |
| console-first | the console's first page usable |  | 500 |  |  |
| console-key | each filter, sort or key press of the console |  | 50 |  |  |
| console-page | each later page of the console |  | 200 |  |  |
| developer | a developer command |  |  |  | measured, and made as fast as possible with every check kept |
| gateway | the gateway's own added time to the first token |  |  |  | reported against a direct call to the same upstream, driven as low as it goes |
| guard | the guard, served and warm: the registered service level | 10 |  | 50 | registered (ADR 0073); never loosened by card GV59 |
| hook | the hook, per tool call |  | 500 |  | 150 ms over Node's own start is the aim; 0.5 s at the very most |
| served | an HTTP route or an MCP tool |  | 100 |  | 0.5 s at the largest store |
| start | a server, from launch to the first correct answer |  | 500 |  |  |
| tui-first | the terminal interface's first screen |  | 500 |  |  |
| tui-key | each key press of the terminal interface |  | 50 |  |  |
| whole | work that must read or rewrite everything |  |  |  | first output within 0.5 s, progress after it, a measured rate, and a proof that the disk, the hash or the data limits it |
<!-- /speed:budgets -->

### The first output of whole-log work

Work that must read or rewrite a whole log has no limit on its length. It has one on its first output, and this is that verdict: the median to the first byte, or to the answer of what gives nothing before it.

<!-- speed:first-output -->
61 of the 77 rows give their first output later than 500 ms.

| entry | where | first output | verdict | whole |
|---|---|---|---|---|
| `cli/log rebuild` | postgres, none | 420,375 | over | 420,440 |
| `cli/log rebuild#fast` | postgres, none | 392,539 | over | 392,611 |
| `cli/log rebuild#full` | postgres, none | 387,218 | over | 387,275 |
| `mcp/agent/engram_log_rollup` | sqlite, none | 50,914 | over | 50,914 |
| `http/POST /audit/export` | postgres, none | 15,910 | over | 15,910 |
| `task/background adoption#first` | postgres, files | 15,687 | over | 15,687 |
| `cli/log verify#projection` | postgres, none | 14,199 | over | 14,254 |
| `mcp/agent/engram_audit_export` | sqlite, none | 13,459 | over | 13,459 |
| `http/POST /audit/export` | sqlite, files | 13,391 | over | 13,391 |
| `cli/audit verify` | postgres, none | 13,151 | over | 13,258 |
| `cli/log rollup` | sqlite, none | 12,352 | over | 52,902 |
| `task/background adoption#first` | sqlite, files | 12,240 | over | 12,240 |
| `cli/audit verify` | sqlite, none | 10,913 | over | 11,005 |
| `cli/audit export` | sqlite, none | 10,818 | over | 10,915 |
| `task/background adoption` | sqlite, files | 9,813 | over | 9,813 |
| `task/background adoption` | postgres, files | 9,547 | over | 9,547 |
| `mcp/agent/engram_audit_verify` | sqlite, none | 9,375 | over | 9,375 |
| `cli/log verify` | postgres, none | 7,747 | over | 7,817 |
| `cli/log rebuild#full` | sqlite, none | 6,995 | over | 7,028 |
| `cli/log rebuild#fast` | sqlite, none | 6,902 | over | 6,931 |
| `cli/log rebuild` | sqlite, none | 6,738 | over | 6,768 |
| `cli/log verify#projection` | sqlite, none | 6,628 | over | 6,668 |
| `cli/log checkpoint` | sqlite, none | 5,735 | over | 5,909 |
| `cli/log verify#signed` | sqlite, none | 5,704 | over | 5,739 |
| `cli/log verify` | sqlite, none | 5,646 | over | 5,682 |
| `mcp/agent/engram_log_rebuild` | sqlite, none | 4,852 | over | 4,852 |
| `mcp/agent/engram_log_checkpoint` | sqlite, none | 3,968 | over | 3,968 |
| `mcp/agent/engram_log_verify` | sqlite, none | 3,931 | over | 3,931 |
| `cli/export#encrypted` | sqlite, none | 3,561 | over | 3,888 |
| `cli/export --subject` | sqlite, none | 3,208 | over | 3,554 |
| `cli/lint` | postgres, none | 2,877 | over | 2,961 |
| `cli/export#recipient` | sqlite, none | 2,614 | over | 2,928 |
| `cli/export` | sqlite, none | 2,574 | over | 2,873 |
| `cli/export#portable` | sqlite, none | 2,558 | over | 2,866 |
| `cli/lint` | sqlite, files | 2,550 | over | 2,622 |
| `cli/import#claude` | sqlite, files | 2,455 | over | 2,759 |
| `cli/verify-receipt` | postgres, files | 2,397 | over | 2,434 |
| `task/text index built at open` | postgres, none | 2,319 | over | 2,319 |
| `cli/import` | sqlite, files | 2,138 | over | 2,421 |
| `cli/erase` | sqlite, files | 2,018 | over | 2,047 |
| `cli/erase#reclaim` | sqlite, files | 1,979 | over | 2,007 |
| `cli/simulate` | sqlite, none | 1,907 | over | 1,944 |
| `cli/simulate` | postgres, none | 1,900 | over | 1,932 |
| `cli/verify-receipt` | sqlite, files | 1,833 | over | 1,855 |
| `cli/log seal` | sqlite, none | 1,822 | over | 1,870 |
| `http/POST /export/subject` | postgres, none | 1,656 | over | 1,656 |
| `mcp/agent/memory_export_subject` | sqlite, none | 1,275 | over | 1,275 |
| `http/POST /export/subject` | sqlite, files | 1,125 | over | 1,132 |
| `http/POST /export` | postgres, none | 802 | over | 818 |
| `plane/export` | postgres, none | 788 | over | 788 |
| `http/POST /lint` | postgres, none | 787 | over | 787 |
| `plane/lint` | postgres, none | 778 | over | 778 |
| `plane/events` | postgres, none | 702 | over | 702 |
| `plane/export` | sqlite, files | 609 | over | 609 |
| `mcp/agent/memory_export` | sqlite, none | 603 | over | 603 |
| `plane/lint` | sqlite, files | 598 | over | 598 |
| `http/POST /lint` | sqlite, files | 568 | over | 568 |
| `mcp/agent/memory_lint` | sqlite, none | 567 | over | 567 |
| `http/POST /export` | sqlite, files | 560 | over | 561 |
| `task/text index built at open` | sqlite, files | 536 | over | 536 |
| `plane/events` | sqlite, files | 529 | over | 529 |
| `mcp/agent/memory_import` | sqlite, files | 448 | within | 448 |
| `http/POST /erase` | postgres, files | 127 | within | 127 |
| `http/POST /erase` | sqlite, files | 90.2 | within | 90.2 |
| `mcp/agent/engram_log_seal` | sqlite, none | 89.2 | within | 89.2 |
| `mcp/agent/memory_erase` | sqlite, files | 68.1 | within | 68.1 |
| `mcp/agent/engram_verify_receipt` | sqlite, files | 43.5 | within | 43.5 |
| `mcp/agent/memory_simulate` | sqlite, none | 37.9 | within | 37.9 |
| `http/POST /simulate` | postgres, none | 23.8 | within | 23.8 |
| `plane/simulate` | sqlite, files | 21.7 | within | 21.7 |
| `mcp/c7/memory_simulate` | sqlite, none | 20.8 | within | 20.8 |
| `http/POST /simulate` | sqlite, files | 20.4 | within | 20.4 |
| `pi/memory_simulate` | sqlite, files | 19.7 | within | 19.7 |
| `plane/simulate` | postgres, none | 19.0 | within | 19.0 |
| `pi/memory_simulate` | postgres, files | 19.0 | within | 19.0 |
| `task/migrations at open` | postgres, none | 18.8 | within | 18.8 |
| `task/migrations at open` | sqlite, files | 2.57 | within | 2.57 |
<!-- /speed:first-output -->

## The work, by time lost

Time lost is how far a row is past its budget times how often it runs. Where a number says one sample, it is one: the entry took over eight seconds and more than ten times its budget. How often is assumed, to rank the work, and stated below; nobody's use was counted. A tool, the route it asks and the Plane's method beneath are each a row, and so are a store's operation and the read that waits for it: their losses are one time seen at several depths, never to be added up.

<!-- speed:ranked -->
|  | entry | where | ms | ms over | runs a day | s lost a day | main cause | at |
|---|---|---|---|---|---|---|---|---|
| 1 | `http/POST /read` | sqlite, files | 21,953 | 21,853 | 1,000 | 21,852.6 | sweep, adoption and the store, 58 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 2 | `mcp/agent/memory_read` | sqlite, files | 21,465 | 21,365 | 1,000 | 21,364.7 | sweep, adoption and the store, 58 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 3 | `ai-sdk/middleware.transformParams#read` | sqlite, files | 20,151 (one sample) | 20,051 | 1,000 | 20,051.5 | sweep, adoption and the store, 60 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 4 | `task/sync before a read` | sqlite, files | 14,982 (one sample) | 14,882 | 1,000 | 14,881.9 | sweep, adoption and the store, 59 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 5 | `plane/read` | postgres, files | 10,305 (one sample) | 10,205 | 1,000 | 10,204.8 | sweep, adoption and the store, 60 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 6 | `mcp/agent/memory_approve` | sqlite, files | 108,747 (one sample) | 108,647 | 50 | 5,432.4 | SQL, 42 per cent |  |
| 7 | `tui/screen review list` | sqlite, none | 24,003 | 23,953 | 200 | 4,790.6 |  |  |
| 8 | `tui/key promote/queue` | sqlite, none | 23,896 | 23,846 | 200 | 4,769.1 |  |  |
| 9 | `tui/key review/submit` | sqlite, none | 23,778 | 23,728 | 200 | 4,745.6 |  |  |
| 10 | `hook/claude-code` |  | 2,379 | 1,948 | 1,500 | 2,922.4 | module loading, 84 per cent |  |
| 11 | `console/control App.tsx/grant-remove` | sqlite, files | 57,841 (one sample) | 57,791 | 50 | 2,889.5 | sweep, adoption and the store, 53 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 12 | `hook/claude-code#read` |  | 2,375 | 1,875 | 1,500 | 2,812.6 | module loading, 85 per cent |  |
| 13 | `mcp/agent/memory_reject` | sqlite, none | 53,567 (one sample) | 53,467 | 50 | 2,673.4 | SQL, 41 per cent |  |
| 14 | `console/control App.tsx/form.submit(grant-to)` | sqlite, files | 53,161 (one sample) | 53,111 | 50 | 2,655.5 | SQL, 32 per cent | `packages/core/src/events.ts:791 allEvents` |
| 15 | `mcp/agent/memory_promote` | sqlite, files | 51,181 (one sample) | 51,081 | 50 | 2,554.0 | SQL, 42 per cent |  |
| 16 | `console/control Queue.tsx/queue-approve` | sqlite, files | 49,372 (one sample) | 49,322 | 50 | 2,466.1 | SQL, 60 per cent | `packages/core/src/events.ts:791 allEvents` |
| 17 | `cli/read` | sqlite, files | 22,771 | 22,271 | 100 | 2,227.1 | sweep, adoption and the store, 50 per cent | `packages/adapters/src/files/index.ts:501 loadEntry` |
| 18 | `http/POST /approvals` | postgres, none | 35,828 (one sample) | 35,728 | 50 | 1,786.4 | SQL, 63 per cent | `packages/core/src/plane/promote.ts:252 promotionDecision` |
| 19 | `plane/approvals` | postgres, none | 34,549 (one sample) | 34,449 | 50 | 1,722.5 | SQL, 62 per cent | `packages/core/src/plane/promote.ts:252 promotionDecision` |
| 20 | `console/page decisions` | sqlite, files | 27,257 (one sample) | 27,057 | 50 | 1,352.9 | SQL, 41 per cent |  |
| 21 | `console/page overview` | sqlite, files | 27,146 (one sample) | 26,946 | 50 | 1,347.3 | SQL, 41 per cent |  |
| 22 | `console/control console/Shell.tsx/refresh` | sqlite, none | 26,869 (one sample) | 26,819 | 50 | 1,341.0 | SQL, 41 per cent |  |
| 23 | `mcp/agent/resource context` | sqlite, none | 26,468 (one sample) | 26,368 | 50 | 1,318.4 | SQL, 42 per cent |  |
| 24 | `hook/claude-code#edit` |  | 2,379 | 1,879 | 700 | 1,315.3 | module loading, 84 per cent |  |
| 25 | `mcp/agent/memory_context` | sqlite, none | 26,202 (one sample) | 26,102 | 50 | 1,305.1 | SQL, 42 per cent |  |
| 26 | `console/first overview` | sqlite, files | 26,569 (one sample) | 26,069 | 50 | 1,303.4 | SQL, 41 per cent |  |
| 27 | `console/first decisions` | sqlite, none | 26,422 (one sample) | 25,922 | 50 | 1,296.1 | SQL, 42 per cent |  |
| 28 | `mcp/agent/memory_approvals` | sqlite, none | 25,981 (one sample) | 25,881 | 50 | 1,294.0 | SQL, 41 per cent | `packages/core/src/plane/approvals.ts:551 approvals` |
| 29 | `console/page queue` | sqlite, files | 25,474 (one sample) | 25,274 | 50 | 1,263.7 | SQL, 41 per cent |  |
| 30 | `console/first queue` | sqlite, none | 25,690 (one sample) | 25,190 | 50 | 1,259.5 | SQL, 42 per cent |  |
| 31 | `console/control Queue.tsx/form.submit(queue-approve)` | sqlite, none | 24,774 (one sample) | 24,724 | 50 | 1,236.2 | SQL, 42 per cent |  |
| 32 | `mcp/http/memory_read` | sqlite, files | 22,018 (one sample) | 21,918 | 50 | 1,095.9 | sweep, adoption and the store, 54 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 33 | `mcp/c7/memory_read` | sqlite, files | 20,910 (one sample) | 20,810 | 50 | 1,040.5 | sweep, adoption and the store, 57 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 34 | `kit/recall` | sqlite, files | 20,659 (one sample) | 20,559 | 50 | 1,027.9 | sweep, adoption and the store, 58 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 35 | `hook/claude-code#powershell` |  | 2,402 | 1,902 | 500 | 950.8 | module loading, 85 per cent |  |
| 36 | `console/page log` | sqlite, files | 15,109 (one sample) | 14,909 | 50 | 745.5 | hash chain, 44 per cent |  |
| 37 | `http/POST /supersede` | sqlite, files | 14,875 (one sample) | 14,775 | 50 | 738.7 | sweep, adoption and the store, 51 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 38 | `console/first log` | sqlite, none | 14,285 (one sample) | 13,785 | 50 | 689.2 | hash chain, 44 per cent |  |
| 39 | `console/page workspace` | sqlite, files | 12,860 (one sample) | 12,660 | 50 | 633.0 | sweep, adoption and the store, 45 per cent | `packages/adapters/src/files/index.ts:501 loadEntry` |
| 40 | `console/first workspace` | sqlite, files | 13,098 (one sample) | 12,598 | 50 | 629.9 | sweep, adoption and the store, 42 per cent | `packages/adapters/src/files/index.ts:501 loadEntry` |
| 41 | `hook/codex` |  | 2,386 | 1,946 | 300 | 583.8 | module loading, 83 per cent |  |
| 42 | `console/page item` | sqlite, files | 11,867 (one sample) | 11,667 | 50 | 583.4 | sweep, adoption and the store, 49 per cent | `packages/adapters/src/files/index.ts:501 loadEntry` |
| 43 | `http/POST /read#everything` | sqlite, files | 10,858 (one sample) | 10,758 | 50 | 537.9 | sweep, adoption and the store, 59 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 44 | `http/POST /scopes` | sqlite, files | 10,601 (one sample) | 10,501 | 50 | 525.0 | sweep, adoption and the store, 53 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 45 | `http/POST /read/{itemId}` | sqlite, files | 10,581 (one sample) | 10,481 | 50 | 524.0 | sweep, adoption and the store, 58 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 46 | `http/POST /explain-absent` | sqlite, files | 10,318 (one sample) | 10,218 | 50 | 510.9 | sweep, adoption and the store, 56 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 47 | `plane/explainAbsent` | sqlite, files | 10,285 (one sample) | 10,185 | 50 | 509.3 | sweep, adoption and the store, 57 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 48 | `store/files/search` |  | 10,255 (one sample) | 10,155 | 50 | 507.7 | sweep, adoption and the store, 57 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 49 | `task/sync before a read#changed` | sqlite, files | 10,249 (one sample) | 10,149 | 50 | 507.5 | sweep, adoption and the store, 59 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 50 | `store/files/list` |  | 10,134 (one sample) | 10,034 | 50 | 501.7 | sweep, adoption and the store, 59 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 51 | `process/mcp#start` | postgres, none | 2,766 | 2,360 | 200 | 472.0 | module loading, 81 per cent |  |
| 52 | `console/first told` | sqlite, none | 9,675 (one sample) | 9,175 | 50 | 458.8 | SQL, 58 per cent | `packages/core/src/plane/disclosures.ts:442 disclosures` |
| 53 | `hook/claude-code#write` |  | 2,349 | 1,849 | 200 | 369.8 | module loading, 84 per cent |  |
| 54 | `http/POST /twin/disclosures` | postgres, none | 6,463 | 6,363 | 50 | 318.2 | SQL, 81 per cent | `packages/core/src/plane/disclosures.ts:424 explanationRows` |
| 55 | `tui/button write.ts/event` | sqlite, files | 1,415 | 1,365 | 200 | 273.0 |  |  |
| 56 | `console/page told` | sqlite, files | 5,524 | 5,324 | 50 | 266.2 | SQL, 58 per cent |  |
| 57 | `mcp/agent/twin_disclosures` | sqlite, none | 5,305 | 5,205 | 50 | 260.2 | SQL, 66 per cent | `packages/core/src/plane/disclosures.ts:442 disclosures` |
| 58 | `hook/claude-code#blocked-write` | sqlite, files | 5,679 | 5,179 | 50 | 259.0 | module loading, 84 per cent |  |
| 59 | `cli/events` | postgres, none | 2,992 | 2,492 | 100 | 249.2 | module loading, 57 per cent |  |
| 60 | `console/control Told.tsx/told-panel-ask` | sqlite, none | 5,011 | 4,961 | 50 | 248.0 | SQL, 68 per cent | `packages/core/src/plane/disclosures.ts:442 disclosures` |
| 61 | `hook/codex#blocked-patch` | postgres, files | 5,180 | 4,680 | 50 | 234.0 | module loading, 82 per cent |  |
| 62 | `hook/claude-code#blocked` | postgres, files | 5,156 | 4,656 | 50 | 232.8 | module loading, 82 per cent |  |
| 63 | `hook/codex#blocked` | postgres, files | 5,109 | 4,609 | 50 | 230.4 | module loading, 82 per cent |  |
| 64 | `tui/key palette/quit-now` | sqlite, none | 1,085 | 1,035 | 200 | 207.0 |  |  |
| 65 | `tui/button setup.ts/button:start` | sqlite, none | 1,040 | 990 | 200 | 198.0 |  |  |
| 66 | `cli/guard` | sqlite, files | 1,941 | 1,924 | 100 | 192.4 | module loading, 85 per cent |  |
| 67 | `hook/codex#patch` |  | 2,401 | 1,901 | 100 | 190.1 | module loading, 84 per cent |  |
| 68 | `hook/claude-code#long` |  | 2,396 | 1,896 | 100 | 189.6 | module loading, 84 per cent |  |
| 69 | `hook/codex#powershell` |  | 2,370 | 1,870 | 100 | 187.0 | module loading, 83 per cent |  |
| 70 | `cli/review list` | postgres, none | 36,038 (one sample) | 35,538 | 5 | 177.7 | SQL, 58 per cent | `packages/core/src/plane/promote.ts:252 promotionDecision` |
| 71 | `cli/write` | postgres, files | 2,163 | 1,758 | 100 | 175.8 | module loading, 75 per cent |  |
| 72 | `console/control Knowledge.tsx/conflict-confirm-yes` | sqlite, files | 3,354 | 3,304 | 50 | 165.2 | SQL, 48 per cent | `packages/core/src/events.ts:791 allEvents` |
| 73 | `http/POST /promote` | postgres, files | 3,201 | 3,101 | 50 | 155.0 | SQL, 61 per cent | `packages/core/src/events.ts:791 allEvents` |
| 74 | `cli/explain` | postgres, none | 2,049 | 1,549 | 100 | 154.9 | module loading, 79 per cent |  |
| 75 | `console/control App.tsx/form.submit(viewer-id)` | sqlite, none | 3,112 | 3,062 | 50 | 153.1 | waiting, 61 per cent |  |
| 76 | `plane/promote` | postgres, files | 3,142 | 3,042 | 50 | 152.1 | SQL, 62 per cent | `packages/core/src/events.ts:791 allEvents` |
| 77 | `http/POST /approvals/approve` | postgres, files | 2,917 | 2,817 | 50 | 140.9 | SQL, 62 per cent | `packages/core/src/events.ts:791 allEvents` |
| 78 | `tui/key surface/stop` | sqlite, none | 724 | 674 | 200 | 134.8 |  |  |
| 79 | `process/mcp#start-c7` | sqlite, files | 27,001 (one sample) | 26,501 | 5 | 132.5 | sweep, adoption and the store, 61 per cent | `packages/adapters/src/files/index.ts:501 loadEntry` |
| 80 | `cli/help` |  | 1,818 | 1,318 | 100 | 131.8 | module loading, 90 per cent |  |
| 81 | `tui/key surface/accept` | sqlite, none | 707 | 657 | 200 | 131.4 |  |  |
| 82 | `cli/--help` |  | 1,792 | 1,311 | 100 | 131.1 | module loading, 89 per cent |  |
| 83 | `tui/button surface.ts/button:run` | sqlite, none | 705 | 655 | 200 | 131.0 |  |  |
| 84 | `cli/help <command>` |  | 1,792 | 1,292 | 100 | 129.2 | module loading, 90 per cent |  |
| 85 | `mcp/agent/memory_resolve_finding` | sqlite, files | 2,609 | 2,509 | 50 | 125.5 | SQL, 40 per cent |  |
| 86 | `tui/key events/json` | sqlite, none | 677 | 627 | 200 | 125.4 |  |  |
| 87 | `console/control App.tsx/key-form` | sqlite, none | 2,525 | 2,475 | 50 | 123.7 | waiting, 50 per cent |  |
| 88 | `tui/key surface/rerun` | sqlite, none | 665 | 615 | 200 | 123.0 |  |  |
| 89 | `mcp/agent/memory_resolve_conflict` | sqlite, files | 2,513 | 2,413 | 50 | 120.6 | SQL, 40 per cent |  |
| 90 | `console/control Knowledge.tsx/source` | sqlite, none | 2,351 | 2,301 | 50 | 115.1 | waiting, 70 per cent |  |
| 91 | `cli/read#purpose` | sqlite, files | 22,832 (one sample) | 22,332 | 5 | 111.7 | sweep, adoption and the store, 50 per cent | `packages/adapters/src/files/index.ts:501 loadEntry` |
| 92 | `cli/read#server` | sqlite, files | 22,376 (one sample) | 21,876 | 5 | 109.4 | waiting, 90 per cent |  |
| 93 | `hook/record` | postgres, files | 2,646 | 2,146 | 50 | 107.3 | module loading, 82 per cent |  |
| 94 | `hook/late` | postgres, files | 2,632 | 2,132 | 50 | 106.6 | module loading, 82 per cent |  |
| 95 | `mcp/agent/engram_doctor` | sqlite, none | 2,201 | 2,101 | 50 | 105.1 | waiting, 56 per cent |  |
| 96 | `tui/key first-run/doctor` | sqlite, none | 561 | 511 | 200 | 102.3 |  |  |
| 97 | `hook/claude-code#own-tool` |  | 2,374 | 1,874 | 50 | 93.7 | module loading, 85 per cent |  |
| 98 | `hook/decide` |  | 2,321 | 1,821 | 50 | 91.0 | module loading, 88 per cent |  |
| 99 | `http/POST /findings/resolve` | postgres, files | 1,730 | 1,630 | 50 | 81.5 | SQL, 59 per cent | `packages/core/src/events.ts:791 allEvents` |
| 100 | `cli/doctor` | sqlite, files | 16,658 (one sample) | 16,158 | 5 | 80.8 | waiting, 42 per cent |  |
| 101 | `http/POST /knowledge/conflicts/resolve` | postgres, files | 1,704 | 1,604 | 50 | 80.2 | SQL, 59 per cent | `packages/core/src/events.ts:791 allEvents` |
| 102 | `task/terminal log check` | postgres, none | 2,092 | 1,592 | 50 | 79.6 | waiting, 100 per cent |  |
| 103 | `cli/doctor#gateway` | sqlite, files | 16,301 (one sample) | 15,801 | 5 | 79.0 | waiting, 42 per cent |  |
| 104 | `mcp/c7/memory_approve` | sqlite, files | 1,678 | 1,578 | 50 | 78.9 | SQL, 39 per cent |  |
| 105 | `cli/doctor#serve` | sqlite, files | 15,895 (one sample) | 15,395 | 5 | 77.0 | waiting, 42 per cent |  |
| 106 | `mcp/c7/memory_approvals` | sqlite, none | 1,633 | 1,533 | 50 | 76.6 | SQL, 41 per cent |  |
| 107 | `http/POST /approvals/refuse` | postgres, none | 1,622 | 1,522 | 50 | 76.1 | SQL, 68 per cent | `packages/core/src/events.ts:791 allEvents` |
| 108 | `plane/refuse` | postgres, none | 1,597 | 1,497 | 50 | 74.9 | SQL, 68 per cent | `packages/core/src/events.ts:791 allEvents` |
| 109 | `console/first item` | sqlite, none | 1,843 | 1,343 | 50 | 67.1 | SQL, 35 per cent |  |
| 110 | `mcp/agent/memory_grants` | sqlite, files | 1,434 | 1,334 | 50 | 66.7 | SQL, 38 per cent |  |
| 111 | `cli/supersede#accept` | sqlite, files | 13,541 (one sample) | 13,041 | 5 | 65.2 | sweep, adoption and the store, 45 per cent |  |
| 112 | `cli/scopes` | sqlite, files | 13,307 (one sample) | 12,807 | 5 | 64.0 | sweep, adoption and the store, 45 per cent |  |
| 113 | `cli/read --item` | sqlite, files | 13,250 (one sample) | 12,750 | 5 | 63.7 | sweep, adoption and the store, 44 per cent |  |
| 114 | `console/control console/DataTable.tsx/tr.click(DataTable)` | sqlite, none | 1,321 | 1,271 | 50 | 63.6 | SQL, 34 per cent |  |
| 115 | `cli/supersede` | postgres, files | 12,728 (one sample) | 12,228 | 5 | 61.1 | sweep, adoption and the store, 47 per cent |  |
| 116 | `cli/read#everything` | sqlite, files | 12,640 (one sample) | 12,140 | 5 | 60.7 | sweep, adoption and the store, 45 per cent |  |
| 117 | `cli/guard#store` | sqlite, files | 12,486 (one sample) | 11,986 | 5 | 59.9 | sweep, adoption and the store, 44 per cent |  |
| 118 | `cli/explain --absent` | sqlite, files | 12,275 (one sample) | 11,775 | 5 | 58.9 | sweep, adoption and the store, 45 per cent |  |
| 119 | `http/POST /guard/withheld` | postgres, none | 1,086 | 986 | 50 | 49.3 | SQL, 52 per cent |  |
| 120 | `tui/key read/guard` | sqlite, files | 315 (two samples) | 238 | 200 | 47.6 |  |  |
| 121 | `mcp/c7/memory_reject` | sqlite, none | 1,049 | 949 | 50 | 47.5 | SQL, 41 per cent |  |
| 122 | `tui/key item/why-not` | sqlite, files | 296 (two samples) | 229 | 200 | 45.8 |  |  |
| 123 | `console/control Withheld.tsx/withheld-minimum` | sqlite, none | 880 | 830 | 50 | 41.5 |  |  |
| 124 | `cli/twin disclosures` | postgres, none | 8,551 (one sample) | 8,051 | 5 | 40.3 | SQL, 62 per cent |  |
| 125 | `mcp/agent/memory_withheld_counts` | sqlite, none | 892 | 792 | 50 | 39.6 | SQL, 38 per cent |  |
| 126 | `process/gateway#start` | postgres, none | 2,422 | 1,922 | 20 | 38.4 | module loading, 73 per cent |  |
| 127 | `process/serve#start` | postgres, none | 2,367 | 1,904 | 20 | 38.1 | module loading, 73 per cent |  |
| 128 | `console/page withheld` | sqlite, files | 946 | 746 | 50 | 37.3 |  |  |
| 129 | `http/POST /knowledge/lineage` | postgres, none | 843 | 743 | 50 | 37.1 | SQL, 66 per cent | `packages/core/src/events.ts:791 allEvents` |
| 130 | `http/POST /events/attestations` | postgres, none | 838 | 738 | 50 | 36.9 | SQL, 61 per cent | `packages/core/src/events.ts:791 allEvents` |
| 131 | `http/POST /events` | postgres, none | 835 | 735 | 50 | 36.8 | SQL, 59 per cent | `packages/core/src/events.ts:791 allEvents` |
| 132 | `process/tui#start` | sqlite, files | 2,284 | 1,820 | 20 | 36.4 | module loading, 79 per cent |  |
| 133 | `http/POST /diff` | postgres, none | 815 | 715 | 50 | 35.8 | SQL, 67 per cent | `packages/core/src/diff.ts:370 scopeDiff` |
| 134 | `http/POST /findings` | postgres, none | 788 | 688 | 50 | 34.4 | SQL, 61 per cent | `packages/core/src/events.ts:791 allEvents` |
| 135 | `http/POST /knowledge/conflicts` | postgres, none | 782 | 682 | 50 | 34.1 | SQL, 62 per cent | `packages/core/src/events.ts:791 allEvents` |
| 136 | `pi/before_agent_start` | postgres, none | 42.4 | 32.4 | 1,000 | 32.4 | sweep, adoption and the store, 58 per cent |  |
| 137 | `tui/key events/plain` | sqlite, none | 206 | 156 | 200 | 31.2 |  |  |
| 138 | `plane/expireRequests` | postgres, none | 723 | 623 | 50 | 31.2 | SQL, 65 per cent | `packages/core/src/events.ts:791 allEvents` |
| 139 | `mcp/agent/memory_lineage` | sqlite, none | 662 | 562 | 50 | 28.1 | SQL, 45 per cent | `packages/core/src/plane/knowledge.ts:228 sourceLineage` |
| 140 | `console/page knowledge` | sqlite, files | 758 | 558 | 50 | 27.9 |  |  |
| 141 | `console/first withheld` | sqlite, none | 1,050 | 550 | 50 | 27.5 | SQL, 24 per cent |  |
| 142 | `mcp/agent/memory_guard` | postgres, none | 15.3 | 5.31 | 5,000 | 26.5 | SQL, 77 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 143 | `console/control ScopeDiff.tsx/form.submit(scope-diff-scope)` | sqlite, none | 579 | 529 | 50 | 26.5 |  |  |
| 144 | `tui/key read/who` | sqlite, files | 200 (two samples) | 129 | 200 | 25.8 |  |  |
| 145 | `mcp/agent/memory_events` | sqlite, none | 610 | 510 | 50 | 25.5 | SQL, 40 per cent |  |
| 146 | `mcp/agent/memory_diff` | sqlite, none | 609 | 509 | 50 | 25.4 | SQL, 53 per cent | `packages/core/src/diff.ts:370 scopeDiff` |
| 147 | `mcp/agent/memory_findings` | sqlite, none | 600 | 500 | 50 | 25.0 | SQL, 41 per cent | `packages/core/src/plane/findings.ts:345 listFindings` |
| 148 | `mcp/agent/memory_conflicts` | sqlite, none | 587 | 487 | 50 | 24.4 | SQL, 39 per cent |  |
| 149 | `tui/key read/down` | sqlite, files | 148 | 119 | 200 | 23.8 |  |  |
| 150 | `console/page findings` | sqlite, files | 664 | 464 | 50 | 23.2 |  |  |
| 151 | `tui/key read/grants` | sqlite, files | 171 (two samples) | 115 | 200 | 22.9 |  |  |
| 152 | `console/page diff` | sqlite, files | 639 | 439 | 50 | 21.9 |  |  |
| 153 | `cli/promote` | sqlite, files | 4,847 | 4,347 | 5 | 21.7 | module loading, 37 per cent |  |
| 154 | `http/POST /guard` | postgres, none | 14.3 | 4.33 | 5,000 | 21.7 | SQL, 81 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 155 | `tui/key read/last` | sqlite, files | 166 (two samples) | 105 | 200 | 21.0 |  |  |
| 156 | `cli/review approve` | sqlite, files | 4,487 | 3,987 | 5 | 19.9 | module loading, 38 per cent |  |
| 157 | `tui/key read/first` | sqlite, files | 148 (two samples) | 94.8 | 200 | 19.0 |  |  |
| 158 | `tui/key read/page-up` | sqlite, files | 147 (two samples) | 93.2 | 200 | 18.6 |  |  |
| 159 | `console/first knowledge` | sqlite, none | 850 | 350 | 50 | 17.5 |  |  |
| 160 | `tui/key read/page-down` | sqlite, files | 139 (two samples) | 85.8 | 200 | 17.2 |  |  |
| 161 | `cli/events#attestations` | postgres, none | 3,832 | 3,332 | 5 | 16.7 | module loading, 44 per cent |  |
| 162 | `store/sealed letta/write` |  | 423 | 323 | 50 | 16.2 | waiting, 98 per cent |  |
| 163 | `cli/review reject` | sqlite, files | 3,346 | 2,846 | 5 | 14.2 | module loading, 51 per cent |  |
| 164 | `tui/key events/explain` | sqlite, none | 117 | 67.1 | 200 | 13.4 |  |  |
| 165 | `console/first findings` | sqlite, none | 758 | 258 | 50 | 12.9 |  |  |
| 166 | `cli/events#after` | postgres, none | 3,002 | 2,502 | 5 | 12.5 | module loading, 56 per cent |  |
| 167 | `store/letta/deleteIf` |  | 350 | 250 | 50 | 12.5 | waiting, 88 per cent |  |
| 168 | `store/letta/write` |  | 349 | 249 | 50 | 12.5 | waiting, 99 per cent |  |
| 169 | `process/mcp#start-http` | postgres, none | 2,941 | 2,441 | 5 | 12.2 | module loading, 76 per cent |  |
| 170 | `cli/mcp install#cursor` | sqlite, files | 2,783 | 2,283 | 5 | 11.4 | module loading, 90 per cent |  |
| 171 | `console/first diff` | sqlite, none | 718 | 218 | 50 | 10.9 |  |  |
| 172 | `tui/key item/supersede` | sqlite, files | 111 (two samples) | 53.8 | 200 | 10.8 |  |  |
| 173 | `cli/write#letta` | sqlite | 2,646 | 2,146 | 5 | 10.7 | module loading, 70 per cent |  |
| 174 | `cli/mcp install` | sqlite, files | 2,575 | 2,075 | 5 | 10.4 | module loading, 88 per cent |  |
| 175 | `cli/mcp install#codex` | sqlite, files | 2,554 | 2,054 | 5 | 10.3 | module loading, 89 per cent |  |
| 176 | `cli/mcp install#vscode` | sqlite, files | 2,493 | 1,993 | 5 | 10.0 | module loading, 89 per cent |  |
| 177 | `cli/mcp install#generic` | sqlite, files | 2,486 | 1,986 | 5 | 9.9 | module loading, 90 per cent |  |
| 178 | `cli/grants` | sqlite, files | 2,478 | 1,978 | 5 | 9.9 | module loading, 70 per cent |  |
| 179 | `cli/hook install` | sqlite, files | 2,443 | 1,943 | 5 | 9.7 | module loading, 89 per cent |  |
| 180 | `cli/mcp install#gemini` | sqlite, files | 2,441 | 1,941 | 5 | 9.7 | module loading, 89 per cent |  |
| 181 | `cli/hook install#codex` | sqlite, files | 2,425 | 1,925 | 5 | 9.6 | module loading, 90 per cent |  |
| 182 | `cli/audit ropa` | postgres, none | 2,399 | 1,899 | 5 | 9.5 | module loading, 73 per cent |  |
| 183 | `process/serve#start-with-keys` | postgres, none | 2,391 | 1,891 | 5 | 9.5 | module loading, 71 per cent |  |
| 184 | `cli/mcp install#devin` | sqlite, files | 2,383 | 1,883 | 5 | 9.4 | module loading, 89 per cent |  |
| 185 | `cli/mcp install#opencode` | sqlite, files | 2,362 | 1,862 | 5 | 9.3 | module loading, 90 per cent |  |
| 186 | `cli/mcp install#claude-desktop` | sqlite, files | 2,360 | 1,860 | 5 | 9.3 | module loading, 89 per cent |  |
| 187 | `store/letta/history` |  | 278 | 178 | 50 | 8.9 | waiting, 88 per cent |  |
| 188 | `process/tui#start-line` | sqlite, files | 2,237 | 1,737 | 5 | 8.7 | module loading, 81 per cent |  |
| 189 | `process/tui#start-first-run` |  | 2,204 | 1,704 | 5 | 8.5 | module loading, 80 per cent |  |
| 190 | `cli/write#export` | postgres, files | 2,194 | 1,694 | 5 | 8.5 | module loading, 75 per cent |  |
| 191 | `cli/guard#batch` | postgres, none | 2,179 | 1,679 | 5 | 8.4 | module loading, 76 per cent |  |
| 192 | `cli/explain --absent#guard` | postgres, none | 2,157 | 1,657 | 5 | 8.3 | module loading, 76 per cent |  |
| 193 | `cli/guard#audience` | postgres, none | 2,139 | 1,639 | 5 | 8.2 | module loading, 77 per cent |  |
| 194 | `cli/policy history` | postgres, none | 2,126 | 1,626 | 5 | 8.1 | module loading, 77 per cent |  |
| 195 | `cli/guard#otlp` | postgres, none | 2,121 | 1,621 | 5 | 8.1 | module loading, 76 per cent |  |
| 196 | `cli/guard#candidates` | postgres, none | 2,077 | 1,577 | 5 | 7.9 | module loading, 78 per cent |  |
| 197 | `cli/read#letta` | sqlite | 2,073 | 1,573 | 5 | 7.9 | module loading, 79 per cent |  |
| 198 | `cli/write#mcp-memory` | postgres | 2,070 | 1,570 | 5 | 7.8 | module loading, 77 per cent |  |
| 199 | `cli/who-can-read` | sqlite, files | 2,062 | 1,562 | 5 | 7.8 | module loading, 86 per cent |  |
| 200 | `cli/operator-key rotate` | sqlite, none | 2,059 | 1,559 | 5 | 7.8 | module loading, 87 per cent |  |
| 201 | `cli/guard#deadline` | postgres, none | 2,058 | 1,558 | 5 | 7.8 | module loading, 79 per cent |  |
| 202 | `cli/check` | postgres, files | 2,049 | 1,549 | 5 | 7.7 | module loading, 79 per cent |  |
| 203 | `tui/wheel read` | sqlite, files | 83.5 | 38.7 | 200 | 7.7 |  |  |
| 204 | `cli/who-can-read#scope` | postgres, none | 2,040 | 1,540 | 5 | 7.7 | module loading, 79 per cent |  |
| 205 | `cli/retain` | postgres, none | 2,039 | 1,539 | 5 | 7.7 | module loading, 79 per cent |  |
| 206 | `store/letta/delete` |  | 253 | 153 | 50 | 7.7 | waiting, 90 per cent |  |
| 207 | `cli/policy test` |  | 1,957 | 1,457 | 5 | 7.3 | module loading, 85 per cent |  |
| 208 | `cli/discover` |  | 1,933 | 1,433 | 5 | 7.2 | module loading, 82 per cent |  |
| 209 | `cli/key list` |  | 1,920 | 1,420 | 5 | 7.1 | module loading, 88 per cent |  |
| 210 | `cli/write#server` | postgres, files | 1,903 | 1,403 | 5 | 7.0 | module loading, 86 per cent |  |
| 211 | `cli/policy diff` |  | 1,900 | 1,400 | 5 | 7.0 | module loading, 86 per cent |  |
| 212 | `store/sealed letta/delete` |  | 240 | 140 | 50 | 7.0 | waiting, 86 per cent |  |
| 213 | `cli/policy` |  | 1,885 | 1,385 | 5 | 6.9 | module loading, 87 per cent |  |
| 214 | `cli/guard#server` | sqlite, files | 1,876 | 1,376 | 5 | 6.9 | module loading, 89 per cent |  |
| 215 | `cli/read#mcp-memory` | sqlite | 1,875 | 1,375 | 5 | 6.9 | module loading, 84 per cent |  |
| 216 | `cli/key revoke` |  | 1,874 | 1,374 | 5 | 6.9 | module loading, 89 per cent |  |
| 217 | `cli/key create` |  | 1,874 | 1,374 | 5 | 6.9 | module loading, 87 per cent |  |
| 218 | `cli/operator-key create` | sqlite, none | 1,847 | 1,347 | 5 | 6.7 | module loading, 89 per cent |  |
| 219 | `cli/guard stats#slo` | sqlite, files | 1,837 | 1,337 | 5 | 6.7 | module loading, 88 per cent |  |
| 220 | `cli/-h` |  | 1,823 | 1,323 | 5 | 6.6 | module loading, 90 per cent |  |
| 221 | `cli/guard stats` | postgres, none | 1,819 | 1,319 | 5 | 6.6 | module loading, 88 per cent |  |
| 222 | `cli/(unknown flag)` |  | 1,811 | 1,311 | 5 | 6.6 | module loading, 90 per cent |  |
| 223 | `cli/(unknown command)` |  | 1,804 | 1,304 | 5 | 6.5 | module loading, 89 per cent |  |
| 224 | `cli/<command> -h` |  | 1,801 | 1,301 | 5 | 6.5 | module loading, 90 per cent |  |
| 225 | `cli/(no command)` |  | 1,799 | 1,299 | 5 | 6.5 | module loading, 89 per cent |  |
| 226 | `cli/<command> --help` |  | 1,799 | 1,299 | 5 | 6.5 | module loading, 90 per cent |  |
| 227 | `http/POST /guard#batch` | postgres, none | 130 | 120 | 50 | 6.0 | SQL, 88 per cent | `packages/core/src/plane/read.ts:948 decideRead` |
| 228 | `http/POST /guard#key-first` | postgres, none | 115 | 105 | 50 | 5.3 |  |  |
| 229 | `tui/key surface/revoke` | sqlite, none | 72.1 | 22.1 | 200 | 4.4 |  |  |
| 230 | `ai-sdk/middleware.transformParams` | postgres, none | 13.2 | 3.17 | 1,000 | 3.2 | SQL, 87 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 231 | `tui/key confirm/yes` | sqlite, none | 64.2 | 14.2 | 200 | 2.8 |  |  |
| 232 | `plane/guard` | postgres, none | 12.6 | 2.56 | 1,000 | 2.6 | SQL, 91 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 233 | `http/POST /policy/history` | sqlite, files | 136 | 42.1 | 50 | 2.1 | SQL, 99 per cent | `packages/core/src/plane/governance.ts:441 policyHistory` |
| 234 | `mcp/agent/memory_policy_history` | sqlite, none | 133 | 41.9 | 50 | 2.1 | SQL, 99 per cent | `packages/core/src/plane/governance.ts:441 policyHistory` |
| 235 | `tui/button who.ts/head` | sqlite, files | 59.9 | 9.93 | 200 | 2.0 |  |  |
| 236 | `tui/key surface/try` | sqlite, none | 59.5 | 9.46 | 200 | 1.9 |  |  |
| 237 | `http/POST /knowledge/sources` | postgres, none | 124 | 36.6 | 50 | 1.8 | SQL, 89 per cent | `packages/core/src/events.ts:836 currentItems` |
| 238 | `plane/changeGrants` | postgres, files | 128 | 27.7 | 50 | 1.4 | waiting, 47 per cent |  |
| 239 | `mcp/agent/engram_discover` | sqlite, none | 120 | 26.2 | 50 | 1.3 | Engram's other code, 97 per cent | `packages/cli/src/discover.ts:145 walk` |
| 240 | `store/sealed files/list` |  | 108 | 26.1 | 50 | 1.3 | sweep, adoption and the store, 62 per cent | `packages/adapters/src/files/index.ts:534 parseFile` |
| 241 | `http/POST /guard#store` | postgres, none | 24.3 | 14.3 | 50 | 0.7 | SQL, 81 per cent | `packages/core/src/plane/read.ts:617 readOnce` |
| 242 | `mcp/agent/engram_operator_key_rotate` | sqlite, none | 111 | 11.1 | 50 | 0.6 | keys, 28 per cent |  |
| 243 | `tui/key events/choose-prev` | sqlite, none | 52.4 | 2.38 | 200 | 0.5 |  |  |
| 244 | `tui/key surface/new-key` | sqlite, none | 52.3 | 2.29 | 200 | 0.5 |  |  |
| 245 | `mcp/agent/memory_sources` | sqlite, none | 101 | 8.93 | 50 | 0.4 | SQL, 48 per cent | `packages/core/src/events.ts:836 currentItems` |
| 246 | `mcp/agent/memory_supersede` | sqlite, none | 98.8 | 7.28 | 50 | 0.4 | SQL, 43 per cent | `packages/core/src/events.ts:836 currentItems` |
| 247 | `mcp/http/memory_guard` | postgres, none | 16.0 | 5.99 | 50 | 0.3 | SQL, 77 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 248 | `http/POST /guard#jwt` | postgres, none | 15.8 | 5.78 | 50 | 0.3 | SQL, 77 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 249 | `http/POST /guard#export` | postgres, none | 15.4 | 5.37 | 50 | 0.3 | SQL, 77 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 250 | `http/POST /guard#noninterference` | postgres, none | 15.3 | 5.29 | 50 | 0.3 | SQL, 77 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 251 | `kit/recall#guard` | postgres, none | 15.1 | 5.12 | 50 | 0.3 | SQL, 86 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 252 | `http/POST /guard#key` | postgres, none | 15.0 | 4.99 | 50 | 0.2 | SQL, 77 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 253 | `http/POST /guard#deadline` | postgres, none | 14.3 | 4.27 | 50 | 0.2 | SQL, 85 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 254 | `http/POST /guard#purpose` | postgres, none | 13.7 | 3.69 | 50 | 0.2 | SQL, 81 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 255 | `http/POST /guard#audience` | postgres, none | 11.8 | 1.76 | 50 | 0.1 | SQL, 79 per cent | `packages/core/src/plane/read.ts:693 lockedGuard` |
| 256 | `http/POST /guard#candidates` | postgres, none | 11.8 | 1.75 | 50 | 0.1 | SQL, 89 per cent | `packages/core/src/plane/read.ts:948 decideRead` |
| 257 | `mcp/noninterference/memory_guard` | sqlite, none | 10.7 | 0.71 | 50 | 0.0 | SQL, 73 per cent | `packages/core/src/plane/read.ts:617 readOnce` |
| 258 | `mcp/c7/memory_supersede` | sqlite, none | 95.0 | 0.71 | 50 | 0.0 | SQL, 43 per cent | `packages/core/src/events.ts:836 currentItems` |
| 259 | `mcp/over a server/memory_guard` | sqlite, none | 10.4 | 0.40 | 50 | 0.0 | SQL, 54 per cent |  |
<!-- /speed:ranked -->

The frozen products, listed and not worked on:

<!-- speed:ranked-frozen -->
|  | entry | where | ms | ms over | runs a day | s lost a day | main cause | at |
|---|---|---|---|---|---|---|---|---|
| 1 | `cli/write#fact` | sqlite, files | 18,172 (one sample) | 17,672 | 5 | 88.4 |  |  |
<!-- /speed:ranked-frozen -->

### The frequencies assumed

Runs a day by a team of ten, each with an agent. The first pattern an entry matches is its own.

<!-- speed:frequency -->
| entries | runs a day | why |
|---|---|---|
| `^hook/claude-code$` | 1,500 | a shell command of an agent's: of 5,000 tool calls a day, 500 a person, split over the kinds of call |
| `^hook/claude-code#read$` | 1,500 | a file read, of the same 5,000 |
| `^hook/claude-code#edit$` | 700 | an edit, of the same 5,000 |
| `^hook/claude-code#powershell$` | 500 | a PowerShell command, of the same 5,000 |
| `^hook/claude-code#write$` | 200 | a file written whole, of the same 5,000 |
| `^hook/claude-code#long$` | 100 | a script passed inline, of the same 5,000 |
| `^hook/codex$` | 300 | a shell command under Codex, of the same 5,000 |
| `^hook/codex#(patch\|powershell)$` | 100 | a patch, or a PowerShell command, under Codex, of the same 5,000 |
| `^hook/` | 50 | a call that is blocked or recorded late: a few a person |
| `/(middleware\|before_agent_start\|context\|tool_call)` | 1,000 | once a prompt or a model call of an agent with Engram built in |
| `^http/POST /guard$\|^mcp/agent/memory_guard$\|^http/gateway post` | 5,000 | once a prompt and once a tool that asks: 500 a person |
| `^mcp/agent/(memory_read\|memory_write\|tools/list\|initialize)$\|^http/POST /(read\|items)$` | 1,000 | an agent's own reads and writes: 100 a person |
| `^plane/(guard\|read\|write)$\|^task/sync before a read$` | 1,000 | beneath each read, guard and write |
| `^task/background adoption$` | 1,440 | every 60 s of a server's day |
| `^process/mcp#start$` | 200 | each session an agent opens: 20 a person |
| `^process/(serve\|gateway\|tui)#start$\|^task/workspace opened$` | 20 | a server or a terminal opened: twice a person |
| `^cli/(guard\|read\|write\|events\|explain)$\|^cli/(--help\|help)` | 100 | a command typed or scripted: 10 a person |
| `^tui/` | 200 | a key of the terminal interface: 20 of each a person who uses it |
| `^console/` | 50 | a page or a control of the console: 5 a person |
| `^(http\|mcp\|kit\|ai-sdk\|pi\|store\|plane\|task)/` | 50 | any other route, tool or call: 5 a person |
| the rest | 5 | everything else: once every other day a person |
<!-- /speed:frequency -->

## The guard by partitions

A guard asks each partition of the text index its asker may read. Every asker here reaches the same 800 items, laid out over 1, 4, 16 or 200 partitions, on a log of the same size with no store.

<!-- speed:partitions -->
| backend | partitions | words | median | p95 | p99 | ms a word | statements | rows |
|---|---|---|---|---|---|---|---|---|
| sqlite | 1 | 1 | 5.72 | 10.8 | 15.4 |  | 34 | 89 |
| sqlite | 1 | 4 | 7.18 | 13.8 | 22.2 | 0.48 | 34 | 329 |
| sqlite | 1 | 8 | 11.2 | 19.4 | 31.3 | 0.79 | 34 | 649 |
| sqlite | 4 | 1 | 5.77 | 8.04 | 19.0 |  | 34 | 92 |
| sqlite | 4 | 4 | 7.82 | 12.0 | 14.2 | 0.68 | 34 | 332 |
| sqlite | 4 | 8 | 11.3 | 15.2 | 20.2 | 0.79 | 34 | 652 |
| sqlite | 16 | 1 | 5.72 | 8.32 | 9.33 |  | 34 | 104 |
| sqlite | 16 | 4 | 7.97 | 12.2 | 19.4 | 0.75 | 34 | 344 |
| sqlite | 16 | 8 | 12.3 | 15.3 | 19.6 | 0.94 | 34 | 664 |
| sqlite | 200 | 1 | 8.54 | 12.0 | 22.5 |  | 34 | 288 |
| sqlite | 200 | 4 | 18.4 | 22.1 | 26.0 | 3.29 | 34 | 528 |
| sqlite | 200 | 8 | 29.6 | 36.3 | 39.2 | 3.02 | 34 | 848 |
| postgres | 1 | 1 | 8.42 | 11.6 | 13.8 |  | 34 | 90 |
| postgres | 1 | 4 | 10.8 | 14.8 | 16.4 | 0.81 | 34 | 330 |
| postgres | 1 | 8 | 14.4 | 18.1 | 19.8 | 0.85 | 34 | 650 |
| postgres | 4 | 1 | 8.85 | 12.8 | 16.5 |  | 34 | 93 |
| postgres | 4 | 4 | 11.0 | 14.3 | 16.4 | 0.72 | 34 | 333 |
| postgres | 4 | 8 | 14.1 | 17.4 | 24.3 | 0.75 | 34 | 653 |
| postgres | 16 | 1 | 8.59 | 10.8 | 16.2 |  | 34 | 105 |
| postgres | 16 | 4 | 11.2 | 15.7 | 17.4 | 0.88 | 34 | 345 |
| postgres | 16 | 8 | 14.5 | 19.1 | 22.9 | 0.85 | 34 | 665 |
| postgres | 200 | 1 | 11.2 | 14.4 | 15.6 |  | 34 | 289 |
| postgres | 200 | 4 | 15.8 | 19.5 | 24.0 | 1.51 | 34 | 529 |
| postgres | 200 | 8 | 21.5 | 26.2 | 28.3 | 1.47 | 34 | 849 |
<!-- /speed:partitions -->

## What was not timed

<!-- speed:refused -->
| entry | where | why |
|---|---|---|
| `tui/key loop/view` | sqlite, none | the screen never came to step 7: /  engram  Getting started  first loop                       in process  log home/.engram/engram.db  person:dana (person)  /                 policy preset.medium/write |
| `tui/key review/rerun` | sqlite, none | it draws the same screen again, and the pseudoconsole passes on only what changed: nothing reached the terminal |
| `tui/key palette/up` | sqlite, none | it draws the same screen again, and the pseudoconsole passes on only what changed: nothing reached the terminal |
| `tui/key read/up` | sqlite, files | it draws the same screen again, and the pseudoconsole passes on only what changed: nothing reached the terminal |
| `tui/key item/up` | sqlite, files | it draws the same screen again, and the pseudoconsole passes on only what changed: nothing reached the terminal |
| `console/control EventTable.tsx/reason-more` | sqlite, none | locator.waitFor: Timeout 30000ms exceeded. Call log: [2m - waiting for locator('[data-testid="reason-more"]').first() to be visible[22m  |
<!-- /speed:refused -->

## How long the run took, and what ran beside it

Every cell had other work beside it: the cores are what all other processes of the machine used, averaged over a surface's cells, at the busiest cell, and in the worst second. Known beside it, on 28 December: a walk of the disk by another session from the start until about 22:44, searches over `node_modules` at 22:55 to 22:57 and about 23:00 to 23:02, single test files of two other cards, and the PC's owner. No cell's load stands out for them, so none was repeated for it. The keys and controls that had been refused and kept as times were taken again on 29 December, beside six other sessions' tests and this harness's own pass over every key at the small size: compare such a row with its own load in mind.

<!-- speed:took -->
6.5 hours in all.

| backend | surface | cells | minutes | others' cores | most | worst second |
|---|---|---|---|---|---|---|
| no log | cli | 16 | 2.4 | 6.0 | 6.5 | 7.8 |
| no log | hook | 11 | 3.1 | 6.5 | 7.0 | 8.1 |
| no log | process | 1 | 0.3 | 5.8 | 5.8 | 7.2 |
| no log | store | 45 | 10.2 | 4.9 | 6.6 | 11.3 |
| postgres | ai-sdk | 4 | 1.1 | 5.2 | 5.4 | 6.7 |
| postgres | cli | 48 | 97.2 | 6.0 | 7.7 | 10.5 |
| postgres | hook | 6 | 2.3 | 5.2 | 6.7 | 11.7 |
| postgres | http | 67 | 12.9 | 4.7 | 5.1 | 6.9 |
| postgres | kit | 7 | 1.5 | 5.4 | 6.1 | 6.7 |
| postgres | mcp | 14 | 2.8 | 4.6 | 4.7 | 6.0 |
| postgres | pi | 13 | 2.8 | 4.6 | 5.0 | 6.2 |
| postgres | plane | 25 | 8.3 | 6.1 | 7.4 | 9.1 |
| postgres | process | 12 | 5.5 | 4.7 | 5.0 | 6.6 |
| postgres | task | 14 | 6.6 | 5.1 | 6.9 | 7.9 |
| sqlite | ai-sdk | 4 | 1.2 | 5.2 | 6.1 | 6.4 |
| sqlite | cli | 83 | 27.9 | 6.3 | 8.9 | 14.1 |
| sqlite | console | 89 | 84.1 | 5.5 | 15.2 | 18.1 |
| sqlite | hook | 6 | 1.4 | 6.3 | 7.0 | 10.6 |
| sqlite | http | 67 | 18.4 | 5.8 | 6.1 | 10.4 |
| sqlite | kit | 7 | 2.0 | 5.3 | 6.1 | 7.3 |
| sqlite | mcp | 99 | 30.9 | 5.8 | 7.2 | 14.7 |
| sqlite | pi | 13 | 1.9 | 4.6 | 4.9 | 5.3 |
| sqlite | plane | 25 | 6.0 | 4.7 | 5.7 | 6.3 |
| sqlite | process | 15 | 11.4 | 4.8 | 6.1 | 8.1 |
| sqlite | task | 14 | 4.6 | 4.6 | 4.8 | 8.0 |
| sqlite | tui | 122 | 43.1 | 7.7 | 14.8 | 16.8 |
<!-- /speed:took -->

`make speed ESTIMATE=1` works from these times. Before them it said about half: the working-out counted the samples and not the screens and pages brought to their state for each.

## Every row

Times in milliseconds. An empty percentile is one the samples do not support. The cores are what every other process of the machine used while the row was taken. A star marks samples taken after the harness was mended for that row, those taken again once the run was done among them.

<!-- speed:rows -->
| entry | where | class | median | p95 | p99 | worst | samples | others' cores | verdict |
|---|---|---|---|---|---|---|---|---|---|
| `ai-sdk/middleware.transformParams` | sqlite, files | guard | 7.81 | 11.7 | 16.4 | 17.5 | 100 | 4.8 | within |
| `ai-sdk/middleware.transformParams` | postgres, none | guard | 13.2 | 16.4 | 20.0 | 20.6 | 100 | 5.3 | over |
| `ai-sdk/middleware.transformParams#read` | sqlite, files | served |  |  |  | 20,151 | 1 | 5.5 | over |
| `ai-sdk/middleware.transformParams#read` | postgres, none | served | 39.8 |  |  | 43.6 | 9 | 5.2 | undecided |
| `ai-sdk/tools.recall` | sqlite, none | served | 8.75 | 11.2 |  | 249 | 40 | 4.6 | within |
| `ai-sdk/tools.recall` | postgres, none | served | 14.8 |  |  | 17.5 | 10 | 5.4 | undecided |
| `ai-sdk/tools.remember` | sqlite, files | served | 58.0 | 70.9 |  | 73.5 | 40 | 6.1 | within |
| `ai-sdk/tools.remember` | postgres, files | served | 75.1 |  |  | 102 | 8 | 5.0 | undecided |
| `cli/(no command)` |  | command | 1,799 |  |  | 1,852 | 3 | 6.3 | over |
| `cli/(unknown command)` |  | command | 1,804 |  |  | 1,809 | 3 | 6.3 | over |
| `cli/(unknown flag)` |  | command | 1,811 |  |  | 1,825 | 3 | 6.5 | over |
| `cli/--help` |  | command | 1,792 | 1,811 |  | 1,814 | 20 | 6.5 | over |
| `cli/-h` |  | command | 1,823 |  |  | 1,827 | 3 | 6.0 | over |
| `cli/<command> --help` |  | command | 1,799 |  |  | 1,874 | 3 | 6.2 | over |
| `cli/<command> -h` |  | command | 1,801 |  |  | 1,803 | 3 | 6.5 | over |
| `cli/audit export` | sqlite, none | whole | 10,915 |  |  | 11,263 | 3 | 6.5 | first output over |
| `cli/audit ropa` | sqlite, none | command | 1,884 |  |  | 1,895 | 3 | 6.9 | over |
| `cli/audit ropa` | postgres, none | command | 2,399 |  |  | 2,431 | 3 | 5.0 | over |
| `cli/audit verify` | sqlite, none | whole | 11,005 |  |  | 11,021 | 3 | 6.0 | first output over |
| `cli/audit verify` | postgres, none | whole | 13,258 |  |  | 13,414 | 3 | 4.6 | first output over |
| `cli/check` | sqlite, files | command | 1,937 |  |  | 1,957 | 3 | 8.2 | over |
| `cli/check` | postgres, files | command | 2,049 |  |  | 2,051 | 3 | 7.1 | over |
| `cli/discover` |  | command | 1,933 |  |  | 1,937 | 3 | 6.2 | over |
| `cli/doctor` | sqlite, files | command |  |  |  | 16,658 | 1 | 6.4 | over |
| `cli/doctor` | postgres, none | command | 5,873 |  |  | 6,335 | 3 | 5.6 | over |
| `cli/doctor#gateway` | sqlite, files | command |  |  |  | 16,301 | 1 | 5.9 | over |
| `cli/doctor#gateway` | postgres, none | command | 6,168 |  |  | 6,311 | 3 | 5.2 | over |
| `cli/doctor#serve` | sqlite, files | command |  |  |  | 15,895 | 1 | 5.6 | over |
| `cli/doctor#serve` | postgres, none | command | 5,942 |  |  | 5,970 | 3 | 5.5 | over |
| `cli/erase` | sqlite, files | whole | 2,047 |  |  | 2,063 | 3 | 4.6 | first output over |
| `cli/erase#reclaim` | sqlite, files | whole | 2,007 |  |  | 2,370 | 3 | 6.7 | first output over |
| `cli/events` | sqlite, none | command | 2,596 |  |  | 2,656 | 3 | 5.1 | over |
| `cli/events` | postgres, none | command | 2,992 |  |  | 3,017 | 3 | 6.3 | over |
| `cli/events#after` | sqlite, none | command | 2,619 |  |  | 2,717 | 3 | 6.0 | over |
| `cli/events#after` | postgres, none | command | 3,002 |  |  | 3,027 | 3 | 5.4 | over |
| `cli/events#attestations` | sqlite, none | command | 3,388 |  |  | 3,402 | 3 | 5.2 | over |
| `cli/events#attestations` | postgres, none | command | 3,832 |  |  | 3,861 | 3 | 5.7 | over |
| `cli/explain` | sqlite, none | command | 1,928 |  |  | 1,933 | 3 | 5.0 | over |
| `cli/explain` | postgres, none | command | 2,049 |  |  | 2,093 | 3 | 7.0 | over |
| `cli/explain --absent` | sqlite, files | command |  |  |  | 12,275 | 1 | 5.5 | over |
| `cli/explain --absent` | postgres, none | command | 2,134 |  |  | 2,140 | 3 | 7.4 | over |
| `cli/explain --absent#guard` | sqlite, files | command | 1,991 |  |  | 2,008 | 3 | 5.7 | over |
| `cli/explain --absent#guard` | postgres, none | command | 2,157 |  |  | 2,189 | 3 | 6.9 | over |
| `cli/export` | sqlite, none | whole | 2,873 |  |  | 2,889 | 3 | 4.9 | first output over |
| `cli/export --subject` | sqlite, none | whole | 3,554 |  |  | 3,564 | 3 | 4.8 | first output over |
| `cli/export#encrypted` | sqlite, none | whole | 3,888 |  |  | 3,972 | 3 | 5.4 | first output over |
| `cli/export#portable` | sqlite, none | whole | 2,866 |  |  | 2,922 | 3 | 4.9 | first output over |
| `cli/export#recipient` | sqlite, none | whole | 2,928 |  |  | 2,955 | 3 | 6.0 | first output over |
| `cli/grants` | sqlite, files | command | 2,478 |  |  | 2,519 | 3 | 6.1 | over |
| `cli/guard` | sqlite, files | command | 1,941 | 2,424 |  | 2,855 | 20 | 8.9 | over |
| `cli/guard` | postgres, none | command | 2,052 | 2,121 |  | 2,138 | 20 | 5.4 | over |
| `cli/guard stats` | sqlite, files | command | 1,819 |  |  | 1,836 | 3 | 7.7 | over |
| `cli/guard stats` | postgres, none | command | 1,819 |  |  | 1,855 | 3 | 7.5 | over |
| `cli/guard stats#slo` | sqlite, files | command | 1,837 |  |  | 1,880 | 3 | 7.5 | over |
| `cli/guard stats#slo` | postgres, none | command | 1,817 |  |  | 1,830 | 3 | 7.4 | over |
| `cli/guard#audience` | sqlite, files | command | 1,914 |  |  | 1,940 | 3 | 8.0 | over |
| `cli/guard#audience` | postgres, none | command | 2,139 |  |  | 2,243 | 3 | 5.5 | over |
| `cli/guard#batch` | sqlite, files | command | 1,927 |  |  | 1,932 | 3 | 7.7 | over |
| `cli/guard#batch` | postgres, none | command | 2,179 |  |  | 2,225 | 3 | 7.7 | over |
| `cli/guard#candidates` | sqlite, files | command | 1,873 |  |  | 1,901 | 3 | 7.8 | over |
| `cli/guard#candidates` | postgres, none | command | 2,077 |  |  | 2,172 | 3 | 7.4 | over |
| `cli/guard#deadline` | sqlite, files | command | 1,883 |  |  | 1,908 | 3 | 7.7 | over |
| `cli/guard#deadline` | postgres, none | command | 2,058 |  |  | 2,146 | 3 | 7.2 | over |
| `cli/guard#otlp` | sqlite, files | command | 1,942 |  |  | 1,950 | 3 | 7.7 | over |
| `cli/guard#otlp` | postgres, none | command | 2,121 |  |  | 2,144 | 3 | 7.3 | over |
| `cli/guard#server` | sqlite, files | command | 1,876 |  |  | 1,948 | 3 | 7.9 | over |
| `cli/guard#server` | postgres, none | command | 1,811 |  |  | 1,870 | 3 | 7.3 | over |
| `cli/guard#store` | sqlite, files | command |  |  |  | 12,486 | 1 | 8.1 | over |
| `cli/guard#store` | postgres, none | command | 2,146 |  |  | 2,171 | 3 | 5.3 | over |
| `cli/help` |  | command | 1,818 |  |  | 1,839 | 3 | 5.8 | over |
| `cli/help <command>` |  | command | 1,792 |  |  | 1,808 | 3 | 6.1 | over |
| `cli/hook install` | sqlite, files | command | 2,443 |  |  | 2,457 | 3 | 4.7 | over |
| `cli/hook install#codex` | sqlite, files | command | 2,425 |  |  | 2,445 | 3 | 5.4 | over |
| `cli/import` | sqlite, files | whole | 2,421 |  |  | 2,462 | 3 | 4.8 | first output over |
| `cli/import#claude` | sqlite, files | whole | 2,759 |  |  | 2,773 | 3 | 4.6 | first output over |
| `cli/key create` |  | command | 1,874 |  |  | 1,878 | 3 | 5.5 | over |
| `cli/key list` |  | command | 1,920 |  |  | 1,940 | 3 | 5.7 | over |
| `cli/key revoke` |  | command | 1,874 |  |  | 1,882 | 3 | 5.8 | over |
| `cli/lint` | sqlite, files | whole | 2,622 |  |  | 3,258 | 5 | 6.6 | first output over |
| `cli/lint` | postgres, none | whole | 2,961 |  |  | 2,974 | 3 | 5.4 | first output over |
| `cli/log checkpoint` | sqlite, none | whole | 5,909 |  |  | 6,320 | 3 | 6.6 | first output over |
| `cli/log rebuild` | sqlite, none | whole | 6,768 |  |  | 6,819 | 3 | 5.9 | first output over |
| `cli/log rebuild` | postgres, none | whole | 420,440 |  |  | 441,507 | 3 | 4.7 | first output over |
| `cli/log rebuild#fast` | sqlite, none | whole | 6,931 |  |  | 7,032 | 3* | 4.3 | first output over |
| `cli/log rebuild#fast` | postgres, none | whole | 392,611 |  |  | 411,423 | 3 | 4.7 | first output over |
| `cli/log rebuild#full` | sqlite, none | whole | 7,028 |  |  | 7,247 | 3* | 4.2 | first output over |
| `cli/log rebuild#full` | postgres, none | whole | 387,275 |  |  | 387,413 | 3 | 5.0 | first output over |
| `cli/log rollup` | sqlite, none | whole | 52,902 |  |  | 54,986 | 3 | 7.0 | first output over |
| `cli/log seal` | sqlite, none | whole | 1,870 |  |  | 1,892 | 3 | 6.7 | first output over |
| `cli/log verify` | sqlite, none | whole | 5,682 |  |  | 5,825 | 3 | 6.3 | first output over |
| `cli/log verify` | postgres, none | whole | 7,817 |  |  | 7,839 | 3 | 4.8 | first output over |
| `cli/log verify#projection` | sqlite, none | whole | 6,668 |  |  | 6,869 | 3 | 6.2 | first output over |
| `cli/log verify#projection` | postgres, none | whole | 14,254 |  |  | 14,504 | 3 | 4.6 | first output over |
| `cli/log verify#signed` | sqlite, none | whole | 5,739 |  |  | 5,850 | 3 | 6.2 | first output over |
| `cli/mcp install` | sqlite, files | command | 2,575 |  |  | 2,578 | 3 | 5.3 | over |
| `cli/mcp install#claude-desktop` | sqlite, files | command | 2,360 |  |  | 2,434 | 3 | 6.0 | over |
| `cli/mcp install#codex` | sqlite, files | command | 2,554 |  |  | 2,560 | 3 | 4.5 | over |
| `cli/mcp install#cursor` | sqlite, files | command | 2,783 |  |  | 3,661 | 3 | 7.1 | over |
| `cli/mcp install#devin` | sqlite, files | command | 2,383 |  |  | 2,443 | 3 | 6.4 | over |
| `cli/mcp install#gemini` | sqlite, files | command | 2,441 |  |  | 2,588 | 3 | 5.8 | over |
| `cli/mcp install#generic` | sqlite, files | command | 2,486 |  |  | 2,513 | 3 | 5.4 | over |
| `cli/mcp install#opencode` | sqlite, files | command | 2,362 |  |  | 2,379 | 3 | 5.9 | over |
| `cli/mcp install#vscode` | sqlite, files | command | 2,493 |  |  | 2,539 | 3 | 6.1 | over |
| `cli/operator-key create` | sqlite, none | command | 1,847 |  |  | 2,537 | 3 | 8.2 | over |
| `cli/operator-key rotate` | sqlite, none | command | 2,059 |  |  | 2,251 | 3 | 8.2 | over |
| `cli/policy` |  | command | 1,885 |  |  | 1,896 | 3 | 5.5 | over |
| `cli/policy diff` |  | command | 1,900 |  |  | 1,927 | 3 | 5.6 | over |
| `cli/policy history` | sqlite, none | command | 2,094 |  |  | 2,096 | 3 | 4.9 | over |
| `cli/policy history` | postgres, none | command | 2,126 |  |  | 2,135 | 3 | 5.6 | over |
| `cli/policy test` |  | command | 1,957 |  |  | 1,966 | 3 | 5.7 | over |
| `cli/promote` | sqlite, files | command | 4,847 |  |  | 4,952 | 3 | 8.1 | over |
| `cli/read` | sqlite, files | command | 22,771 |  |  | 22,933 | 3 | 6.1 | over |
| `cli/read` | postgres, files | command | 22,230 |  |  | 27,681 | 3 | 5.3 | over |
| `cli/read --item` | sqlite, files | command |  |  |  | 13,250 | 1 | 6.8 | over |
| `cli/read --item` | postgres, files | command |  |  |  | 12,855 | 1 | 4.9 | over |
| `cli/read#everything` | sqlite, files | command |  |  |  | 12,640 | 1 | 5.6 | over |
| `cli/read#everything` | postgres, files | command |  |  |  | 12,447 | 1 | 4.9 | over |
| `cli/read#letta` | sqlite | command | 2,073 |  |  | 2,081 | 3 | 7.2 | over |
| `cli/read#mcp-memory` | sqlite | command | 1,875 |  |  | 1,898 | 3 | 7.0 | over |
| `cli/read#purpose` | sqlite, files | command |  |  |  | 22,832 | 1 | 5.7 | over |
| `cli/read#purpose` | postgres, files | command |  |  |  | 22,489 | 1 | 4.8 | over |
| `cli/read#server` | sqlite, files | command |  |  |  | 22,376 | 1 | 6.7 | over |
| `cli/read#server` | postgres, none | command | 1,780 |  |  | 1,826 | 3 | 4.8 | over |
| `cli/retain` | sqlite, files | command | 1,987 |  |  | 2,008 | 3 | 4.6 | over |
| `cli/retain` | postgres, none | command | 2,039 |  |  | 2,054 | 3 | 5.5 | over |
| `cli/review approve` | sqlite, files | command | 4,487 |  |  | 4,542 | 3 | 6.3 | over |
| `cli/review list` | sqlite, files | command |  |  |  | 29,680 | 1 | 8.3 | over |
| `cli/review list` | postgres, none | command |  |  |  | 36,038 | 1 | 7.0 | over |
| `cli/review reject` | sqlite, files | command | 3,346 |  |  | 3,377 | 3 | 6.3 | over |
| `cli/scopes` | sqlite, files | command |  |  |  | 13,307 | 1 | 5.3 | over |
| `cli/scopes` | postgres, none | command | 2,103 |  |  | 2,133 | 3 | 5.5 | over |
| `cli/simulate` | sqlite, none | whole | 1,944 |  |  | 1,948 | 5 | 5.6 | first output over |
| `cli/simulate` | postgres, none | whole | 1,932 |  |  | 1,971 | 3 | 5.7 | first output over |
| `cli/supersede` | sqlite, files | command |  |  |  | 12,595 | 1 | 7.7 | over |
| `cli/supersede` | postgres, files | command |  |  |  | 12,728 | 1 | 6.9 | over |
| `cli/supersede#accept` | sqlite, files | command |  |  |  | 13,541 | 1 | 7.2 | over |
| `cli/twin disclosures` | sqlite, files | command | 7,634 |  |  | 7,656 | 3 | 5.1 | over |
| `cli/twin disclosures` | postgres, none | command |  |  |  | 8,551 | 1 | 5.3 | over |
| `cli/verify-receipt` | sqlite, files | whole | 1,855 |  |  | 2,228 | 5 | 6.4 | first output over |
| `cli/verify-receipt` | postgres, files | whole | 2,434 |  |  | 2,518 | 3 | 4.6 | first output over |
| `cli/who-can-read` | sqlite, files | command | 2,062 |  |  | 2,500 | 3 | 8.0 | over |
| `cli/who-can-read` | postgres, none | command | 2,051 |  |  | 2,063 | 3 | 5.3 | over |
| `cli/who-can-read#scope` | sqlite, files | command | 1,971 |  |  | 1,972 | 3 | 5.9 | over |
| `cli/who-can-read#scope` | postgres, none | command | 2,040 |  |  | 2,060 | 3 | 5.4 | over |
| `cli/write` | sqlite, files | command | 1,971 | 2,051 |  | 2,078 | 20 | 7.7 | over |
| `cli/write` | postgres, files | command | 2,163 | 2,258 |  | 2,265 | 20 | 7.3 | over |
| `cli/write#export` | sqlite, files | command | 2,031 |  |  | 2,348 | 3 | 7.0 | over |
| `cli/write#export` | postgres, files | command | 2,194 |  |  | 2,209 | 3 | 7.0 | over |
| `cli/write#letta` | sqlite | command | 2,646 |  |  | 3,249 | 3 | 8.3 | over |
| `cli/write#letta` | postgres | command | 2,606 |  |  | 3,276 | 3 | 7.2 | over |
| `cli/write#mcp-memory` | sqlite | command | 1,934 |  |  | 2,179 | 3 | 8.3 | over |
| `cli/write#mcp-memory` | postgres | command | 2,070 |  |  | 2,086 | 3 | 7.0 | over |
| `cli/write#server` | sqlite, files | command | 1,892 |  |  | 1,957 | 3 | 7.1 | over |
| `cli/write#server` | postgres, files | command | 1,903 |  |  | 1,927 | 3 | 6.9 | over |
| `console/control App.tsx/form.submit(grant-to)` | sqlite, files | console-key |  |  |  | 53,161 | 1* | 14.8 | over |
| `console/control App.tsx/form.submit(viewer-id)` | sqlite, none | console-key | 3,112 |  |  | 3,117 | 3 | 4.9 | over |
| `console/control App.tsx/grant-class` | sqlite, none | console-key | 12.4 |  |  | 17.2 | 5 | 5.2 | undecided |
| `console/control App.tsx/grant-expires` | sqlite, none | console-key | 12.3 |  |  | 15.5 | 5 | 5.2 | undecided |
| `console/control App.tsx/grant-mode` | sqlite, none | console-key | 15.1 |  |  | 22.5 | 5 | 5.2 | undecided |
| `console/control App.tsx/grant-remove` | sqlite, files | console-key |  |  |  | 57,841 | 1* | 14.6 | over |
| `console/control App.tsx/grant-to` | sqlite, none | console-key | 18.4 |  |  | 24.0 | 5 | 5.4 | undecided |
| `console/control App.tsx/key-form` | sqlite, none | console-key | 2,525 |  |  | 2,739 | 3 | 5.0 | over |
| `console/control App.tsx/key-input` | sqlite, none | console-key | 21.4 |  |  | 29.3 | 5 | 4.8 | undecided |
| `console/control App.tsx/viewer-id` | sqlite, none | console-key | 21.1 |  |  | 28.2 | 5 | 4.8 | undecided |
| `console/control App.tsx/viewer-level` | sqlite, none | console-key | 7.10 |  |  | 17.2 | 5 | 5.4 | undecided |
| `console/control App.tsx/viewer-memberships` | sqlite, none | console-key | 24.2 |  |  | 27.6 | 5 | 5.2 | undecided |
| `console/control EventTable.tsx/*filter-*` | sqlite, none | console-key | 26.8 |  |  | 28.9 | 5 | 4.9 | undecided |
| `console/control EventTable.tsx/*sort-*` | sqlite, none | console-key | 26.0 |  |  | 26.7 | 5 | 5.1 | undecided |
| `console/control EventTable.tsx/*timeline-row*` | sqlite, none | console-key | 21.1 |  |  | 23.1 | 5 | 5.2 | undecided |
| `console/control EventTable.tsx/*whose-chip*` | sqlite, none | console-key | 26.2 |  |  | 26.5 | 5 | 4.9 | undecided |
| `console/control Findings.tsx/*resolve-kind-*` | sqlite, none | console-key | 26.5 |  |  | 27.6 | 5 | 4.8 | undecided |
| `console/control Findings.tsx/form.submit(*resolve-kind-*)` | sqlite, none | console-key | 10.6 |  |  | 13.9 | 5 | 5.5 | undecided |
| `console/control Findings.tsx/resolve-confirm-no` | sqlite, none | console-key | 28.1 |  |  | 28.6 | 5 | 4.8 | undecided |
| `console/control Findings.tsx/resolve-model` | sqlite, none | console-key | 25.3 |  |  | 27.7 | 5 | 4.9 | undecided |
| `console/control Findings.tsx/resolve-ref` | sqlite, none | console-key | 23.8 |  |  | 30.7 | 5 | 5.0 | undecided |
| `console/control Findings.tsx/resolve-scope` | sqlite, none | console-key | 6.60 |  |  | 14.4 | 5 | 5.2 | undecided |
| `console/control Findings.tsx/resolve-session` | sqlite, none | console-key | 25.0 |  |  | 29.3 | 5 | 4.8 | undecided |
| `console/control ItemPage.tsx/button.click(ItemPage)` | sqlite, none | console-key | 27.6 |  |  | 28.5 | 5 | 5.2 | undecided |
| `console/control ItemPage.tsx/version-after` | sqlite, none | console-key | 3.90 |  |  | 17.7 | 5 | 5.2 | undecided |
| `console/control ItemPage.tsx/version-before` | sqlite, none | console-key | 2.40 |  |  | 12.5 | 5 | 5.5 | undecided |
| `console/control Knowledge.tsx/conflict-confirm-no` | sqlite, none | console-key | 26.8 |  |  | 27.9 | 5 | 5.0 | undecided |
| `console/control Knowledge.tsx/conflict-confirm-yes` | sqlite, files | console-key | 3,354 |  |  | 4,029 | 3* | 15.2 | over |
| `console/control Knowledge.tsx/conflict-retire` | sqlite, none | console-key | 25.3 |  |  | 26.3 | 5 | 5.8 | undecided |
| `console/control Knowledge.tsx/conflict-supersede` | sqlite, none | console-key | 25.1 |  |  | 25.6 | 5 | 5.5 | undecided |
| `console/control Knowledge.tsx/source` | sqlite, none | console-key | 2,351 |  |  | 2,366 | 3 | 5.0 | over |
| `console/control Latency.tsx/latency-stage` | sqlite, none | console-key | 13.1 |  |  | 30.2 | 5 | 5.3 | undecided |
| `console/control ProvenanceGraph.tsx/provenance-graph` | sqlite, none | console-key | 23.9 |  |  | 30.5 | 5 | 5.2 | undecided |
| `console/control Queue.tsx/form.submit(queue-approve)` | sqlite, none | console-key |  |  |  | 24,774 | 1 | 5.0 | over |
| `console/control Queue.tsx/queue-approve` | sqlite, files | console-key |  |  |  | 49,372 | 1* | 14.9 | over |
| `console/control Queue.tsx/queue-reason` | sqlite, none | console-key | 23.7 |  |  | 29.1 | 5 | 5.1 | undecided |
| `console/control ScopeDiff.tsx/*-kind*` | sqlite, none | console-key | 10.8 |  |  | 28.7 | 5 | 5.0 | undecided |
| `console/control ScopeDiff.tsx/form.submit(scope-diff-scope)` | sqlite, none | console-key | 579 |  |  | 587 | 3 | 4.9 | over |
| `console/control ScopeDiff.tsx/input.change(PointField)` | sqlite, none | console-key | 21.2 |  |  | 26.9 | 5 | 5.0 | undecided |
| `console/control ScopeDiff.tsx/scope-diff-scope` | sqlite, none | console-key | 3.00 |  |  | 26.9 | 5 | 4.8 | undecided |
| `console/control Told.tsx/told-panel-ask` | sqlite, none | console-key | 5,011 |  |  | 5,616 | 3 | 5.1 | over |
| `console/control ViewAs.tsx/view-as-form` | sqlite, none | console-key | 32.3 |  |  | 67.1 | 5 | 5.4 | undecided |
| `console/control ViewAs.tsx/view-as-id` | sqlite, none | console-key | 21.6 |  |  | 28.3 | 5 | 5.1 | undecided |
| `console/control ViewAs.tsx/view-as-k` | sqlite, none | console-key | 20.7 |  |  | 30.7 | 5 | 5.5 | undecided |
| `console/control ViewAs.tsx/view-as-level` | sqlite, none | console-key | 4.90 |  |  | 14.0 | 5 | 5.3 | undecided |
| `console/control ViewAs.tsx/view-as-memberships` | sqlite, none | console-key | 29.7 |  |  | 32.1 | 5 | 4.7 | undecided |
| `console/control ViewAs.tsx/view-as-purpose` | sqlite, none | console-key | 13.9 |  |  | 16.7 | 5 | 5.2 | undecided |
| `console/control ViewAs.tsx/view-as-question` | sqlite, none | console-key | 23.5 |  |  | 27.5 | 5 | 4.9 | undecided |
| `console/control WhoCanRead.tsx/who-can-read-ask` | sqlite, none | console-key | 25.5 |  |  | 26.4 | 5 | 5.3 | undecided |
| `console/control Withheld.tsx/withheld-minimum` | sqlite, none | console-key | 880 |  |  | 905 | 3 | 5.0 | over |
| `console/control console/DataTable.tsx/*-filter*` | sqlite, none | console-key | 21.6 |  |  | 29.8 | 5* | 4.4 | undecided |
| `console/control console/DataTable.tsx/button.click(sort)` | sqlite, none | console-key | 24.3 |  |  | 26.3 | 5* | 4.8 | undecided |
| `console/control console/DataTable.tsx/tr.click(DataTable)` | sqlite, none | console-key | 1,321 |  |  | 1,336 | 3* | 4.5 | over |
| `console/control console/Id.tsx/copy-id` | sqlite, none | console-key | 23.6 |  |  | 24.7 | 5* | 4.3 | undecided |
| `console/control console/Shell.tsx/a.click(Shell)` | sqlite, none | console-key | 32.4 |  |  | 34.1 | 5* | 4.5 | undecided |
| `console/control console/Shell.tsx/a.click(skip)` | sqlite, none | console-key | 19.4 |  |  | 31.3 | 5* | 4.5 | undecided |
| `console/control console/Shell.tsx/keys keys` | sqlite, none | console-key | 8.60 |  |  | 21.6 | 5 | 5.3 | undecided |
| `console/control console/Shell.tsx/keys onKey` | sqlite, none | console-key | 23.5 |  |  | 27.6 | 5* | 4.5 | undecided |
| `console/control console/Shell.tsx/menu` | sqlite, none | console-key | 26.6 |  |  | 27.4 | 5* | 4.5 | undecided |
| `console/control console/Shell.tsx/palette-input` | sqlite, none | console-key | 16.1 |  |  | 30.3 | 5 | 5.0 | undecided |
| `console/control console/Shell.tsx/palette-open` | sqlite, none | console-key | 26.6 |  |  | 27.4 | 5* | 4.9 | undecided |
| `console/control console/Shell.tsx/palette-option` | sqlite, none | console-key | 26.6 |  |  | 27.5 | 5 | 5.8 | undecided |
| `console/control console/Shell.tsx/refresh` | sqlite, none | console-key |  |  |  | 26,869 | 1* | 4.4 | over |
| `console/first decisions` | sqlite, none | console-first |  |  |  | 26,422 | 1 | 5.0 | over |
| `console/first diff` | sqlite, none | console-first | 718 |  |  | 763 | 13 | 5.0 | over |
| `console/first findings` | sqlite, none | console-first | 758 |  |  | 866 | 3 | 5.2 | over |
| `console/first item` | sqlite, none | console-first | 1,843 |  |  | 1,953 | 3 | 5.0 | over |
| `console/first knowledge` | sqlite, none | console-first | 850 |  |  | 895 | 3 | 5.4 | over |
| `console/first latency` | sqlite, none | console-first | 128 | 143 |  | 151 | 20 | 5.3 | within |
| `console/first log` | sqlite, none | console-first |  |  |  | 14,285 | 1 | 5.2 | over |
| `console/first overview` | sqlite, files | console-first |  |  |  | 26,569 | 1 | 5.0 | over |
| `console/first queue` | sqlite, none | console-first |  |  |  | 25,690 | 1 | 5.2 | over |
| `console/first told` | sqlite, none | console-first |  |  |  | 9,675 | 1 | 4.9 | over |
| `console/first view-as` | sqlite, none | console-first | 105 | 119 |  | 125 | 20 | 5.2 | within |
| `console/first withheld` | sqlite, none | console-first | 1,050 |  |  | 1,110 | 3 | 5.0 | over |
| `console/first workspace` | sqlite, files | console-first |  |  |  | 13,098 | 1 | 5.0 | over |
| `console/page decisions` | sqlite, files | console-page |  |  |  | 27,257 | 1 | 5.0 | over |
| `console/page diff` | sqlite, files | console-page | 639 |  |  | 639 | 3 | 5.1 | over |
| `console/page findings` | sqlite, files | console-page | 664 |  |  | 672 | 3 | 4.8 | over |
| `console/page item` | sqlite, files | console-page |  |  |  | 11,867 | 1 | 4.9 | over |
| `console/page knowledge` | sqlite, files | console-page | 758 |  |  | 769 | 3 | 5.1 | over |
| `console/page latency` | sqlite, files | console-page | 27.6 |  |  | 34.4 | 10 | 5.4 | undecided |
| `console/page log` | sqlite, files | console-page |  |  |  | 15,109 | 1 | 5.1 | over |
| `console/page overview` | sqlite, files | console-page |  |  |  | 27,146 | 1 | 5.1 | over |
| `console/page queue` | sqlite, files | console-page |  |  |  | 25,474 | 1 | 5.1 | over |
| `console/page told` | sqlite, files | console-page | 5,524 |  |  | 5,683 | 3 | 4.9 | over |
| `console/page view-as` | sqlite, files | console-page | 16.0 |  |  | 22.2 | 10 | 5.0 | undecided |
| `console/page withheld` | sqlite, files | console-page | 946 |  |  | 989 | 3 | 4.9 | over |
| `console/page workspace` | sqlite, files | console-page |  |  |  | 12,860 | 1 | 5.1 | over |
| `hook/claude-code` |  | hook | 2,379 | 2,448 |  | 2,699 | 20 | 6.7 | over |
| `hook/claude-code#blocked` | sqlite, files | hook | 4,807 |  |  | 4,897 | 3 | 6.0 | over |
| `hook/claude-code#blocked` | postgres, files | hook | 5,156 |  |  | 6,328 | 3 | 4.5 | over |
| `hook/claude-code#blocked-write` | sqlite, files | hook | 5,679 |  |  | 6,159 | 3 | 7.0 | over |
| `hook/claude-code#blocked-write` | postgres, files | hook | 5,093 |  |  | 5,178 | 3 | 5.9 | over |
| `hook/claude-code#edit` |  | hook | 2,379 |  |  | 2,384 | 3 | 6.8 | over |
| `hook/claude-code#long` |  | hook | 2,396 |  |  | 2,410 | 3 | 7.0 | over |
| `hook/claude-code#own-tool` |  | hook | 2,374 |  |  | 2,379 | 3 | 6.5 | over |
| `hook/claude-code#powershell` |  | hook | 2,402 |  |  | 2,428 | 3 | 6.8 | over |
| `hook/claude-code#read` |  | hook | 2,375 |  |  | 2,397 | 3 | 7.0 | over |
| `hook/claude-code#write` |  | hook | 2,349 |  |  | 2,389 | 3 | 6.6 | over |
| `hook/codex` |  | hook | 2,386 | 2,446 |  | 2,471 | 20 | 6.2 | over |
| `hook/codex#blocked` | sqlite, files | hook | 4,711 |  |  | 4,749 | 3 | 6.2 | over |
| `hook/codex#blocked` | postgres, files | hook | 5,109 |  |  | 7,702 | 3 | 6.7 | over |
| `hook/codex#blocked-patch` | sqlite, files | hook | 4,668 |  |  | 5,083 | 3 | 6.0 | over |
| `hook/codex#blocked-patch` | postgres, files | hook | 5,180 |  |  | 5,191 | 3 | 4.6 | over |
| `hook/codex#patch` |  | hook | 2,401 |  |  | 2,406 | 3 | 6.0 | over |
| `hook/codex#powershell` |  | hook | 2,370 |  |  | 2,386 | 3 | 6.2 | over |
| `hook/decide` |  | hook | 2,321 |  |  | 2,362 | 3 | 5.7 | over |
| `hook/late` | sqlite, files | hook | 2,419 |  |  | 2,608 | 3 | 6.0 | over |
| `hook/late` | postgres, files | hook | 2,632 |  |  | 2,689 | 3 | 4.7 | over |
| `hook/record` | sqlite, files | hook | 2,372 |  |  | 2,631 | 3 | 6.6 | over |
| `hook/record` | postgres, files | hook | 2,646 |  |  | 2,662 | 3 | 4.5 | over |
| `http/GET /health` | sqlite, files | served | 0.42 | 0.53 |  | 0.60 | 40 | 5.9 | within |
| `http/GET /health` | postgres, none | served | 0.42 | 0.49 |  | 0.78 | 20 | 5.1 | within |
| `http/GET /policy` | sqlite, files | served | 0.43 | 0.70 |  | 0.83 | 40 | 5.8 | within |
| `http/GET /policy` | postgres, none | served | 0.58 | 0.79 |  | 0.83 | 20 | 4.9 | within |
| `http/GET /viewer` | sqlite, files | served | 0.42 | 0.49 |  | 0.49 | 40 | 5.9 | within |
| `http/GET /viewer` | postgres, none | served | 0.49 | 0.73 |  | 1.41 | 20 | 5.1 | within |
| `http/POST /acts/plan` | sqlite, files | served | 0.73 | 1.11 |  | 16.1 | 40 | 5.9 | within |
| `http/POST /acts/plan` | postgres, none | served | 1.26 | 1.95 |  | 2.39 | 20 | 5.1 | within |
| `http/POST /approvals` | sqlite, files | served |  |  |  | 26,320 | 1 | 6.0 | over |
| `http/POST /approvals` | postgres, none | served |  |  |  | 35,828 | 1 | 4.6 | over |
| `http/POST /approvals/approve` | sqlite, files | served | 2,223 |  |  | 2,247 | 3 | 5.9 | over |
| `http/POST /approvals/approve` | postgres, files | served | 2,917 |  |  | 3,003 | 3 | 4.7 | over |
| `http/POST /approvals/refuse` | sqlite, files | served | 1,126 |  |  | 1,153 | 3 | 5.9 | over |
| `http/POST /approvals/refuse` | postgres, none | served | 1,622 |  |  | 1,627 | 3 | 4.8 | over |
| `http/POST /audit/export` | sqlite, files | whole | 13,391 |  |  | 13,635 | 3 | 5.8 | first output over |
| `http/POST /audit/export` | postgres, none | whole | 15,910 |  |  | 15,942 | 3 | 4.6 | first output over |
| `http/POST /bypass` | sqlite, files | served | 2.42 | 4.05 |  | 11.8 | 40 | 5.9 | within |
| `http/POST /bypass` | postgres, none | served | 3.98 | 5.78 |  | 14.9 | 20 | 5.1 | within |
| `http/POST /diff` | sqlite, files | served | 587 |  |  | 598 | 3 | 6.0 | over |
| `http/POST /diff` | postgres, none | served | 815 |  |  | 848 | 3 | 4.6 | over |
| `http/POST /erase` | sqlite, files | whole | 90.2 |  |  | 90.9 | 3 | 5.7 | first output within |
| `http/POST /erase` | postgres, files | whole | 127 |  |  | 160 | 3 | 4.8 | first output within |
| `http/POST /events` | sqlite, files | served | 612 |  |  | 614 | 3 | 6.0 | over |
| `http/POST /events` | postgres, none | served | 835 |  |  | 855 | 3 | 4.6 | over |
| `http/POST /events/attestations` | sqlite, files | served | 590 |  |  | 609 | 3 | 6.0 | over |
| `http/POST /events/attestations` | postgres, none | served | 838 |  |  | 848 | 3 | 4.6 | over |
| `http/POST /explain-absent` | sqlite, files | served |  |  |  | 10,318 | 1 | 6.0 | over |
| `http/POST /explain-absent` | postgres, none | served | 69.7 | 75.2 |  | 90.3 | 20 | 4.6 | within |
| `http/POST /explain/{readId}` | sqlite, files | served | 4.43 | 23.3 |  | 29.7 | 40 | 6.0 | within |
| `http/POST /explain/{readId}` | postgres, none | served | 13.4 | 31.1 |  | 31.1 | 20 | 4.6 | within |
| `http/POST /export` | sqlite, files | whole | 561 |  |  | 625 | 5 | 6.0 | first output over |
| `http/POST /export` | postgres, none | whole | 818 |  |  | 841 | 3 | 4.6 | first output over |
| `http/POST /export/subject` | sqlite, files | whole | 1,132 |  |  | 1,166 | 5 | 6.0 | first output over |
| `http/POST /export/subject` | postgres, none | whole | 1,656 |  |  | 1,739 | 3 | 4.6 | first output over |
| `http/POST /findings` | sqlite, files | served | 602 |  |  | 613 | 3 | 5.8 | over |
| `http/POST /findings` | postgres, none | served | 788 |  |  | 875 | 3 | 4.9 | over |
| `http/POST /findings/resolve` | sqlite, files | served | 1,339 |  |  | 1,351 | 3 | 5.9 | over |
| `http/POST /findings/resolve` | postgres, files | served | 1,730 |  |  | 1,785 | 3 | 4.7 | over |
| `http/POST /grants` | sqlite, files | served | 64.6 |  |  | 78.8 | 3 | 5.9 | undecided |
| `http/POST /grants` | postgres, files | served | 75.0 |  |  | 76.3 | 3 | 4.7 | undecided |
| `http/POST /guard` | sqlite, files | guard | 10.1 | 14.9 | 21.8 | 34.7 | 100 | 5.6 | over |
| `http/POST /guard` | postgres, none | guard | 14.3 | 16.9 | 19.7 | 24.7 | 100 | 4.6 | over |
| `http/POST /guard#audience` | sqlite, files | guard | 5.32 | 10.8 | 21.9 | 23.0 | 100 | 5.6 | within |
| `http/POST /guard#audience` | postgres, none | guard | 11.8 | 15.7 | 16.9 | 17.0 | 100 | 4.6 | over |
| `http/POST /guard#batch` | sqlite, files | guard | 52.0 | 56.1 | 56.2 | 56.3 | 104 | 5.8 | over |
| `http/POST /guard#batch` | postgres, none | guard | 130 | 144 | 144 | 144 | 104 | 4.7 | over |
| `http/POST /guard#candidates` | sqlite, files | guard | 5.64 | 13.6 | 30.3 | 32.6 | 100 | 5.6 | within |
| `http/POST /guard#candidates` | postgres, none | guard | 11.8 | 13.6 | 17.5 | 18.0 | 100 | 4.6 | over |
| `http/POST /guard#deadline` | sqlite, files | guard | 9.25 | 14.7 | 20.8 | 24.6 | 100 | 5.6 | within |
| `http/POST /guard#deadline` | postgres, none | guard | 14.3 | 17.0 | 18.6 | 18.9 | 100 | 4.6 | over |
| `http/POST /guard#export` | sqlite, none | guard | 9.73 | 13.6 | 28.3 | 278 | 100 | 5.7 | within |
| `http/POST /guard#export` | postgres, none | guard | 15.4 | 17.2 | 19.7 | 23.0 | 100 | 4.5 | over |
| `http/POST /guard#jwt` | sqlite, none | guard | 10.7 | 20.2 | 36.3 | 231 | 100 | 5.5 | over |
| `http/POST /guard#jwt` | postgres, none | guard | 15.8 | 18.7 | 21.1 | 30.8 | 100 | 4.4 | over |
| `http/POST /guard#key` | sqlite, files | guard | 10.00 | 17.4 | 30.1 | 36.2 | 100 | 5.6 | within |
| `http/POST /guard#key` | postgres, none | guard | 15.0 | 17.0 | 19.1 | 19.7 | 100 | 4.4 | over |
| `http/POST /guard#key-first` | sqlite, files | guard | 78.8 |  |  | 80.5 | 3 | 5.7 | over |
| `http/POST /guard#key-first` | postgres, none | guard | 115 |  |  | 117 | 3 | 4.6 | over |
| `http/POST /guard#noninterference` | sqlite, none | guard | 10.8 | 15.6 | 24.0 | 203 | 100 | 5.3 | over |
| `http/POST /guard#noninterference` | postgres, none | guard | 15.3 | 17.2 | 19.0 | 22.2 | 100 | 4.3 | over |
| `http/POST /guard#purpose` | sqlite, files | guard | 8.88 | 18.4 | 29.6 | 37.8 | 100 | 5.6 | within |
| `http/POST /guard#purpose` | postgres, none | guard | 13.7 | 16.3 | 17.4 | 18.4 | 100 | 4.6 | over |
| `http/POST /guard#store` | sqlite, none | guard | 14.4 | 23.8 | 47.9 | 259 | 100 | 5.3 | over |
| `http/POST /guard#store` | postgres, none | guard | 24.3 | 29.6 | 31.4 | 33.9 | 100 | 4.5 | over |
| `http/POST /guard/stats` | sqlite, files | served | 0.58 | 0.79 |  | 0.95 | 40 | 5.6 | within |
| `http/POST /guard/stats` | postgres, none | served | 0.64 | 0.72 |  | 0.72 | 20 | 4.6 | within |
| `http/POST /guard/view-as` | sqlite, files | served | 4.47 | 6.14 |  | 13.8 | 40 | 5.6 | within |
| `http/POST /guard/view-as` | postgres, none | served | 15.4 | 26.4 |  | 31.5 | 20 | 4.4 | within |
| `http/POST /guard/withheld` | sqlite, files | served | 978 |  |  | 6,933 | 3 | 5.6 | over |
| `http/POST /guard/withheld` | postgres, none | served | 1,086 |  |  | 1,138 | 3 | 4.6 | over |
| `http/POST /items` | sqlite, files | served | 63.4 | 80.2 |  | 263 | 40 | 5.6 | within |
| `http/POST /items` | postgres, files | served | 67.2 | 85.3 |  | 90.8 | 20 | 4.7 | within |
| `http/POST /items/check` | sqlite, files | served | 0.94 | 1.07 |  | 1.13 | 40 | 5.6 | within |
| `http/POST /items/check` | postgres, none | served | 3.18 | 4.06 |  | 4.12 | 20 | 4.6 | within |
| `http/POST /items/import` | sqlite, files | served | 60.4 | 76.8 |  | 151 | 40 | 5.9 | within |
| `http/POST /items/import` | postgres, files | served | 65.5 | 79.8 |  | 84.8 | 20 | 4.7 | within |
| `http/POST /keys/record` | sqlite, files | served | 49.6 |  |  | 58.8 | 3 | 5.8 | undecided |
| `http/POST /keys/record` | postgres, none | served | 70.3 |  |  | 72.3 | 3 | 4.8 | undecided |
| `http/POST /knowledge/conflicts` | sqlite, files | served | 592 |  |  | 600 | 3 | 5.8 | over |
| `http/POST /knowledge/conflicts` | postgres, none | served | 782 |  |  | 792 | 3 | 4.9 | over |
| `http/POST /knowledge/conflicts/resolve` | sqlite, files | served | 1,322 |  |  | 1,340 | 3 | 5.9 | over |
| `http/POST /knowledge/conflicts/resolve` | postgres, files | served | 1,704 |  |  | 1,733 | 3 | 4.7 | over |
| `http/POST /knowledge/lineage` | sqlite, files | served | 655 |  |  | 677 | 3 | 5.8 | over |
| `http/POST /knowledge/lineage` | postgres, none | served | 843 |  |  | 850 | 3 | 4.9 | over |
| `http/POST /knowledge/sources` | sqlite, files | served | 99.9 | 107 |  | 110 | 40 | 5.8 | over |
| `http/POST /knowledge/sources` | postgres, none | served | 124 | 137 |  | 140 | 20 | 4.9 | over |
| `http/POST /lint` | sqlite, files | whole | 568 |  |  | 602 | 5 | 5.8 | first output over |
| `http/POST /lint` | postgres, none | whole | 787 |  |  | 797 | 3 | 4.9 | first output over |
| `http/POST /policy/diff` | sqlite, files | served | 1.04 | 1.25 |  | 1.52 | 40 | 5.8 | within |
| `http/POST /policy/diff` | postgres, none | served | 1.12 | 1.35 |  | 2.18 | 20 | 4.9 | within |
| `http/POST /policy/history` | sqlite, files | served | 136 | 142 |  | 146 | 37 | 5.8 | over |
| `http/POST /policy/history` | postgres, none | served | 73.8 | 78.8 |  | 81.1 | 20 | 4.9 | within |
| `http/POST /policy/test` | sqlite, files | served | 0.77 | 1.01 |  | 1.15 | 40 | 5.8 | within |
| `http/POST /policy/test` | postgres, none | served | 0.84 | 1.24 |  | 1.35 | 20 | 4.9 | within |
| `http/POST /promote` | sqlite, files | served | 2,316 |  |  | 2,359 | 3 | 5.9 | over |
| `http/POST /promote` | postgres, files | served | 3,201 |  |  | 3,253 | 3 | 4.7 | over |
| `http/POST /read` | sqlite, files | served | 21,953 |  |  | 29,235 | 3 | 5.6 | over |
| `http/POST /read` | postgres, none | served | 46.3 | 62.7 |  | 63.2 | 20 | 4.6 | within |
| `http/POST /read#everything` | sqlite, files | served |  |  |  | 10,858 | 1 | 5.6 | over |
| `http/POST /read#everything` | postgres, none | served | 108 | 126 |  | 131 | 20 | 4.6 | over |
| `http/POST /read/{itemId}` | sqlite, files | served |  |  |  | 10,581 | 1 | 5.6 | over |
| `http/POST /read/{itemId}` | postgres, none | served | 10.3 | 12.1 |  | 21.3 | 20 | 4.6 | within |
| `http/POST /retain` | sqlite, files | served | 3.25 | 4.24 |  | 6.68 | 40 | 6.0 | within |
| `http/POST /retain` | postgres, none | served | 8.64 | 10.3 |  | 17.9 | 20 | 4.6 | within |
| `http/POST /scopes` | sqlite, files | served |  |  |  | 10,601 | 1 | 6.0 | over |
| `http/POST /scopes` | postgres, none | served | 65.9 | 80.8 |  | 82.6 | 20 | 4.6 | within |
| `http/POST /simulate` | sqlite, files | whole | 20.4 |  |  | 22.4 | 5 | 5.8 | first output within |
| `http/POST /simulate` | postgres, none | whole | 23.8 |  |  | 25.4 | 3 | 4.9 | first output within |
| `http/POST /supersede` | sqlite, files | served |  |  |  | 14,875 | 1 | 5.8 | over |
| `http/POST /supersede` | postgres, none | served | 121 | 126 |  | 127 | 20 | 4.9 | over |
| `http/POST /twin/disclosures` | sqlite, files | served | 5,344 |  |  | 5,523 | 3 | 5.9 | over |
| `http/POST /twin/disclosures` | postgres, none | served | 6,463 |  |  | 6,745 | 3 | 4.9 | over |
| `http/POST /who-can-read/item` | sqlite, files | served | 0.85 | 1.04 |  | 1.18 | 40 | 6.0 | within |
| `http/POST /who-can-read/item` | postgres, none | served | 3.01 | 4.15 |  | 6.67 | 20 | 4.6 | within |
| `http/POST /who-can-read/scope` | sqlite, files | served | 0.71 | 0.84 |  | 0.93 | 40 | 6.0 | within |
| `http/POST /who-can-read/scope` | postgres, none | served | 1.45 | 1.97 |  | 2.24 | 20 | 4.6 | within |
| `http/gateway get HEALTH_PATH` | sqlite, files | served | 0.41 | 0.60 |  | 0.68 | 40 | 6.1 | within |
| `http/gateway get HEALTH_PATH` | postgres, none | served | 0.43 | 0.63 |  | 0.65 | 20 | 4.8 | within |
| `http/gateway notFound` | sqlite, files | served | 0.45 | 0.53 |  | 0.54 | 40 | 6.1 | within |
| `http/gateway notFound` | postgres, none | served | 0.52 | 0.61 |  | 0.65 | 20 | 4.8 | within |
| `http/gateway post CHAT_PATH` | sqlite, files | gateway | 12.5 | 17.2 |  | 168 | 40 | 6.1 | no limit |
| `http/gateway post CHAT_PATH` | postgres, none | gateway | 19.5 |  |  | 21.5 | 3 | 4.8 | no limit |
| `http/gateway post CHAT_PATH#strict` | sqlite, files | gateway | 12.0 | 14.6 |  | 24.7 | 40 | 6.1 | no limit |
| `http/gateway post CHAT_PATH#strict` | postgres, none | gateway | 17.3 |  |  | 18.1 | 3 | 4.8 | no limit |
| `http/gateway post CHAT_PATH#whole` | sqlite, files | gateway | 12.1 | 15.0 |  | 25.2 | 40 | 6.1 | no limit |
| `http/gateway post CHAT_PATH#whole` | postgres, none | gateway | 18.2 |  |  | 18.5 | 3 | 4.8 | no limit |
| `http/mcp all MCP_PATH` | sqlite, files | served | 1.94 | 3.00 |  | 8.39 | 40 | 5.9 | within |
| `http/mcp all MCP_PATH` | postgres, none | served | 2.10 | 2.83 |  | 3.93 | 20 | 4.6 | within |
| `http/serve get path` | sqlite, files | served | 0.41 | 0.55 |  | 0.59 | 40 | 5.6 | within |
| `http/serve get path` | postgres, none | served | 0.41 | 0.58 |  | 0.71 | 20 | 4.4 | within |
| `http/serve notFound` | sqlite, files | served | 0.40 | 0.47 |  | 0.49 | 40 | 5.9 | within |
| `http/serve notFound` | postgres, none | served | 0.42 | 0.46 |  | 0.48 | 20 | 5.1 | within |
| `http/serve on ["GET", "HEAD"] "*"` | sqlite, files | served | 1.81 | 2.22 |  | 3.18 | 40 | 5.9 | within |
| `http/serve on ["GET", "HEAD"] "*"` | postgres, none | served | 1.89 | 2.38 |  | 3.71 | 20 | 5.1 | within |
| `kit/check` | sqlite, files | served | 0.95 | 1.91 |  | 5.03 | 40 | 5.2 | within |
| `kit/check` | postgres, files | served | 4.51 | 5.27 |  | 5.27 | 20 | 5.2 | within |
| `kit/explain` | sqlite, none | served | 4.44 | 5.28 |  | 8.58 | 40 | 5.7 | within |
| `kit/explain` | postgres, none | served | 7.13 | 7.98 |  | 8.81 | 20 | 5.3 | within |
| `kit/get` | sqlite, none | served | 4.75 | 7.34 |  | 9.53 | 40 | 6.1 | within |
| `kit/get` | postgres, none | served | 13.5 |  |  | 16.0 | 10 | 5.2 | undecided |
| `kit/recall` | sqlite, files | served |  |  |  | 20,659 | 1 | 5.0 | over |
| `kit/recall` | postgres, none | served | 47.5 |  |  | 51.9 | 9 | 5.1 | undecided |
| `kit/recall#guard` | sqlite, files | guard | 7.60 | 10.4 | 12.5 | 16.1 | 100 | 4.9 | within |
| `kit/recall#guard` | postgres, none | guard | 15.1 | 23.8 | 26.0 | 28.3 | 100 | 6.1 | over |
| `kit/remember` | sqlite, files | served | 55.9 | 71.0 |  | 73.9 | 40 | 4.8 | within |
| `kit/remember` | postgres, files | served | 67.4 |  |  | 80.6 | 9 | 5.8 | undecided |
| `kit/scopes` | sqlite, none | served | 52.3 | 57.7 |  | 66.5 | 40 | 5.1 | within |
| `kit/scopes` | postgres, none | served | 69.5 |  |  | 75.4 | 8 | 5.1 | undecided |
| `mcp/agent/engram_audit_export` | sqlite, none | whole | 13,459 |  |  | 14,089 | 3 | 6.4 | first output over |
| `mcp/agent/engram_audit_ropa` | sqlite, none | served | 3.14 | 3.80 |  | 5.83 | 40 | 6.5 | within |
| `mcp/agent/engram_audit_verify` | sqlite, none | whole | 9,375 |  |  | 9,560 | 3 | 6.5 | first output over |
| `mcp/agent/engram_discover` | sqlite, none | served | 120 | 126 |  | 129 | 40 | 6.5 | over |
| `mcp/agent/engram_doctor` | sqlite, none | served | 2,201 |  |  | 6,227 | 3 | 6.5 | over |
| `mcp/agent/engram_gateway_probe` | sqlite, none | gateway | 13.6 | 16.3 |  | 49.7 | 40 | 6.1 | no limit |
| `mcp/agent/engram_hook_install` | sqlite, none | served | 32.8 |  |  | 34.8 | 3 | 6.4 | undecided |
| `mcp/agent/engram_install` | sqlite, none | served | 27.7 | 29.6 |  | 31.0 | 40 | 6.5 | within |
| `mcp/agent/engram_key_create` | sqlite, none | served | 88.5 |  |  | 97.2 | 3 | 6.4 | undecided |
| `mcp/agent/engram_key_list` | sqlite, none | served | 10.4 | 11.6 |  | 15.7 | 40 | 6.5 | within |
| `mcp/agent/engram_key_revoke` | sqlite, none | served | 38.2 |  |  | 38.5 | 3 | 6.4 | undecided |
| `mcp/agent/engram_log_checkpoint` | sqlite, none | whole | 3,968 |  |  | 3,972 | 3 | 6.4 | first output over |
| `mcp/agent/engram_log_rebuild` | sqlite, none | whole | 4,852 |  |  | 5,007 | 5 | 6.5 | first output over |
| `mcp/agent/engram_log_rollup` | sqlite, none | whole | 50,914 |  |  | 51,351 | 3 | 6.4 | first output over |
| `mcp/agent/engram_log_seal` | sqlite, none | whole | 89.2 |  |  | 104 | 3 | 6.0 | first output within |
| `mcp/agent/engram_log_verify` | sqlite, none | whole | 3,931 |  |  | 4,112 | 5 | 6.5 | first output over |
| `mcp/agent/engram_operator_key_create` | sqlite, none | served | 55.9 |  |  | 59.7 | 3 | 6.4 | undecided |
| `mcp/agent/engram_operator_key_rotate` | sqlite, none | served | 111 |  |  | 113 | 3 | 6.0 | over |
| `mcp/agent/engram_signing_key_create` | sqlite, none | served | 54.7 |  |  | 55.9 | 3 | 6.4 | undecided |
| `mcp/agent/engram_verify_receipt` | sqlite, files | whole | 43.5 |  |  | 51.9 | 5 | 6.1 | first output within |
| `mcp/agent/initialize` | sqlite, files | served | 0.20 | 0.33 |  | 0.96 | 40 | 5.4 | within |
| `mcp/agent/initialize` | postgres, none | served | 0.17 | 0.32 |  | 0.38 | 20 | 4.4 | within |
| `mcp/agent/memory_approvals` | sqlite, none | served |  |  |  | 25,981 | 1 | 5.4 | over |
| `mcp/agent/memory_approve` | sqlite, files | served |  |  |  | 108,747 | 1 | 7.2 | over |
| `mcp/agent/memory_check` | sqlite, none | served | 1.12 | 1.78 |  | 3.85 | 40 | 4.8 | within |
| `mcp/agent/memory_conflicts` | sqlite, none | served | 587 |  |  | 595 | 3 | 5.4 | over |
| `mcp/agent/memory_context` | sqlite, none | served |  |  |  | 26,202 | 1 | 4.8 | over |
| `mcp/agent/memory_diff` | sqlite, none | served | 609 |  |  | 629 | 3 | 5.4 | over |
| `mcp/agent/memory_erase` | sqlite, files | whole | 68.1 |  |  | 70.2 | 3 | 6.0 | first output within |
| `mcp/agent/memory_events` | sqlite, none | served | 610 |  |  | 636 | 3 | 4.8 | over |
| `mcp/agent/memory_explain` | sqlite, none | served | 10.6 | 13.1 |  | 26.6 | 40 | 4.8 | within |
| `mcp/agent/memory_export` | sqlite, none | whole | 603 |  |  | 653 | 5 | 5.4 | first output over |
| `mcp/agent/memory_export_subject` | sqlite, none | whole | 1,275 |  |  | 1,322 | 3 | 6.4 | first output over |
| `mcp/agent/memory_findings` | sqlite, none | served | 600 |  |  | 610 | 3 | 5.4 | over |
| `mcp/agent/memory_get` | sqlite, none | served | 5.21 | 8.14 |  | 8.21 | 40 | 4.8 | within |
| `mcp/agent/memory_grants` | sqlite, files | served | 1,434 |  |  | 1,441 | 3 | 7.2 | over |
| `mcp/agent/memory_guard` | sqlite, files | guard | 10.7 | 19.5 | 24.7 | 29.8 | 100 | 5.4 | over |
| `mcp/agent/memory_guard` | postgres, none | guard | 15.3 | 17.3 | 22.7 | 24.8 | 100 | 4.4 | over |
| `mcp/agent/memory_guard_stats` | sqlite, none | served | 1.25 | 2.64 |  | 4.76 | 40 | 4.8 | within |
| `mcp/agent/memory_import` | sqlite, files | whole | 448 |  |  | 467 | 3 | 7.2 | first output within |
| `mcp/agent/memory_lineage` | sqlite, none | served | 662 |  |  | 685 | 3 | 5.4 | over |
| `mcp/agent/memory_lint` | sqlite, none | whole | 567 |  |  | 573 | 5 | 5.4 | first output over |
| `mcp/agent/memory_policy` | sqlite, none | served | 0.46 | 0.68 |  | 4.87 | 40 | 5.4 | within |
| `mcp/agent/memory_policy_diff` | sqlite, none | served | 4.26 | 5.96 |  | 6.75 | 40 | 6.5 | within |
| `mcp/agent/memory_policy_history` | sqlite, none | served | 133 | 142 |  | 143 | 38 | 5.4 | over |
| `mcp/agent/memory_policy_test` | sqlite, none | served | 0.71 | 1.00 |  | 1.29 | 40 | 5.4 | within |
| `mcp/agent/memory_promote` | sqlite, files | served |  |  |  | 51,181 | 1 | 7.2 | over |
| `mcp/agent/memory_read` | sqlite, files | served | 21,465 |  |  | 26,476 | 3 | 5.4 | over |
| `mcp/agent/memory_read` | postgres, none | served | 39.7 | 46.1 |  | 51.7 | 20 | 4.4 | within |
| `mcp/agent/memory_reject` | sqlite, none | served |  |  |  | 53,567 | 1 | 6.4 | over |
| `mcp/agent/memory_resolve_conflict` | sqlite, files | served | 2,513 |  |  | 2,584 | 3 | 7.2 | over |
| `mcp/agent/memory_resolve_finding` | sqlite, files | served | 2,609 |  |  | 2,684 | 3 | 7.2 | over |
| `mcp/agent/memory_retain` | sqlite, none | served | 4.29 | 5.50 |  | 11.6 | 40 | 5.4 | within |
| `mcp/agent/memory_simulate` | sqlite, none | whole | 37.9 |  |  | 38.9 | 5 | 4.8 | first output within |
| `mcp/agent/memory_sources` | sqlite, none | served | 101 | 109 |  | 113 | 40 | 5.4 | over |
| `mcp/agent/memory_supersede` | sqlite, none | served | 98.8 | 107 |  | 115 | 40 | 4.8 | over |
| `mcp/agent/memory_view_as` | sqlite, none | served | 4.62 | 7.57 |  | 14.2 | 40 | 4.8 | within |
| `mcp/agent/memory_who_can_read` | sqlite, none | served | 0.70 | 1.05 |  | 1.70 | 40 | 4.8 | within |
| `mcp/agent/memory_why_not` | sqlite, none | served | 53.5 | 61.6 |  | 65.3 | 40 | 4.8 | within |
| `mcp/agent/memory_withheld_counts` | sqlite, none | served | 892 |  |  | 898 | 3 | 4.8 | over |
| `mcp/agent/memory_write` | sqlite, files | served | 64.4 | 80.5 |  | 89.5 | 40 | 5.4 | within |
| `mcp/agent/memory_write` | postgres, files | served | 64.9 | 82.2 |  | 83.3 | 20 | 4.6 | within |
| `mcp/agent/ping` | sqlite, none | served | 0.17 | 0.27 |  | 0.90 | 40 | 6.5 | within |
| `mcp/agent/prompt engram_audit_item` | sqlite, none | served | 0.21 | 0.30 |  | 0.34 | 40 | 6.1 | within |
| `mcp/agent/prompt engram_correct_fact` | sqlite, none | served | 0.22 | 0.40 |  | 0.68 | 40 | 6.1 | within |
| `mcp/agent/prompt engram_orient` | sqlite, none | served | 0.20 | 0.32 |  | 0.38 | 40 | 6.1 | within |
| `mcp/agent/prompt engram_recall_before_acting` | sqlite, none | served | 0.21 | 0.47 |  | 0.71 | 40 | 6.1 | within |
| `mcp/agent/prompt engram_remember` | sqlite, none | served | 0.21 | 0.27 |  | 0.49 | 40 | 6.1 | within |
| `mcp/agent/prompt engram_review_queue` | sqlite, none | served | 0.18 | 0.30 |  | 0.40 | 40 | 4.4 | within |
| `mcp/agent/prompts/list` | sqlite, none | served | 0.22 | 0.29 |  | 0.31 | 40 | 6.1 | within |
| `mcp/agent/resource context` | sqlite, none | served |  |  |  | 26,468 | 1 | 6.1 | over |
| `mcp/agent/resource item` | sqlite, none | served | 4.41 | 6.22 |  | 14.5 | 40 | 6.1 | within |
| `mcp/agent/resource policy` | sqlite, none | served | 0.54 | 0.76 |  | 0.86 | 40 | 6.1 | within |
| `mcp/agent/resource skill` | sqlite, none | served | 0.54 | 0.68 |  | 0.91 | 40 | 6.1 | within |
| `mcp/agent/resource skill-reference` | sqlite, none | served | 0.85 | 1.16 |  | 4.14 | 40 | 6.1 | within |
| `mcp/agent/resources/list` | sqlite, none | served | 0.19 | 0.40 |  | 0.58 | 40 | 6.5 | within |
| `mcp/agent/resources/templates/list` | sqlite, none | served | 0.21 | 0.36 |  | 0.42 | 40 | 6.1 | within |
| `mcp/agent/tools/list` | sqlite, files | served | 1.01 | 1.17 |  | 1.23 | 40 | 5.4 | within |
| `mcp/agent/tools/list` | postgres, none | served | 0.94 | 1.44 |  | 2.93 | 20 | 4.4 | within |
| `mcp/agent/twin_disclosures` | sqlite, none | served | 5,305 |  |  | 5,496 | 3 | 6.5 | over |
| `mcp/c7/initialize` | sqlite, files | served | 0.21 | 0.32 |  | 3.79 | 40 | 5.8 | within |
| `mcp/c7/initialize` | postgres, none | served | 0.16 | 0.29 |  | 0.62 | 20 | 4.7 | within |
| `mcp/c7/memory_approvals` | sqlite, none | served | 1,633 |  |  | 1,642 | 3 | 5.9 | over |
| `mcp/c7/memory_approve` | sqlite, files | served | 1,678 |  |  | 1,680 | 3 | 5.8 | over |
| `mcp/c7/memory_explain` | sqlite, none | served | 8.32 | 12.4 |  | 12.8 | 40 | 5.9 | within |
| `mcp/c7/memory_read` | sqlite, files | served |  |  |  | 20,910 | 1 | 5.8 | over |
| `mcp/c7/memory_read` | postgres, none | served | 39.2 | 47.8 |  | 48.3 | 20 | 4.7 | within |
| `mcp/c7/memory_reject` | sqlite, none | served | 1,049 |  |  | 1,108 | 3 | 5.9 | over |
| `mcp/c7/memory_simulate` | sqlite, none | whole | 20.8 |  |  | 29.5 | 5 | 5.9 | first output within |
| `mcp/c7/memory_supersede` | sqlite, none | served | 95.0 | 101 |  | 103 | 40 | 5.9 | over |
| `mcp/c7/memory_why_not` | sqlite, none | served | 54.0 | 58.6 |  | 59.2 | 40 | 6.1 | within |
| `mcp/c7/memory_write` | sqlite, files | served | 60.3 | 75.0 |  | 207 | 40 | 5.8 | within |
| `mcp/c7/memory_write` | postgres, files | served | 65.6 | 80.0 |  | 84.9 | 20 | 4.5 | within |
| `mcp/c7/ping` | sqlite, none | served | 0.19 | 0.28 |  | 0.47 | 40 | 5.9 | within |
| `mcp/c7/tools/list` | sqlite, files | served | 0.22 | 0.33 |  | 0.49 | 40 | 5.8 | within |
| `mcp/c7/tools/list` | postgres, none | served | 0.22 | 0.32 |  | 0.46 | 20 | 4.7 | within |
| `mcp/http/initialize` | sqlite, files | served | 1.57 | 3.44 |  | 3.76 | 40 | 4.6 | within |
| `mcp/http/initialize` | postgres, none | served | 2.04 | 3.01 |  | 4.85 | 20 | 4.6 | within |
| `mcp/http/memory_guard` | sqlite, files | guard | 11.4 | 15.5 | 18.0 | 68.5 | 100 | 4.6 | over |
| `mcp/http/memory_guard` | postgres, none | guard | 16.0 | 19.5 | 21.7 | 24.9 | 100 | 4.6 | over |
| `mcp/http/memory_read` | sqlite, files | served |  |  |  | 22,018 | 1 | 4.6 | over |
| `mcp/http/memory_read` | postgres, none | served | 40.5 | 47.6 |  | 55.6 | 20 | 4.6 | within |
| `mcp/http/memory_write` | sqlite, files | served | 65.3 | 83.2 |  | 97.0 | 40 | 4.6 | within |
| `mcp/http/memory_write` | postgres, files | served | 66.5 | 80.6 |  | 82.9 | 20 | 4.7 | within |
| `mcp/http/tools/list` | sqlite, files | served | 1.57 | 3.84 |  | 24.4 | 40 | 4.6 | within |
| `mcp/http/tools/list` | postgres, none | served | 1.64 | 2.28 |  | 3.08 | 20 | 4.6 | within |
| `mcp/noninterference/memory_guard` | sqlite, none | guard | 10.7 | 14.7 | 20.4 | 22.1 | 100 | 4.3 | over |
| `mcp/noninterference/memory_read` | sqlite, none | served | 17.5 | 25.0 |  | 224 | 40 | 4.3 | within |
| `mcp/over a server/initialize` | sqlite, none | served | 0.26 | 0.60 |  | 0.82 | 40 | 5.7 | within |
| `mcp/over a server/memory_guard` | sqlite, none | guard | 10.4 | 14.2 | 20.9 | 26.1 | 100 | 5.7 | over |
| `mcp/over a server/memory_read` | sqlite, none | served | 17.2 | 34.1 |  | 229 | 40 | 5.7 | within |
| `mcp/over a server/memory_write` | sqlite, files | served | 64.7 | 82.8 |  | 162 | 40 | 5.3 | within |
| `mcp/over a server/tools/list` | sqlite, none | served | 1.01 | 1.19 |  | 2.23 | 40 | 5.7 | within |
| `pi/before_agent_start` | sqlite, files | guard | 12.2 | 17.4 | 24.6 | 242 | 100 | 4.3 | over |
| `pi/before_agent_start` | postgres, none | guard | 42.4 | 49.3 | 52.4 | 52.8 | 100 | 5.0 | over |
| `pi/context` | sqlite, none | served | 0.01 | 0.04 |  | 0.05 | 40 | 4.3 | within |
| `pi/context` | postgres, none | served | 0.01 | 0.03 |  | 0.04 | 20 | 4.4 | within |
| `pi/load` | sqlite, files | start | 10.9 | 13.8 |  | 14.4 | 20 | 4.7 | within |
| `pi/load` | postgres, none | start | 177 |  |  | 186 | 3 | 4.6 | undecided |
| `pi/memory_explain` | sqlite, none | served | 2.75 | 3.38 |  | 9.79 | 40 | 4.3 | within |
| `pi/memory_explain` | postgres, none | served | 5.35 | 7.04 |  | 7.38 | 20 | 4.5 | within |
| `pi/memory_read` | sqlite, none | served | 11.5 | 18.3 |  | 322 | 40 | 4.8 | within |
| `pi/memory_read` | postgres, none | served | 39.3 |  |  | 47.9 | 9 | 5.0 | undecided |
| `pi/memory_simulate` | sqlite, files | whole | 19.7 |  |  | 23.3 | 5 | 4.5 | first output within |
| `pi/memory_simulate` | postgres, files | whole | 19.0 |  |  | 20.0 | 3 | 4.6 | first output within |
| `pi/memory_write` | sqlite, files | served | 63.5 | 75.5 |  | 85.8 | 40 | 4.5 | within |
| `pi/memory_write` | postgres, files | served | 89.0 |  |  | 96.9 | 8 | 4.7 | undecided |
| `pi/session_before_compact` | sqlite, none | served | 0.01 | 0.04 |  | 0.05 | 40 | 4.6 | within |
| `pi/session_before_compact` | postgres, none | served | 0.01 | 0.12 |  | 0.12 | 20 | 4.5 | within |
| `pi/session_before_tree` | sqlite, none | served | 0.01 | 0.05 |  | 0.20 | 40 | 4.7 | within |
| `pi/session_before_tree` | postgres, none | served | 0.01 | 0.04 |  | 0.04 | 20 | 4.6 | within |
| `pi/session_shutdown` | sqlite, none | served | 1.11 |  |  | 1.14 | 3 | 4.8 | undecided |
| `pi/session_shutdown` | postgres, none | served | 5.19 |  |  | 5.33 | 3 | 4.6 | undecided |
| `pi/tool_call` | sqlite, none | served | 0.60 | 1.39 |  | 3.26 | 40 | 4.4 | within |
| `pi/tool_call` | postgres, none | served | 0.70 | 1.76 |  | 2.13 | 20 | 4.5 | within |
| `pi/tool_call#blocked` | sqlite, none | served | 3.41 | 5.20 |  | 6.08 | 40 | 4.9 | within |
| `pi/tool_call#blocked` | postgres, none | served | 9.96 |  |  | 18.6 | 10 | 4.7 | undecided |
| `pi/user_bash` | sqlite, none | served | 0.35 | 0.56 |  | 0.70 | 40 | 4.6 | within |
| `pi/user_bash` | postgres, none | served | 0.40 | 0.57 |  | 0.64 | 20 | 4.6 | within |
| `plane/approvals` | sqlite, files | served |  |  |  | 25,514 | 1 | 4.6 | over |
| `plane/approvals` | postgres, none | served |  |  |  | 34,549 | 1 | 7.3 | over |
| `plane/changeGrants` | sqlite, files | served | 118 |  |  | 120 | 3 | 4.6 | over |
| `plane/changeGrants` | postgres, files | served | 128 |  |  | 128 | 3 | 5.0 | over |
| `plane/checkWrite` | sqlite, files | served | 0.27 | 0.51 |  | 1.40 | 40 | 5.7 | within |
| `plane/checkWrite` | postgres, none | served | 2.65 | 3.42 |  | 3.61 | 20 | 4.9 | within |
| `plane/events` | sqlite, files | whole | 529 |  |  | 599 | 5 | 4.5 | first output over |
| `plane/events` | postgres, none | whole | 702 |  |  | 718 | 3 | 7.0 | first output over |
| `plane/expireRequests` | sqlite, files | served | 512 |  |  | 561 | 3 | 4.6 | over |
| `plane/expireRequests` | postgres, none | served | 723 |  |  | 771 | 3 | 7.3 | over |
| `plane/explain` | sqlite, files | served | 1.66 | 2.50 |  | 3.19 | 40 | 4.2 | within |
| `plane/explain` | postgres, none | served | 3.88 | 5.10 |  | 6.17 | 20 | 7.1 | within |
| `plane/explainAbsent` | sqlite, files | served |  |  |  | 10,285 | 1 | 4.7 | over |
| `plane/explainAbsent` | postgres, none | served | 66.5 | 80.7 |  | 84.5 | 20 | 7.1 | within |
| `plane/export` | sqlite, files | whole | 609 |  |  | 656 | 5 | 4.4 | first output over |
| `plane/export` | postgres, none | whole | 788 |  |  | 833 | 3 | 7.1 | first output over |
| `plane/guard` | sqlite, files | guard | 7.46 | 11.2 | 14.5 | 18.1 | 100 | 4.5 | within |
| `plane/guard` | postgres, none | guard | 12.6 | 15.8 | 19.3 | 19.4 | 100 | 5.3 | over |
| `plane/importAsPerson` | sqlite, files | served | 60.4 | 73.7 |  | 287 | 40 | 4.4 | within |
| `plane/importAsPerson` | postgres, files | served | 74.6 |  |  | 96.3 | 8 | 4.9 | undecided |
| `plane/lint` | sqlite, files | whole | 598 |  |  | 676 | 5 | 4.5 | first output over |
| `plane/lint` | postgres, none | whole | 778 |  |  | 804 | 3 | 7.2 | first output over |
| `plane/listScopes` | sqlite, files | served | 52.6 | 59.4 |  | 68.3 | 40 | 4.2 | within |
| `plane/listScopes` | postgres, none | served | 67.4 |  |  | 81.3 | 9 | 5.1 | undecided |
| `plane/planPersonAct` | sqlite, files | served | 0.06 | 0.14 |  | 0.35 | 40 | 5.1 | within |
| `plane/planPersonAct` | postgres, none | served | 0.55 | 0.68 |  | 0.85 | 20 | 4.9 | within |
| `plane/promote` | sqlite, files | served | 2,329 |  |  | 2,362 | 3 | 4.5 | over |
| `plane/promote` | postgres, files | served | 3,142 |  |  | 3,173 | 3 | 5.0 | over |
| `plane/read` | sqlite, files | served |  |  |  | 10,231 | 1 | 5.5 | over |
| `plane/read` | postgres, files | served |  |  |  | 10,305 | 1 | 4.8 | over |
| `plane/readById` | sqlite, files | served | 4.31 | 7.29 |  | 8.78 | 40 | 5.2 | within |
| `plane/readById` | postgres, none | served | 13.2 |  |  | 15.4 | 10 | 5.1 | undecided |
| `plane/recordBypass` | sqlite, files | served | 2.70 | 4.36 |  | 4.59 | 40 | 4.5 | within |
| `plane/recordBypass` | postgres, none | served | 4.70 |  |  | 5.23 | 10 | 7.1 | undecided |
| `plane/recordKey` | sqlite, files | served | 28.7 |  |  | 30.7 | 3 | 4.5 | undecided |
| `plane/recordKey` | postgres, none | served | 19.4 |  |  | 19.4 | 3 | 5.1 | undecided |
| `plane/refuse` | sqlite, files | served | 1,122 |  |  | 1,126 | 3 | 4.6 | over |
| `plane/refuse` | postgres, none | served | 1,597 |  |  | 1,609 | 3 | 7.4 | over |
| `plane/retain` | sqlite, files | served | 2.57 | 3.50 |  | 3.90 | 40 | 4.9 | within |
| `plane/retain` | postgres, none | served | 8.52 | 10.1 |  | 11.4 | 20 | 7.2 | within |
| `plane/simulate` | sqlite, files | whole | 21.7 |  |  | 22.9 | 5 | 4.6 | first output within |
| `plane/simulate` | postgres, none | whole | 19.0 |  |  | 20.8 | 3 | 7.0 | first output within |
| `plane/viewAs` | sqlite, files | served | 4.10 | 6.63 |  | 8.56 | 40 | 4.6 | within |
| `plane/viewAs` | postgres, none | served | 18.6 |  |  | 20.9 | 10 | 5.0 | undecided |
| `plane/whoCanRead` | sqlite, files | served | 0.06 | 0.22 |  | 0.45 | 40 | 4.7 | within |
| `plane/whoCanRead` | postgres, none | served | 1.13 | 1.57 |  | 1.62 | 20 | 7.1 | within |
| `plane/whoCanReadItem` | sqlite, files | served | 0.15 | 0.44 |  | 0.62 | 40 | 4.5 | within |
| `plane/whoCanReadItem` | postgres, none | served | 3.09 | 3.45 |  | 3.52 | 20 | 7.2 | within |
| `plane/write` | sqlite, files | served | 57.5 | 73.5 |  | 79.5 | 40 | 4.8 | within |
| `plane/write` | postgres, files | served | 73.5 |  |  | 96.1 | 8 | 5.0 | undecided |
| `process/gateway#start` | sqlite, files | start | 2,084 |  |  | 2,136 | 3 | 4.7 | over |
| `process/gateway#start` | postgres, none | start | 2,422 |  |  | 2,423 | 3 | 4.8 | over |
| `process/gateway#stop` | sqlite, none | start | 43.6 |  |  | 288 | 6 | 4.6 | undecided |
| `process/gateway#stop` | postgres, none | start | 57.3 |  |  | 57.8 | 3 | 4.5 | undecided |
| `process/gateway#stop-busy` | sqlite, none | start | 73.9 |  |  | 265 | 6 | 4.4 | undecided |
| `process/gateway#stop-busy` | postgres, none | start | 78.2 |  |  | 79.0 | 3 | 5.0 | undecided |
| `process/mcp#start` | sqlite, files | start | 2,588 | 2,617 |  | 2,624 | 20 | 4.8 | over |
| `process/mcp#start` | postgres, none | start | 2,766 | 2,860 |  | 2,873 | 20 | 4.7 | over |
| `process/mcp#start-c7` | sqlite, files | start |  |  |  | 27,001 | 1 | 4.7 | over |
| `process/mcp#start-c7` | postgres, none | start | 2,767 |  |  | 2,777 | 3 | 4.7 | over |
| `process/mcp#start-http` | sqlite, files | start | 2,692 |  |  | 2,717 | 3 | 4.8 | over |
| `process/mcp#start-http` | postgres, none | start | 2,941 |  |  | 2,972 | 3 | 5.0 | over |
| `process/mcp#stop` | sqlite, none | start | 33.7 |  |  | 36.4 | 9 | 4.4 | undecided |
| `process/mcp#stop` | postgres, none | start | 37.8 |  |  | 48.4 | 3 | 4.6 | undecided |
| `process/mcp#stop-busy` | sqlite, none | start | 47.8 |  |  | 174 | 9 | 5.0 | undecided |
| `process/mcp#stop-busy` | postgres, none | start | 38.0 |  |  | 44.5 | 3 | 4.5 | undecided |
| `process/serve#start` | sqlite, files | start | 2,038 | 2,077 |  | 2,084 | 20 | 4.9 | over |
| `process/serve#start` | postgres, none | start | 2,367 | 2,404 |  | 2,408 | 20 | 4.8 | over |
| `process/serve#start-with-keys` | sqlite, files | start | 2,066 |  |  | 2,079 | 3 | 4.9 | over |
| `process/serve#start-with-keys` | postgres, none | start | 2,391 |  |  | 2,442 | 3 | 4.8 | over |
| `process/serve#stop` | sqlite, none | start | 44.8 |  |  | 259 | 6 | 4.4 | undecided |
| `process/serve#stop` | postgres, none | start | 52.2 |  |  | 57.4 | 3 | 4.4 | undecided |
| `process/serve#stop-busy` | sqlite, none | start | 59.2 |  |  | 284 | 6 | 4.9 | undecided |
| `process/serve#stop-busy` | postgres, none | start | 69.1 |  |  | 70.4 | 3 | 4.5 | undecided |
| `process/tui#start` | sqlite, files | tui-first | 2,284 | 2,320 |  | 2,331 | 20 | 4.9 | over |
| `process/tui#start-first-run` |  | tui-first | 2,204 |  |  | 2,309 | 3 | 5.8 | over |
| `process/tui#start-line` | sqlite, files | tui-first | 2,237 |  |  | 2,243 | 3 | 6.1 | over |
| `process/tui#stop` | sqlite, none | tui-first | 40.1 |  |  | 40.4 | 6 | 5.0 | undecided |
| `store/fake/delete` |  | served | 0.06 |  |  | 0.08 | 3 | 4.6 | undecided |
| `store/fake/deleteIf` |  | served | 0.12 |  |  | 0.14 | 3 | 4.5 | undecided |
| `store/fake/history` |  | served | 0.01 | 0.02 |  | 0.06 | 40 | 5.8 | within |
| `store/fake/list` |  | served | 61.0 | 67.8 |  | 73.4 | 40 | 4.4 | within |
| `store/fake/read` |  | served | 0.01 | 0.02 |  | 0.03 | 40 | 4.6 | within |
| `store/fake/search` |  | served | 1.06 | 1.34 |  | 3.23 | 40 | 4.5 | within |
| `store/fake/write` |  | served | 0.03 | 0.08 |  | 0.13 | 40 | 4.8 | within |
| `store/files/delete` |  | served | 22.3 |  |  | 23.8 | 3 | 4.5 | undecided |
| `store/files/deleteIf` |  | served | 28.2 |  |  | 35.2 | 3 | 4.8 | undecided |
| `store/files/derivedFields` |  | served | 0.00 | 0.01 |  | 0.02 | 40 | 4.5 | within |
| `store/files/diagnostics` |  | served | 0.00 | 0.00 |  | 0.01 | 40 | 4.3 | within |
| `store/files/list` |  | served |  |  |  | 10,134 | 1 | 4.6 | over |
| `store/files/read` |  | served | 9.61 | 15.2 |  | 17.4 | 40 | 4.6 | within |
| `store/files/search` |  | served |  |  |  | 10,255 | 1 | 4.8 | over |
| `store/files/write` |  | served | 54.2 | 65.7 |  | 67.9 | 40 | 4.8 | within |
| `store/letta/delete` |  | served | 253 |  |  | 265 | 3 | 5.3 | over |
| `store/letta/deleteIf` |  | served | 350 |  |  | 443 | 3 | 6.6 | over |
| `store/letta/diagnostics` |  | served | 0.00 | 0.01 |  | 0.01 | 40 | 5.5 | within |
| `store/letta/history` |  | served | 278 |  |  | 287 | 3 | 5.6 | over |
| `store/letta/list` |  | served | 25.5 | 37.9 |  | 71.9 | 40 | 6.5 | within |
| `store/letta/read` |  | served | 1.23 | 3.16 |  | 3.81 | 40 | 5.3 | within |
| `store/letta/search` |  | served | 46.4 | 53.7 |  | 55.8 | 40 | 5.3 | within |
| `store/letta/write` |  | served | 349 |  |  | 354 | 3 | 5.7 | over |
| `store/mcp-memory/delete` |  | served | 6.99 |  |  | 8.09 | 3 | 4.5 | undecided |
| `store/mcp-memory/deleteIf` |  | served | 6.49 |  |  | 7.84 | 3 | 4.8 | undecided |
| `store/mcp-memory/derivedFields` |  | served | 0.00 | 0.01 |  | 0.01 | 40 | 4.4 | within |
| `store/mcp-memory/diagnostics` |  | served | 0.00 | 0.01 |  | 0.01 | 40 | 4.6 | within |
| `store/mcp-memory/list` |  | served | 1.49 | 2.15 |  | 5.34 | 40 | 4.6 | within |
| `store/mcp-memory/read` |  | served | 2.62 | 4.01 |  | 6.26 | 40 | 4.6 | within |
| `store/mcp-memory/search` |  | served | 5.05 | 8.75 |  | 9.09 | 40 | 4.6 | within |
| `store/mcp-memory/write` |  | served | 6.13 | 9.19 |  | 10.4 | 40 | 4.6 | within |
| `store/mem0/delete` |  | served | 0.88 |  |  | 0.91 | 3 | 4.5 | undecided |
| `store/mem0/deleteIf` |  | served | 0.98 |  |  | 0.98 | 3 | 4.4 | undecided |
| `store/mem0/list` |  | served | 1.39 | 2.23 |  | 7.70 | 40 | 4.4 | within |
| `store/mem0/read` |  | served | 0.03 | 0.07 |  | 0.10 | 40 | 4.4 | within |
| `store/mem0/search` |  | served | 3.06 | 5.03 |  | 5.44 | 40 | 4.6 | within |
| `store/mem0/write` |  | served | 1.54 | 2.31 |  | 7.98 | 40 | 4.5 | within |
| `store/sealed files/delete` |  | served | 6.17 |  |  | 6.81 | 3 | 4.8 | undecided |
| `store/sealed files/list` |  | served | 108 | 126 |  | 135 | 40 | 4.6 | over |
| `store/sealed files/read` |  | served | 1.89 | 3.66 |  | 3.99 | 40 | 4.4 | within |
| `store/sealed files/write` |  | served | 5.56 | 7.18 |  | 7.63 | 40 | 4.4 | within |
| `store/sealed letta/delete` |  | served | 240 |  |  | 342 | 3 | 5.3 | over |
| `store/sealed letta/list` |  | served | 22.8 | 29.9 |  | 32.9 | 40 | 5.3 | within |
| `store/sealed letta/read` |  | served | 1.79 | 2.83 |  | 3.96 | 40 | 5.2 | within |
| `store/sealed letta/write` |  | served | 423 |  |  | 440 | 3 | 5.4 | over |
| `task/background adoption` | sqlite, files | whole | 9,813 |  |  | 9,926 | 3 | 4.6 | first output over |
| `task/background adoption` | postgres, files | whole | 9,547 |  |  | 9,631 | 3 | 5.4 | first output over |
| `task/background adoption#first` | sqlite, files | whole | 12,240 |  |  | 12,585 | 3 | 4.8 | first output over |
| `task/background adoption#first` | postgres, files | whole | 15,687 |  |  | 15,774 | 3 | 5.2 | first output over |
| `task/decision export` | sqlite, files | served | 0.42 | 0.53 |  | 0.99 | 40 | 4.6 | within |
| `task/decision export` | postgres, none | served | 0.91 | 1.11 |  | 1.17 | 20 | 4.5 | within |
| `task/membership watch` | sqlite, files | served | 0.04 | 0.07 |  | 0.11 | 40 | 4.4 | within |
| `task/membership watch` | postgres, none | served | 0.05 | 0.10 |  | 0.15 | 20 | 4.8 | within |
| `task/migrations at open` | sqlite, files | whole | 2.57 |  |  | 3.63 | 3 | 4.6 | first output within |
| `task/migrations at open` | postgres, none | whole | 18.8 |  |  | 19.8 | 3 | 4.7 | first output within |
| `task/migrations at open#current` | sqlite, files | served | 0.15 |  |  | 0.15 | 3 | 4.4 | undecided |
| `task/migrations at open#current` | postgres, none | served | 1.45 |  |  | 1.53 | 3 | 4.8 | undecided |
| `task/policy recorded at open` | sqlite, files | served | 0.10 | 0.23 |  | 0.25 | 40 | 4.5 | within |
| `task/policy recorded at open` | postgres, none | served | 1.03 | 1.16 |  | 1.32 | 20 | 4.9 | within |
| `task/retention sweep` | sqlite, files | served | 2.48 | 4.39 |  | 5.45 | 40 | 4.4 | within |
| `task/retention sweep` | postgres, none | served | 7.84 | 9.20 |  | 9.87 | 20 | 4.6 | within |
| `task/sync before a read` | sqlite, files | served |  |  |  | 14,982 | 1 | 4.6 | over |
| `task/sync before a read` | postgres, files | served |  |  |  | 10,606 | 1 | 6.9 | over |
| `task/sync before a read#changed` | sqlite, files | served |  |  |  | 10,249 | 1 | 4.7 | over |
| `task/sync before a read#changed` | postgres, files | served |  |  |  | 10,173 | 1 | 6.7 | over |
| `task/terminal log check` | sqlite, files | command | 1,966 |  |  | 1,995 | 3 | 4.4 | over |
| `task/terminal log check` | postgres, none | command | 2,092 |  |  | 2,096 | 3 | 4.8 | over |
| `task/text index built at open` | sqlite, files | whole | 536 |  |  | 548 | 3 | 4.6 | first output over |
| `task/text index built at open` | postgres, none | whole | 2,319 |  |  | 2,420 | 3 | 4.6 | first output over |
| `task/workspace opened` | sqlite, files | start | 11.7 | 16.6 |  | 18.1 | 20 | 4.4 | within |
| `task/workspace opened` | postgres, none | start | 184 |  |  | 187 | 3 | 4.5 | undecided |
| `task/workspace opened#shred` | sqlite, files | start | 12.1 | 19.7 |  | 23.8 | 20 | 4.8 | within |
| `task/workspace opened#shred` | postgres, none | start | 177 |  |  | 188 | 3 | 4.8 | undecided |
| `tui/button data.ts/button:audit-export` | sqlite, none | tui-key | 33.3 |  |  | 34.5 | 5 | 7.3 | undecided |
| `tui/button data.ts/button:audit-ropa` | sqlite, none | tui-key | 32.2 |  |  | 32.7 | 5 | 7.3 | undecided |
| `tui/button data.ts/button:audit-verify` | sqlite, none | tui-key | 32.9 |  |  | 34.9 | 5 | 7.3 | undecided |
| `tui/button data.ts/button:checkpoint` | sqlite, none | tui-key | 32.5 |  |  | 33.1 | 5 | 7.3 | undecided |
| `tui/button data.ts/button:erase` | sqlite, none | tui-key | 28.0 |  |  | 33.8 | 5 | 7.3 | undecided |
| `tui/button data.ts/button:new` | sqlite, none | tui-key | 32.0 |  |  | 32.7 | 5 | 7.3 | undecided |
| `tui/button data.ts/button:rebuild` | sqlite, none | tui-key | 32.9 |  |  | 33.7 | 5 | 7.7 | undecided |
| `tui/button data.ts/button:revoke` | sqlite, none | tui-key | 40.4 |  |  | 41.7 | 5* | 12.2 | undecided |
| `tui/button data.ts/button:rollup` | sqlite, none | tui-key | 32.6 |  |  | 33.8 | 5 | 7.7 | undecided |
| `tui/button data.ts/button:seal` | sqlite, none | tui-key | 32.6 |  |  | 33.2 | 5 | 7.4 | undecided |
| `tui/button data.ts/button:subject-export` | sqlite, none | tui-key | 33.2 |  |  | 33.6 | 5 | 7.4 | undecided |
| `tui/button data.ts/button:verify-receipt` | sqlite, none | tui-key | 32.1 |  |  | 32.5 | 5 | 7.4 | undecided |
| `tui/button events.ts/button:policy-diff` | sqlite, none | tui-key | 32.9 |  |  | 33.4 | 5 | 7.8 | undecided |
| `tui/button events.ts/button:policy-history` | sqlite, none | tui-key | 32.1 |  |  | 32.7 | 5 | 7.8 | undecided |
| `tui/button events.ts/button:policy-test` | sqlite, none | tui-key | 32.7 |  |  | 33.2 | 5 | 7.8 | undecided |
| `tui/button grants.ts/class` | sqlite, none | tui-key | 31.8 |  |  | 32.5 | 5 | 7.0 | undecided |
| `tui/button grants.ts/mode` | sqlite, none | tui-key | 32.0 |  |  | 34.2 | 5 | 7.0 | undecided |
| `tui/button grants.ts/send` | sqlite, files | tui-key |  |  |  | 50.4 | 2* | 13.3 | undecided |
| `tui/button machine.ts/button:operator-key-create` | sqlite, none | tui-key | 34.3 |  |  | 34.5 | 5 | 7.7 | undecided |
| `tui/button machine.ts/button:operator-key-rotate` | sqlite, none | tui-key | 33.1 |  |  | 33.4 | 5 | 7.7 | undecided |
| `tui/button rich.ts/advanced` | sqlite, none | tui-key | 33.7 |  |  | 33.8 | 5 | 7.7 | undecided |
| `tui/button serve.ts/button:key` | sqlite, none | tui-key | 32.3 |  |  | 33.1 | 5 | 7.7 | undecided |
| `tui/button setup.ts/button:copy` | sqlite, none | tui-key | 31.7 |  |  | 32.4 | 5 | 7.7 | undecided |
| `tui/button setup.ts/button:copy-codex` | sqlite, none | tui-key | 32.6 |  |  | 33.3 | 5 | 7.7 | undecided |
| `tui/button setup.ts/button:copy-mcp` | sqlite, none | tui-key | 32.2 |  |  | 33.1 | 5 | 6.6 | undecided |
| `tui/button setup.ts/button:install` | sqlite, none | tui-key | 34.1 |  |  | 34.5 | 5 | 6.6 | undecided |
| `tui/button setup.ts/button:start` | sqlite, none | tui-key | 1,040 |  |  | 1,180 | 3* | 14.8 | over |
| `tui/button setup.ts/button:stop` | sqlite, none | tui-key | 33.3 |  |  | 678 | 5 | 6.6 | undecided |
| `tui/button setup.ts/button:try` | sqlite, none | tui-key | 34.2 |  |  | 50.3 | 5 | 6.6 | undecided |
| `tui/button surface.ts/button:run` | sqlite, none | tui-key | 705 |  |  | 767 | 5 | 6.6 | over |
| `tui/button who.ts/head` | sqlite, files | tui-key | 59.9 |  |  | 72.7 | 5 | 5.2 | over |
| `tui/button workspace.ts/apply` | sqlite, none | tui-key | 37.9 |  |  | 39.2 | 5 | 7.5 | undecided |
| `tui/button workspace.ts/forget` | sqlite, none | tui-key | 31.9 |  |  | 32.5 | 5 | 7.5 | undecided |
| `tui/button workspace.ts/switch-back` | sqlite, files | tui-key | 31.9 |  |  | 32.9 | 5 | 5.2 | undecided |
| `tui/button write.ts/change-class` | sqlite, files | tui-key | 32.6 |  |  | 32.6 | 5 | 6.4 | undecided |
| `tui/button write.ts/change-scope` | sqlite, files | tui-key | 32.0 |  |  | 32.1 | 5 | 6.4 | undecided |
| `tui/button write.ts/check` | sqlite, none | tui-key | 30.1 |  |  | 33.6 | 5 | 7.5 | undecided |
| `tui/button write.ts/event` | sqlite, files | tui-key | 1,415 |  |  | 1,462 | 5 | 6.4 | over |
| `tui/button write.ts/handoff` | sqlite, files | tui-key | 31.8 |  |  | 32.1 | 5 | 7.3 | undecided |
| `tui/button write.ts/new` | sqlite, files | tui-key | 31.2 |  |  | 32.6 | 5 | 7.3 | undecided |
| `tui/button write.ts/open-policy` | sqlite, files | tui-key | 32.6 |  |  | 33.6 | 5 | 7.3 | undecided |
| `tui/button write.ts/retry` | sqlite, files | tui-key | 31.9 |  |  | 33.2 | 5 | 7.5 | undecided |
| `tui/button write.ts/switch` | sqlite, files | tui-key | 33.1 |  |  | 33.5 | 5 | 7.5 | undecided |
| `tui/click home` | sqlite, none | tui-key | 22.9 |  |  | 55.5 | 5 | 6.3 | undecided |
| `tui/key confirm/no` | sqlite, none | tui-key | 32.0 |  |  | 33.2 | 5 | 7.3 | undecided |
| `tui/key confirm/yes` | sqlite, none | tui-key | 64.2 |  |  | 80.1 | 5 | 7.3 | over |
| `tui/key events/choose-next` | sqlite, none | tui-key | 34.2 |  |  | 36.3 | 5 | 4.9 | undecided |
| `tui/key events/choose-prev` | sqlite, none | tui-key | 52.4 |  |  | 63.3 | 5* | 5.2 | over |
| `tui/key events/explain` | sqlite, none | tui-key | 117 |  |  | 135 | 5* | 13.3 | over |
| `tui/key events/find` | sqlite, none | tui-key | 36.0 |  |  | 37.5 | 5 | 8.3 | undecided |
| `tui/key events/follow` | sqlite, none | tui-key | 35.3 |  |  | 36.3 | 5 | 8.3 | undecided |
| `tui/key events/item` | sqlite, files | tui-key |  |  |  | 44.4 | 2* | 12.9 | undecided |
| `tui/key events/json` | sqlite, none | tui-key | 677 |  |  | 784 | 5 | 5.5 | over |
| `tui/key events/plain` | sqlite, none | tui-key | 206 |  |  | 215 | 5 | 5.5 | over |
| `tui/key events/prev` | sqlite, none | tui-key | 38.6 |  |  | 47.5 | 5* | 5.0 | undecided |
| `tui/key events/promote` | sqlite, none | tui-key | 44.9 |  |  | 51.0 | 5 | 5.8 | undecided |
| `tui/key events/toggle` | sqlite, none | tui-key | 34.6 |  |  | 35.0 | 5 | 4.9 | undecided |
| `tui/key events/up` | sqlite, none | tui-key | 35.5 | 37.5 |  | 38.1 | 20* | 5.0 | within |
| `tui/key explain/copy` | sqlite, none | tui-key | 35.2 |  |  | 46.1 | 5 | 6.1 | undecided |
| `tui/key explain/next` | sqlite, none | tui-key | 38.5 |  |  | 46.0 | 5 | 6.8 | undecided |
| `tui/key explain/palette` | sqlite, none | tui-key | 39.1 |  |  | 40.3 | 5 | 6.3 | undecided |
| `tui/key first-run/doctor` | sqlite, none | tui-key | 561 |  |  | 645 | 5 | 5.7 | over |
| `tui/key first-run/field-down` | sqlite, none | tui-key | 32.1 | 33.7 |  | 34.2 | 20 | 6.1 | within |
| `tui/key first-run/field-up` | sqlite, none | tui-key | 31.8 | 33.8 |  | 38.3 | 20 | 6.1 | within |
| `tui/key grants/undo` | sqlite, files | tui-key | 37.5 |  |  | 38.3 | 3* | 13.0 | undecided |
| `tui/key help/close-help` | sqlite, none | tui-key | 33.7 |  |  | 34.5 | 5 | 7.8 | undecided |
| `tui/key home/group-1` | sqlite, none | tui-key | 33.2 |  |  | 34.1 | 5 | 6.5 | undecided |
| `tui/key home/group-2` | sqlite, none | tui-key | 34.6 |  |  | 46.3 | 5 | 6.5 | undecided |
| `tui/key home/group-3` | sqlite, none | tui-key | 34.6 |  |  | 38.5 | 5 | 6.5 | undecided |
| `tui/key home/group-4` | sqlite, none | tui-key | 35.7 |  |  | 46.2 | 5 | 7.1 | undecided |
| `tui/key home/group-5` | sqlite, none | tui-key | 35.1 |  |  | 35.5 | 5 | 7.1 | undecided |
| `tui/key home/group-6` | sqlite, none | tui-key | 34.9 |  |  | 35.4 | 5 | 7.1 | undecided |
| `tui/key home/line` | sqlite, none | tui-key | 11.1 |  |  | 13.8 | 5 | 6.4 | undecided |
| `tui/key home/open` | sqlite, none | tui-key | 33.0 |  |  | 34.2 | 5 | 6.4 | undecided |
| `tui/key home/quit` | sqlite, none | tui-key | 46.4 |  |  | 47.9 | 5 | 6.1 | undecided |
| `tui/key item/down` | sqlite, files | tui-key | 36.0 | 49.3 |  | 49.8 | 20 | 7.4 | within |
| `tui/key item/supersede` | sqlite, files | tui-key |  |  |  | 111 | 2* | 13.5 | over |
| `tui/key item/why-not` | sqlite, files | tui-key |  |  |  | 296 | 2* | 13.5 | over |
| `tui/key loop/run-step` | sqlite, none | tui-key | 30.8 |  |  | 32.6 | 3* | 4.6 | undecided |
| `tui/key loop/skip` | sqlite, none | tui-key | 31.0 |  |  | 35.1 | 3* | 4.6 | undecided |
| `tui/key palette/choose` | sqlite, none | tui-key | 33.1 |  |  | 34.4 | 5 | 7.8 | undecided |
| `tui/key palette/close` | sqlite, none | tui-key | 49.4 |  |  | 63.4 | 5 | 8.9 | undecided |
| `tui/key palette/fill` | sqlite, none | tui-key | 45.9 |  |  | 47.0 | 5 | 7.3 | undecided |
| `tui/key palette/quit-now` | sqlite, none | tui-key | 1,085 |  |  | 1,092 | 5 | 6.1 | over |
| `tui/key promote/queue` | sqlite, none | tui-key | 23,896 |  |  | 30,892 | 5 | 7.6 | over |
| `tui/key read/down` | sqlite, files | tui-key | 148 | 169 |  | 169 | 20* | 5.0 | over |
| `tui/key read/first` | sqlite, files | tui-key |  |  |  | 148 | 2* | 5.1 | over |
| `tui/key read/grants` | sqlite, files | tui-key |  |  |  | 171 | 2* | 12.9 | over |
| `tui/key read/guard` | sqlite, files | tui-key |  |  |  | 315 | 2* | 13.5 | over |
| `tui/key read/last` | sqlite, files | tui-key |  |  |  | 166 | 2* | 4.7 | over |
| `tui/key read/page-down` | sqlite, files | tui-key |  |  |  | 139 | 2* | 5.1 | over |
| `tui/key read/page-up` | sqlite, files | tui-key |  |  |  | 147 | 2* | 5.1 | over |
| `tui/key read/who` | sqlite, files | tui-key |  |  |  | 200 | 2* | 12.9 | over |
| `tui/key result/act-plan` | sqlite, none | tui-key | 41.7 |  |  | 49.0 | 5* | 13.3 | undecided |
| `tui/key review/approve` | sqlite, files | tui-key |  |  |  | 49.0 | 2* | 13.0 | undecided |
| `tui/key review/help` | sqlite, none | tui-key | 41.7 |  |  | 43.1 | 5* | 4.6 | undecided |
| `tui/key review/reject` | sqlite, files | tui-key |  |  |  | 47.5 | 2* | 13.0 | undecided |
| `tui/key review/submit` | sqlite, none | tui-key | 23,778 |  |  | 24,050 | 5* | 5.2 | over |
| `tui/key surface/accept` | sqlite, none | tui-key | 707 |  |  | 724 | 5 | 6.1 | over |
| `tui/key surface/all` | sqlite, none | tui-key | 47.4 |  |  | 59.9 | 5* | 12.2 | undecided |
| `tui/key surface/gateway` | sqlite, none | tui-key | 33.5 |  |  | 34.5 | 5 | 8.9 | undecided |
| `tui/key surface/guard-stats` | sqlite, none | tui-key | 33.1 |  |  | 34.0 | 5 | 9.2 | undecided |
| `tui/key surface/keys` | sqlite, none | tui-key | 32.7 |  |  | 39.8 | 5 | 9.2 | undecided |
| `tui/key surface/new-key` | sqlite, none | tui-key | 52.3 |  |  | 90.9 | 5* | 12.1 | over |
| `tui/key surface/rerun` | sqlite, none | tui-key | 665 |  |  | 669 | 5* | 5.7 | over |
| `tui/key surface/revoke` | sqlite, none | tui-key | 72.1 |  |  | 132 | 5* | 12.1 | over |
| `tui/key surface/stop` | sqlite, none | tui-key | 724 |  |  | 873 | 3* | 14.8 | over |
| `tui/key surface/try` | sqlite, none | tui-key | 59.5 |  |  | 78.7 | 5* | 12.1 | over |
| `tui/key surface/workspace` | sqlite, none | tui-key | 33.4 |  |  | 36.9 | 5 | 6.3 | undecided |
| `tui/key who/twin-profile` | sqlite, none | tui-key | 32.9 |  |  | 33.6 | 5 | 8.2 | undecided |
| `tui/key why-not/back` | sqlite, none | tui-key | 49.0 |  |  | 59.4 | 5 | 6.3 | undecided |
| `tui/key write/down` | sqlite, none | tui-key | 32.3 | 36.7 |  | 45.7 | 20 | 7.1 | within |
| `tui/key write/leave` | sqlite, none | tui-key | 38.7 |  |  | 39.4 | 5 | 6.4 | undecided |
| `tui/resize palette` | sqlite, none | tui-key | 23.9 |  |  | 25.6 | 5 | 6.3 | undecided |
| `tui/screen review list` | sqlite, none | tui-key | 24,003 |  |  | 24,010 | 5 | 4.8 | over |
| `tui/type events` | sqlite, none | tui-key | 34.1 | 36.9 |  | 45.4 | 20 | 7.2 | within |
| `tui/type explain` | sqlite, none | tui-key | 35.8 | 44.9 |  | 45.5 | 20 | 4.8 | within |
| `tui/type surface` | sqlite, none | tui-key | 32.0 | 32.5 |  | 32.8 | 20 | 7.2 | within |
| `tui/view surface` | sqlite, none | tui-key | 15.0 |  |  | 15.4 | 5 | 7.2 | undecided |
| `tui/wheel explain` | sqlite, none | tui-key | 20.3 | 23.1 |  | 23.7 | 20 | 4.8 | within |
| `tui/wheel item` | sqlite, files | tui-key | 20.1 | 24.1 |  | 25.0 | 20 | 5.8 | within |
| `tui/wheel read` | sqlite, files | tui-key | 83.5 | 88.7 |  | 95.0 | 20 | 5.8 | over |
<!-- /speed:rows -->

The frozen products:

<!-- speed:rows-frozen -->
| entry | where | class | median | p95 | p99 | worst | samples | others' cores | verdict |
|---|---|---|---|---|---|---|---|---|---|
| `cli/write#fact` | sqlite, files | command |  |  |  | 18,172 | 1 | 4.6 | over |
<!-- /speed:rows-frozen -->

## Taking it again

```sh
make speed ENTRY="cli/read"        # one entry, under a minute once its world is made
make speed ESTIMATE=1              # how long the reduced baseline would take
make speed                         # it, into .engram/speed/reduced.jsonl; stopped, it goes on from there
make speed MINUTES=10              # ten minutes of it
make speed FULL=1 ESTIMATE=1       # the full one's estimate
```

The first run makes the worlds, in the system's temporary folder: minutes for the middle size, and about 4 GB that stay, with the keys made for them, until `make speed CLEAN=1` removes them. One run at a time has them. A run is refused over a samples file of other code or another machine.
