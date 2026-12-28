# How long everything takes

Card [GV59](tasks/GV59.md) measures everything Engram does and makes it fast. This page is its baseline: what each thing took before any fix, ranked by the time it costs. Every table here is written by `packages/perf/baseline/speed_table.py` from the committed samples beside it; nothing in one is typed by hand.

It is an engineering baseline and not a result. No row of `research/results/MANIFEST.md` names it: a Govern row that serves no hypothesis is let in only when the pre-registration or a proposal names its file, and none does yet. That is the lead's to decide.

## The conditions

<!-- speed:condition -->
Not measured yet: the harness is built and the baseline waits for its run.
<!-- /speed:condition -->

It is the reduced baseline. It leaves out:

- the small and the large size;
- SQLite with no store beside its log, and Postgres with one, for what is timed with the other;
- the store's files under a key of the terminal, a control of the console, a frozen product, a server's stop, and a tool or a call that asks a route timed with them;
- the terminal's keys but one an action, at the screen that took longest, with typing, moving and scrolling at three;
- the console and the terminal on Postgres, and the tools and the acting commands there, whose routes are timed on it;
- the frozen products on Postgres, and more than one sample of each on SQLite;
- the Makefile's targets, and Linux.

The full one is `make speed FULL=1`.

## How a time is taken

Each entry is run through the surface a person or an agent uses: a command and a hook as a process of its own, a route over loopback, a tool over a pipe or HTTP, a key in a real pseudoconsole, a page in Chromium, a call in a process of its own. The world holds 10,000 items and 100,000 events; its person reaches 8 per cent of the items, and the store beside the SQLite log holds a file for every item. A sample whose answer is not the entry's is no time: it is refused, with why.

- The timed runs carry no counter. Processor time, memory, bytes and processes are read from outside, from the job object Windows keeps for the process tree; the console host Windows gives a console process is one of the processes.
- Files loaded, statements and rows come from another run with counters, and the causes from one more under a profiler. Those two are slower and are never a time.
- The world is put back in the same place before and after anything that uses it up.
- A percentile is shown only when the samples support it: 3 for a median, 20 for the 95th, 100 for the 99th. A row is `within` its budget only when every percentile the budget names is supported; `undecided` when it is not and the median is inside.
- Rows a statement visited are Postgres' own count and only for a command. SQLite's library gives none, so the statements that walk a table or an index from its start are counted there instead.

## The work, by time lost

Time lost is how far a row is past its budget times how often it runs. Where a number says one sample, it is one: the entry took over eight seconds and more than ten times its budget. How often is assumed, to rank the work, and stated below; nobody's use was counted.

<!-- speed:ranked -->
<!-- /speed:ranked -->

The frozen products, listed and not worked on:

<!-- speed:ranked-frozen -->
<!-- /speed:ranked-frozen -->

### The frequencies assumed

Runs a day by a team of ten, each with an agent. The first pattern an entry matches is its own.

<!-- speed:frequency -->
<!-- /speed:frequency -->

## The guard by partitions

A guard asks each partition of the text index its asker may read. Every asker here reaches the same 800 items, laid out over 1, 4, 16 or 200 partitions, on a log of the same size with no store.

<!-- speed:partitions -->
<!-- /speed:partitions -->

## What was not timed

<!-- speed:refused -->
<!-- /speed:refused -->

## Every row

Times in milliseconds. An empty percentile is one the samples do not support. The cores are what every other process of the machine used while the row was taken. A star marks samples taken after the harness was mended for that row.

<!-- speed:rows -->
<!-- /speed:rows -->

The frozen products:

<!-- speed:rows-frozen -->
<!-- /speed:rows-frozen -->

## Taking it again

```sh
make speed ENTRY="cli/read"        # one entry, under a minute once its world is made
make speed ESTIMATE=1              # how long the reduced baseline would take
make speed                         # it, into .engram/speed/reduced.jsonl; stopped, it goes on from there
make speed MINUTES=10              # ten minutes of it
make speed FULL=1 ESTIMATE=1       # the full one's estimate
```

The first run makes the worlds, in the system's temporary folder: minutes for the middle size. A run is refused over a samples file of other code or another machine.
