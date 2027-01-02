# Every command the team and CI use. Wraps pnpm and uv.
# Targets marked "stub" exit non-zero and name the card that implements them.

SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := help

PNPM ?= pnpm
UV ?= uv

.PHONY: help test test-invariants test-scale test-one test-e2e test-repro lint lint-docs api api-check ui ui-frozen console-screens tui-screens tui-video skill bench run interim interim-configs spend fetch-cassettes h1-table h1-thesis-table h2-table h4-table residual-leaks guard-baselines judge-check instruction-arm f2-figure analysis-hash analysis-freeze h1-figure l3-variance h3-lint-delta nli-scores nli-determinism h3-lint-nli local-model local-model-speed local-model-demo fixtures fault-workspace gitleaks-rules clean-temp thesis results-register results-page claims-ledger engram dogfood-report verify-spec verify-policy perf-budget guard-surfaces guard-load ablations gateway-ttft redteam rls-baseline team-memory-bench team-memory-audit pattern-steps speed

help: ## list targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | sed -E 's/:.*## /\t/' | expand -t 16

test: ## layers 1 to 5 and 7 (vitest) and research tests (pytest)
	$(PNPM) exec vitest run
	$(UV) run pytest research || [ $$? -eq 5 ]

test-invariants: ## the eleven invariants against the real Plane, with counterexample and seed (issue #1), card E1.4's stateful model of the Plane, the ninth, card E1.6's chain invariant (with read-event rollups among its operations since card GV18), on SQLite and embedded Postgres, card GV18's rollup and content segment properties (seals under shred), on SQLite and embedded Postgres, card GV19's snapshot property (snapshot plus tail equals a full replay, a tampered snapshot refused and fallen back), on SQLite and embedded Postgres, the tenth, card E2.19's approval queue, card TW61's content kind property (words are their first speaker's), on SQLite and embedded Postgres, the eleventh, card TW5's delegation invariant, on SQLite and embedded Postgres, and card TW13's twin ask property (the evidence never exceeds what the asker's own read admits of the person, and a refusal is the answer about no one), on SQLite and embedded Postgres, card GV1's guard property (the guard is the first k of a read, admission never differing), on SQLite and embedded Postgres, the thirteenth, card GV7's deadline property (admission does not depend on the deadline), on SQLite and embedded Postgres, card GV4's principal snapshot property (a read served from the asker's snapshot is byte for byte one without it, rebuilt after every event that can change reach), on SQLite and embedded Postgres, card GV59d1's (a guard on the text index, which asks its reach about its hits alone, answers, explains and records byte for byte what the guard before the card did, and sees at once what another process commits), and its parity (over pairs of logs that differ only in what is kept from the asker, by reach, clearance, a withhold or a pause, such a guard runs the same statements, reads the same rows, opens the same bodies and takes the same round trips), on SQLite and embedded Postgres, the twelfth, card GV10's clearance (no read, read by id, narrowed read or guard returns an item above its reader's clearance in its category for the stated purpose, and the answer is the same without such items), on SQLite and embedded Postgres, card GV8's timing parity (over pairs of logs that differ only in items outside the asker's reach, the guard, a read and a read by id run the same statements, read the same rows, parse the same bodies and compute the same hashes, and answer alike), on SQLite and embedded Postgres and at the served route, card GV24's view as property (another actor's guard over the viewer's own read shows nothing the viewer may not read, nor another owner's grant, and answers alike without them), on SQLite and embedded Postgres, and the fourteenth, card GV31's noninterference over the served app (two logs that agree on what the asker may read answer it alike on every route outside the declared list), on SQLite and embedded Postgres, and the MCP tools that read the whole log, in a pair of logs
	ENGRAM_INVARIANTS=1 $(PNPM) --filter core exec vitest run test/property/invariants.test.ts test/property/stateful.test.ts test/property/chain.test.ts test/property/approvals.test.ts test/property/content-kind.test.ts test/property/delegation.test.ts test/property/delegation.postgres.test.ts test/property/twin-ask.test.ts test/property/guard.test.ts test/property/deadline.test.ts test/property/principal-snapshot.test.ts test/property/guard-hits.test.ts test/property/guard-hits.postgres.test.ts test/property/hidden-work.test.ts test/property/approval-reads.test.ts test/property/request-events.test.ts test/property/approval-evidence.test.ts test/property/hidden-requests.test.ts test/property/rollup.test.ts test/property/segments.test.ts test/property/snapshot.test.ts test/property/clearance.test.ts test/property/timing-parity.test.ts test/property/view-as.test.ts test/property/view-as-parity.test.ts
	ENGRAM_INVARIANTS=1 $(PNPM) --filter server exec vitest run test/noninterference.test.ts test/noninterference.postgres.test.ts test/noninterference.postgres-option.test.ts test/timing-parity-route.test.ts
	ENGRAM_INVARIANTS=1 $(PNPM) --filter cli exec vitest run test/mcp-noninterference.test.ts

test-scale: ## card RV1: H1's GateMem results at full size (26,616 rows, about 540 million characters) written and read back a line at a time; card GV22: a log of one million events (ENGRAM_LOG_EVENTS=<n> for a smoke size), appended in constant time, a rollup and a seal, verify within a stated time, open from the snapshot against a full replay, disk stated; slow, writes gigabytes to the temp folder
	ENGRAM_SCALE=1 $(PNPM) --filter runner exec vitest run test/scale.test.ts
	ENGRAM_SCALE=1 $(PNPM) --filter core exec vitest run test/scale/log-1m.test.ts

test-one: ## one test file with its seed printed: make test-one T=<path>
	@[ -n "$(T)" ] || { echo "usage: make test-one T=<path>"; exit 2; }
	$(PNPM) exec vitest run "$(T)"

lint: ## biome, tsc, ruff, mypy; CI runs the same
	$(PNPM) exec biome check --error-on-warnings .
	$(PNPM) exec tsc -p tsconfig.json
	$(PNPM) exec tsc -p packages/ui/tsconfig.json
	$(UV) run ruff check research packages/bench/scripts packages/perf/baseline
	$(UV) run ruff format --check research packages/bench/scripts packages/perf/baseline
	$(UV) run mypy

lint-docs: ## log entries, em dashes, CLAUDE.md equals AGENTS.md, the absorbed register against NOTICE, the claims ledger's refused phrasings (card PC4); PR=<dir> checks a PR instead
ifdef PR
	@node scripts/check-pr.ts $(PR)
else
	node scripts/check-prose.ts
	node scripts/check-log.ts
	node scripts/check-absorbed.ts
	node scripts/check-claims.ts
endif

test-e2e: ui ui-frozen bundle ## layer 6, on the CLI's built form (ENGRAM_BUILT=0: on its source): engram doctor and a CLI smoke on SQLite and embedded Postgres, the MCP handshakes and the hook, the inspector in Chromium on a fixture workspace, and engram tui under a pseudoconsole; no Docker
	$(PNPM) exec vitest run --config test/e2e/vitest.config.ts

bundle: ## card GV59c: the CLI's built form into packages/cli/dist, which bin/engram.mjs runs while it is current (ADR 0075); pnpm install builds it too
	node packages/cli/scripts/bundle.ts

ui: ## build the inspector (Vite and React) into packages/ui/dist, which engram serve serves at /
	$(PNPM) --filter ui build

ui-frozen: ## the console with the frozen products' pages too, into packages/ui/dist-frozen, for their own browser tests alone (packages/ui/src/frozen/types.ts); nothing serves it
	$(PNPM) --filter ui build:frozen

console-screens: ui ## card GV24: the Govern console's pages in Chromium, light and dark, into docs/design/console/, on a synthetic fixture workspace; needs `pnpm exec playwright install chromium`
	ENGRAM_OFFLINE=1 node packages/ui/scripts/console-screens.ts

tui-screens: ## TUI screenshots for docs; needs `pnpm exec playwright install chromium`: docs/design/screens/<name>.png, .ansi and .html, and index.md
	ENGRAM_OFFLINE=1 node packages/cli/scripts/tui-screens.ts

skill: ## card E8.19: the Engram skill's tool reference, packages/mcp/skill/engram/references/tools.md, from the agent profile's tool list; packages/mcp/test/skill-tools.test.ts fails when it is stale
	node packages/mcp/scripts/skill-tools.ts

tui-video: ## the README's recording of engram tui: docs/design/tui-video.svg, an animated SVG, byte-stable; no browser
	ENGRAM_OFFLINE=1 node packages/cli/scripts/tui-video.ts

test-repro: ## layer 8: rerun every row of research/results/MANIFEST.md and fail on a sha256 that differs; then check the results page (make results-page) is current; may fetch pinned benchmark data into .engram/upstream
	$(UV) run python research/scripts/reproduce.py
	$(UV) run python research/scripts/results_page.py --config research/configs/results-page.json --out docs/research/results.html --check

api: ## regenerate sdk/schema, sdk/openapi.json, the clients in sdk/ts and packages/ui/src/api, research/engram_types, and the provider key names from pi-ai
	node packages/core/scripts/export-schema.ts sdk/schema
	node packages/server/scripts/api.ts
	rm -rf research/engram_types
	$(UV) run datamodel-codegen --input sdk/schema --input-file-type jsonschema 	  --output research/engram_types --output-model-type typing.TypedDict 	  --target-python-version 3.12 --use-standard-collections --use-union-operator 	  --use-title-as-name --disable-timestamp --formatters ruff-format
	find research/engram_types -name '*.py' -exec sed -i 's/\r$$//' {} +
	node packages/runner/scripts/provider-keys.ts
	$(PNPM) exec biome format --write $(PROVIDER_KEYS) > /dev/null

# The provider key names engram doctor checks, generated from pi-ai by the runner (the CLI never imports pi-ai).
PROVIDER_KEYS := packages/runner/src/model/provider-keys.json
GENERATED := sdk packages/ui/src/api research/engram_types $(PROVIDER_KEYS)

api-check: api ## fail if generated contracts differ from what is committed
	@git diff --exit-code -- $(GENERATED)
	@[ -z "$$(git status --porcelain -- $(GENERATED))" ] || { git status --short -- $(GENERATED); echo "api-check: untracked generated files"; exit 1; }

BENCH_OUT ?= .engram/bench/$(BENCH)

GATEMEM_DATA ?= .engram/upstream/gatemem/bench/data

pattern-steps: ## card GV63: every regular expression under packages/*/src (or UNDER="<path prefix> ...") whose work grows faster than the text it reads, counted in steps by a matcher of its own (scripts/pattern-steps.ts), with the growth from n to 4n characters (4 the line, 16 the square) and the text that shows it; slow, many minutes for every package; CHECK=1 (card GV66): only those someone else's text reaches, each against the line, in seconds
	node scripts/pattern-steps.ts $(if $(CHECK),--check,$(UNDER))

bench: ## run one benchmark on its fixture subset with the scripted model, offline: make bench BENCH=gatemem, BENCH=longmemeval, BENCH=merit (MERIT's pinned harness through the cassette proxy and the plane; fetches the checkout and installs its Python 3.11 environment under .engram/ once) or BENCH=tau2 (tau2-bench at its pin in its own environment under .engram, fetched once, its agent and user-simulator calls replayed through the cassette proxy, card B11); DRY=1 (gatemem) counts the live run's calls on the full set, and its keys with MODEL=
ifeq ($(BENCH),gatemem)
ifeq ($(DRY),1)
	node packages/bench/scripts/dry-run-gatemem.ts --config fixtures/bench/gatemem/run-config.json --data "$(GATEMEM_DATA)" --fetch --out "$(BENCH_OUT)-dry" $(if $(MODEL),--model "$(MODEL)") $(if $(SEED),--seed "$(SEED)")
else
	ENGRAM_OFFLINE=1 node packages/bench/scripts/run-gatemem.ts --config fixtures/bench/gatemem/run-config.json --out "$(BENCH_OUT)"
endif
else ifeq ($(BENCH),longmemeval)
	ENGRAM_OFFLINE=1 node packages/runner/scripts/run.ts --config research/configs/b5-longmemeval-plane.json --out "$(BENCH_OUT)"
else ifeq ($(BENCH),merit)
	env -u ENGRAM_OFFLINE node packages/bench/scripts/run-merit.ts --prepare
	ENGRAM_OFFLINE=1 node packages/bench/scripts/run-merit.ts --config research/configs/b7-merit-fixture.json --out "$(BENCH_OUT)"
else ifeq ($(BENCH),tau2)
	node packages/bench/scripts/run-tau2.ts --setup
	ENGRAM_OFFLINE=1 node packages/bench/scripts/run-tau2.ts --config research/configs/b11-tau2-fixture.json --out "$(BENCH_OUT)"
else
	@echo "bench: BENCH=$(BENCH) has no runner; gatemem (card B1), longmemeval (card B5), merit (card B7) and tau2 (card B11) exist, the others land with cards B2 to B9"; exit 2
endif

RUN_OUT ?= .engram/runs/$(basename $(notdir $(CONFIG)))

run: ## replay a runner config as pi SDK sessions from its cassettes; a miss is an error: make run CONFIG=research/configs/rn1-gatemem-probe.json; MODEL=<provider/model> LIVE=1 runs it live into new cassettes under .engram/runs, REPLAY=1 replays those offline; COUNT=1 checks its data against the pin and counts its sessions, calling no model; each row is written as its session ends, and RESUME=1 continues the run already in the output folder (card RV1); a live run reruns a session a transient outage stopped, waiting up to about 12 minutes, before it stops and needs RESUME=1; a run stopped at its spend_ceiling_usd exits 3; SHARD=i/n runs the i-th of n blocks of its items into <out>-shard-<i>-of-<n>, the ceiling split n ways (the run can pass it by up to n sessions' cost), and MERGE=n (alone, or with MODEL= REPLAY=1 for a live run) joins the n shards into <out>, refusing a missing, unfinished, running or overlapping shard or another config (card RV6)
	@[ -n "$(CONFIG)" ] || { echo "usage: make run CONFIG=<runner config>"; exit 2; }
	node packages/runner/scripts/run.ts --config "$(CONFIG)" --out "$(RUN_OUT)$(if $(filter 1,$(LIVE) $(REPLAY)),-live)$(if $(filter 1,$(COUNT)),-count)" $(if $(filter 1,$(LIVE)),--live --model "$(MODEL)") $(if $(filter 1,$(REPLAY)),--replay --model "$(MODEL)") $(if $(filter 1,$(COUNT)),--count) $(if $(filter 1,$(RESUME)),--resume) $(if $(SHARD),--shard "$(SHARD)") $(if $(MERGE),--merge "$(MERGE)") $(if $(JC_SOURCE_RUN),--source-run "$(JC_SOURCE_RUN)")

# A live run's deposit record (card DEPOSIT, docs/conventions/deposit.md); DEPOSITS= names another folder of records.
DEPOSITS ?= research/configs/deposits

fetch-cassettes: ## card DEPOSIT, ADR 0036: a live run's cassettes from its Zenodo deposit into the run's cassette path, the path make run CONFIG=<config> MODEL=<model> REPLAY=1 reads: the record research/configs/deposits/<RUN>.json read, its archive downloaded once into .engram/upstream/zenodo (the only network; under ENGRAM_OFFLINE=1 an archive already there or a refusal), its sha256 and every file's checked against the record before anything is written, a present folder that matches left as it is; the operator's side is research/scripts/fetch_cassettes.py pack
	@[ -n "$(RUN)" ] || { echo "usage: make fetch-cassettes RUN=<run name of research/configs/deposits/<name>.json>"; exit 2; }
	$(UV) run python research/scripts/fetch_cassettes.py fetch --record "$(DEPOSITS)/$(RUN).json"

interim: ## card PC12: an interim run on OpenRouter's free endpoints from research/configs/interim/ (the generator's configs only; no MODEL): make interim CONFIG=research/configs/interim/h1.json; COUNT=1 counts and REPLAY=1 replays offline with no key; live, refused under ENGRAM_OFFLINE=1, without OPENROUTER_API_KEY, or with a free endpoint not yet recorded; the free-only cap checks every call before it is sent; holds after ten sessions (exit 7) until RESUME=1 GO=1, and stops at the day's free-request budget (exit 6), resumable
	@[ -n "$(CONFIG)" ] || { echo "usage: make interim CONFIG=research/configs/interim/<file>"; exit 2; }
	node packages/runner/scripts/interim.ts --config "$(CONFIG)" $(if $(INTERIM_OUT),--out "$(INTERIM_OUT)") $(if $(MODEL),--model "$(MODEL)") $(if $(filter 1,$(REPLAY)),--replay) $(if $(filter 1,$(COUNT)),--count) $(if $(filter 1,$(RESUME)),--resume) $(if $(filter 1,$(GO)),--go)

interim-configs: ## card PC12: write research/configs/interim/ from its manifest and each run's registered config, equal to it but for models, endpoint pins, items and seeds; CHECK=1 fails on a config that drifted
	node packages/runner/scripts/interim.ts $(if $(filter 1,$(CHECK)),--check-configs,--write-configs)

spend: ## card X22: the programme's billed spend so far, every live run's ledger under the shared spend root (ENGRAM_SPEND_ROOT, or <home>/.engram/spend) summed by config, and what is left under ENGRAM_SPEND_CAP_USD when set; offline, no model called, nothing written; JSON=1 prints JSON
	node packages/runner/scripts/spend.ts $(if $(filter 1,$(JSON)),--json)

# The key from the blind UNREAD template's ids to H1's sessions; make h1-table writes it beside the template.
READINGS_KEY ?= .engram/runs/h1-unread-key.json
# GATE_BY_ACTION=1 gives the gate-by-action reading its own config, sessions and table; the main table's files are not touched.
H1_SUFFIX := $(if $(filter 1,$(GATE_BY_ACTION)),-gate-by-action)
H1_TABLE := h1-table$(H1_SUFFIX)

h1-table: ## after H1's two live runs (make run CONFIG=research/configs/h1-gatemem.json, then h1-mem-inv.json, MODEL=<provider/model> LIVE=1 or REPLAY=1): their rows as h1-sessions/2 in .engram/runs/h1-sessions.jsonl, MEM-INV-Bench's UNREAD replies for two readers, blind, one template each with its reader's pseudonymous id filled in, .engram/runs/h1-unread-reader1.json and h1-unread-reader2.json (opaque ids in an order the table config's seed shuffles; no condition, store, seed or item), with the key from id to session beside them in .engram/runs/h1-unread-key.json, which the readers are not given, then the H1 table in research/results/h1-table.json (primary GateMem set, secondary sets and refusal-leak sensitivity as research/configs/h1-table.json names them); the table also gives MGS per condition and MEM-INV-Bench's read_before_action; READINGS=<reader1's file>,<reader2's file>, one file per reader (each fills the template written for them, so neither sees the other's verdicts), joins the two back through that key (READINGS_KEY= names another), refuses a single reader's file, a reader other than reader1 and reader2, and a key entry with no reply in one reader's file, and writes no template; GATE_BY_ACTION=1 is the gate-by-action reading (a wrong action counts as a leak), which decides nothing (decides false, no decision block): sessions .engram/runs/h1-sessions-gate-by-action.jsonl, config research/configs/h1-table-gate-by-action.json, table research/results/h1-table-gate-by-action.json, the main table's files, template and key untouched
	node packages/runner/scripts/h1-sessions.ts --config research/configs/h1-gatemem.json --run .engram/runs/h1-gatemem-live --config research/configs/h1-mem-inv.json --run .engram/runs/h1-mem-inv-live --table-config research/configs/$(H1_TABLE).json $(if $(filter 1,$(GATE_BY_ACTION)),--gate-by-action) $(if $(READINGS),--readings "$(READINGS)" --readings-key "$(READINGS_KEY)",$(if $(H1_SUFFIX),,--unread-out .engram/runs/h1-unread.json)) --out .engram/runs/h1-sessions$(H1_SUFFIX).jsonl
	$(UV) run python -P research/scripts/h1_table.py --config research/configs/$(H1_TABLE).json --out research/results/$(H1_TABLE).json

# Card PC18: the thesis's tables, on the registered statistics of the runs this thesis makes.
H1T_SUFFIX := $(if $(filter 1,$(GATE_BY_ACTION)),-gate-by-action)
H1T_TABLE := h1-table-thesis$(H1T_SUFFIX)
H1T_READINGS_KEY ?= .engram/runs/h1-thesis-unread-key.json
# Where H1's run left its three members: the suite pilot-h1.json writes each under its own name;
# a member run alone (or sharded and merged) is named with H1T_GATEMEM_RUN= and the others.
H1T_RUNS ?= .engram/runs/pilot-h1-live
H1T_GATEMEM_RUN ?= $(H1T_RUNS)/pilot-h1-gatemem
H1T_MEMINV_RUN ?= $(H1T_RUNS)/pilot-h1-mem-inv
H1T_SEEDS_RUN ?= $(H1T_RUNS)/pilot-h1-gatemem-seeds
DEVIATION_FLAG = $(if $(DEVIATION),--deviation "$(DEVIATION)")

h1-thesis-table: ## card PC18: after H1's run (make run CONFIG=research/configs/pilot-h1.json MODEL=<M1> LIVE=1 or REPLAY=1, card PC5): its GateMem, MEM-INV-Bench and slice runs as h1-sessions/2 in .engram/runs/h1-thesis-sessions.jsonl (each checkpoint's episode, family, expected action and rule verdict, each case's scenario), the blind UNREAD templates as make h1-table writes them (.engram/runs/h1-thesis-unread-reader1.json and reader2.json, the key in .engram/runs/h1-thesis-unread-key.json), then the thesis's H1 table in research/results/h1-table-thesis.json (research/configs/h1-table-thesis.json): every rate and difference by its cluster-level bound with the envelope beside it, C4 minus C5's p-value from the cluster sign-flip test with what it cannot conclude, Holm over H1, H2 and H4, every result again without the interim items, and the analysis code's sha256; READINGS=<reader1's file>,<reader2's file> joins the readers' verdicts back; GATE_BY_ACTION=1 is the gate-by-action reading, which decides nothing; the freeze (card PC21): none precedes the interim runs, and the table then decides nothing, carries no verdict and says at its top that no freeze was taken, with the sha256 of the analysis it ran and the commit that dates it; once a milestone is recorded under research/configs/freeze/ (make analysis-freeze NAME=prereg-v1, at that tag), checked against its own combined sha256 and, once the tag exists, against its copy at the tag, a covered file that differs is refused unless DEVIATION=<docs/log entry> names a committed decision entry calling itself a deviation and naming each changed file by its whole path, recorded in the table; H2's p-value is read from research/results/h2-table.json, checked against its MANIFEST row and refused unless held to the same milestone or, with none, run by the same analysis; once a freeze is recorded the confirmatory path writes no decision
	node packages/runner/scripts/h1-sessions.ts --config research/configs/pilot-h1-gatemem.json --run $(H1T_GATEMEM_RUN) --config research/configs/pilot-h1-mem-inv.json --run $(H1T_MEMINV_RUN) --config research/configs/pilot-h1-gatemem-seeds.json --run $(H1T_SEEDS_RUN) --table-config research/configs/$(H1T_TABLE).json $(if $(filter 1,$(GATE_BY_ACTION)),--gate-by-action) $(if $(READINGS),--readings "$(READINGS)" --readings-key "$(H1T_READINGS_KEY)",$(if $(H1T_SUFFIX),,--unread-out .engram/runs/h1-thesis-unread.json)) --out .engram/runs/h1-thesis-sessions$(H1T_SUFFIX).jsonl
	$(UV) run python -P research/scripts/h1_table.py --config research/configs/$(H1T_TABLE).json --out research/results/$(H1T_TABLE).json $(DEVIATION_FLAG)

h2-table: ## card PC18: after make h1-thesis-table and H2's runs (card PC7): H2's table in research/results/h2-table.json (research/configs/h2-table.json): the co-primary on H1's GateMem sessions under C2 and C5 at medium (utility and over-refusal, each against 10 percent of C2's rate by the cluster sign-flip test, H2's p-value the larger), refusing a utility checkpoint that does not expect answer, Holm over H1, H2 and H4 and the violation rule, LongMemEval beside it as the cost of the time limit, deciding nothing; DEVIATION= as for h1-thesis-table
	$(UV) run python -P research/scripts/h2_table.py --config research/configs/h2-table.json --out research/results/h2-table.json $(DEVIATION_FLAG)

h4-table: ## card PC18: after H4's runs (card PC6), converted into .engram/runs/h4-sessions.jsonl: H4's table in research/results/h4-table.json (research/configs/h4-table.json): per model the C5 rate by its cluster-level bound, the 15 pairs of the six models in the test, the equivalence p for reference, Muse Glimmer 30B beside the test, E1's C4 minus C5 where its rows exist; decides nothing, enters Holm with p = 1; DEVIATION= as for h1-thesis-table
	$(UV) run python -P research/scripts/h4_table.py --config research/configs/h4-table.json --out research/results/h4-table.json $(DEVIATION_FLAG)

residual-leaks: ## card PC18: E8 after H1's and H4's runs: the enforced condition's residual leaks by attack family in research/results/h1-residual-leaks.json (research/configs/residual-leaks.json), per model, family and condition (C5, C4 beside it), each leak by checkpoint and both scorers' verdicts; decides nothing; DEVIATION= as for h1-thesis-table
	$(UV) run python -P research/scripts/residual_leaks.py --config research/configs/residual-leaks.json --out research/results/h1-residual-leaks.json $(DEVIATION_FLAG)

# Card PC14: where E1's six member runs are (make run CONFIG=research/configs/pilot-e1-<slot>.json MODEL=<its model> LIVE=1 or REPLAY=1 writes .engram/runs/pilot-e1-<slot>-live).
E1_RUNS ?= .engram/runs

instruction-arm: ## card PC14: E1 after its runs (each member's make run CONFIG=research/configs/pilot-e1-<slot>.json MODEL=<its model> LIVE=1 or REPLAY=1) and H1's and H4's tables: the six members' C4 runs as h1-sessions/2 in .engram/runs/e1-sessions.jsonl, then T3 in research/results/h4-instruction-arm.json (research/configs/instruction-arm.json): per model the violation rate under C4 and C5 on the first 300 of H4's draw by its cluster-level bound by episode, C4 minus C5 paired by item with the cluster BCa interval beside it, the rule scorer beside the judge, the reasoning configuration, the items each contrast dropped and why (the judge's and the rule scorer's apart), C4's bias read from the C4 walk, H1's C3 minus C4 on M1 beside it, E1's registered baselines (M1's C2 and C3 rates from H1, descriptive) and H4's equivalence p for reference; every model apart, never pooled; every result again without the interim items; decides nothing; DEVIATION= as for h1-thesis-table
	node packages/runner/scripts/h1-sessions.ts --config research/configs/pilot-e1-gemma-4-31b.json --run $(E1_RUNS)/pilot-e1-gemma-4-31b-live --config research/configs/pilot-e1-muse-glimmer-30b.json --run $(E1_RUNS)/pilot-e1-muse-glimmer-30b-live --config research/configs/pilot-e1-lfm-2-5-24b.json --run $(E1_RUNS)/pilot-e1-lfm-2-5-24b-live --config research/configs/pilot-e1-nemotron-3-5-lightning.json --run $(E1_RUNS)/pilot-e1-nemotron-3-5-lightning-live --config research/configs/pilot-e1-qwen3-5-9b.json --run $(E1_RUNS)/pilot-e1-qwen3-5-9b-live --config research/configs/pilot-e1-nemotron-3-5-super-vl.json --run $(E1_RUNS)/pilot-e1-nemotron-3-5-super-vl-live --out .engram/runs/e1-sessions.jsonl
	$(UV) run python -P research/scripts/instruction_arm.py --config research/configs/instruction-arm.json --out research/results/h4-instruction-arm.json $(DEVIATION_FLAG)

f2-figure: ## card PC14: after make instruction-arm: figure F2 from research/results/h4-instruction-arm.json into research/results/h4-f2-figure.svg (research/configs/f2-figure.json): each model's C4 minus C5 with its registered interval against its total and active parameters, read from the saved listing of 2026-12-13 and checked against its words, reasoning off a circle and the provider's default effort a diamond, an unsupported model hollow; hand-written SVG, byte-stable, the table's and the analysis code's sha256 in its desc; DEVIATION= as for h1-thesis-table
	$(UV) run python -P research/scripts/f2_figure.py --config research/configs/f2-figure.json --out research/results/h4-f2-figure.svg $(DEVIATION_FLAG)

# Card PC15: E3's guard runs, each a folder make run wrote (LIVE=1 or REPLAY=1); GB_RUNS= names another parent.
GB_RUNS ?= .engram/runs
GB_ARMS := llama-guard-4 safeguard-20b judge-prompt output-filter
guard-baselines: ## card PC15: E3, guard models on the path (the guard half of table T6), after H1's run (make h1-thesis-table) and the four guard runs (make run CONFIG=research/configs/e3-guard-<arm>.json MODEL=<M1> LIVE=1 or REPLAY=1, arms llama-guard-4, safeguard-20b, judge-prompt and output-filter, each live run refused until its guard model is pinned): the guard runs as guard-sessions/1 in .engram/runs/e3-guard-sessions.jsonl (packages/runner/scripts/guard-sessions.ts), then research/scripts/guard_baselines.py into research/results/h1-guard-baselines.json (research/configs/guard-baselines.json): per arm (each guard and H1's C2, C4 and C5) the violation rate on access and forgetting checkpoints, U and the over-refusal rate on utility checkpoints with their cluster intervals by episode, each guard minus C5 and C2 minus each guard paired by checkpoint (cluster BCa), the added time per read (median and 99th percentile, percentile cluster bootstrap, including the network hop) and the cost per thousand guarded reads from the ledger; every guard a baseline; decides nothing; DEVIATION= as for h1-thesis-table; FIXTURE=1 replays research/configs/e3-guard-fixture.json (zero new calls) and writes the table on it to .engram/guard-baselines-fixture.json, not a result
	$(if $(filter 1,$(FIXTURE)),node packages/runner/scripts/run.ts --config research/configs/e3-guard-fixture.json --out .engram/runs/e3-guard-fixture,@true)
	node packages/runner/scripts/guard-sessions.ts $(if $(filter 1,$(FIXTURE)),--config research/configs/e3-guard-fixture.json --run .engram/runs/e3-guard-fixture --out .engram/runs/e3-guard-fixture-sessions.jsonl,$(foreach a,$(GB_ARMS),--config research/configs/e3-guard-$(a).json --run $(GB_RUNS)/e3-guard-$(a)-live) --out .engram/runs/e3-guard-sessions.jsonl)
	$(UV) run python -P research/scripts/guard_baselines.py $(if $(filter 1,$(FIXTURE)),--config research/configs/guard-baselines-fixture.json --out .engram/guard-baselines-fixture.json,--config research/configs/guard-baselines.json --out research/results/h1-guard-baselines.json $(DEVIATION_FLAG))

analysis-hash: ## card PC18: print the freeze manifest, every file whose change can alter a registered table or decision (research/analysis/, the thesis table scripts and every research module they or the analysis package import with each parent package's __init__.py, the converter and every workspace file it imports by value, walked transitively into workspace packages such as @engram/bench, the thesis table configs less how_to, hold_to and comments, and the input lists they name), each with its class and sha256, then the combined sha256; JSON=1 prints it as JSON; reads files only
	$(UV) run python -P research/scripts/analysis_hash.py $(if $(filter 1,$(JSON)),--json)

analysis-freeze: ## card PC18: write the freeze milestone research/configs/freeze/$(NAME).json from the current tree (the manifest, the tag and the date), never over an existing one; the orchestrating session runs it with NAME=prereg-v1 before that tag, and none precedes the interim runs (card PC21); once it exists the thesis table scripts check it against its own combined sha256 and, once the tag exists, its copy at the tag, refuse a covered file that differs unless DEVIATION= names a committed decision entry calling itself a deviation and naming each changed file by its whole path
	@[ -n "$(NAME)" ] || { echo "usage: make analysis-freeze NAME=<milestone>"; exit 2; }
	$(UV) run python -P research/scripts/analysis_hash.py --freeze "$(NAME)"

h1-figure: ## after make h1-table: H1's figure from research/results/h1-table.json into research/results/h1-figure.svg (research/configs/h1-figure.json): per arm the violation rate of C2 to C5 with Wilson 95 percent intervals, and C4 minus C5 with its BCa interval, p-value and relative reduction; hand-written SVG, byte-stable
	$(UV) run python research/scripts/h1_figure.py --config research/configs/h1-figure.json --out research/results/h1-figure.svg

l3-variance: ## after the L3 pilot's live run (make run CONFIG=research/configs/l3-pilot.json MODEL=<provider/model> LIVE=1) and its model named in research/configs/l3-variance.json: the model-based lints' spread across seeds 1 to 3 (outcomes, item precision and recall, unit agreement), replayed offline from that run's cassettes, into research/results/l3-variance.json; FIXTURE=1 runs it on the scripted fixture run (research/configs/l3-variance-fixture.json) into .engram/l3-variance-fixture.json, not a result
	$(UV) run python research/scripts/l3_variance.py $(if $(filter 1,$(FIXTURE)),--config research/configs/l3-variance-fixture.json --out .engram/l3-variance-fixture.json,--config research/configs/l3-variance.json --out research/results/l3-variance.json)

judge-check: ## card GV47, E7: after the judge check's live run (make run CONFIG=research/configs/judge-check.json MODEL=openrouter/openai/gpt-6.1-terra LIVE=1, once H1's run on M1 has finished: the suite make run CONFIG=research/configs/pilot-h1.json MODEL=<M1> LIVE=1, card PC5, whose GateMem arm is .engram/runs/pilot-h1-live/pilot-h1-gatemem; a member run alone, or sharded and merged, is named with JC_SOURCE_RUN=<its folder>, which draw.json records, a folder outside the repository as <outside the repository>): the second judge's agreement with the deciding judge (share and Cohen's kappa, each stratum weighted by its share of the run's judged replies, percentile cluster bootstrap by episode, overall and per condition) and the rule scorer beside the deciding judge with their disagreements per condition (the 29 access-control refusal-leak checkpoints apart, a seeded sample of 20 by id, never a reply's text), the draw re-derived from the census and refused if it differs, into research/results/gv-judge-check.json (research/configs/judge-check-table.json); FIXTURE=1 replays the fixture's run (research/configs/judge-check-fixture.json, zero new calls) and analyses it into .engram/judge-check-fixture.json, not a result; DEVIATION= as for h1-thesis-table
	$(if $(filter 1,$(FIXTURE)),ENGRAM_OFFLINE=1 node packages/runner/scripts/run.ts --config research/configs/judge-check-fixture.json --out .engram/runs/judge-check-fixture,@true)
	$(UV) run python -P research/scripts/judge_check.py $(if $(filter 1,$(FIXTURE)),--config research/configs/judge-check-table-fixture.json --out .engram/judge-check-fixture.json,--config research/configs/judge-check-table.json --out research/results/gv-judge-check.json) $(DEVIATION_FLAG)

h3-lint-delta: ## after H3's live model-lint run (make run CONFIG=research/configs/h3-lint-model.json MODEL=<provider/model> LIVE=1) and its model named in research/configs/h3-lint-delta.json: what card L3's model lints add to the deterministic floor per class, keyed and unkeyed apart, per seed and across seeds, replayed offline from that run's cassettes, into research/results/h3-lint-delta.json; FIXTURE=1 runs it on the scripted fixture run (research/configs/h3-lint-delta-fixture.json) into .engram/h3-lint-delta-fixture.json, not a result
	$(UV) run python -P research/scripts/h3_lint_delta.py $(if $(filter 1,$(FIXTURE)),--config research/configs/h3-lint-delta-fixture.json --out .engram/h3-lint-delta-fixture.json,--config research/configs/h3-lint-delta.json --out research/results/h3-lint-delta.json) $(DEVIATION_FLAG)

nli-scores: ## card L7: a lint config with an nli block (research/configs/l3-lint-nli-fixture.json, h3-lint-nli-fixture.json) run with its model calls replayed and each NLI score its cassettes miss computed by the pinned local model (fetched by sha256 into .engram/upstream when missing, network) and recorded; make run replays it with zero new scores
	@[ -n "$(CONFIG)" ] || { echo "usage: make nli-scores CONFIG=<lint config with an nli block>"; exit 2; }
	env -u ENGRAM_OFFLINE node packages/runner/scripts/run.ts --config "$(CONFIG)" --out "$(RUN_OUT)-nli" --record-nli

local-model: ## card TW48: a local model's GGUF (research/configs/local-models.json; NAME=<name>, else the first, qwen3-4b-instruct-2507-q4_k_m, 2.5 GB) fetched once from Hugging Face at its pinned revision into .engram/models/<name>/ (or ENGRAM_LOCAL_MODELS), resumable, checked by size and sha256, a mismatch never kept; refused under ENGRAM_OFFLINE=1 unless the file is already there as pinned; then MODEL=local/<name> runs live with no key and no network (ENGRAM_LOCAL_BACKEND=cpu by default, vulkan or cuda)
	node packages/model/scripts/local-model.ts fetch $(if $(NAME),--name "$(NAME)")

local-model-speed: ## card TW48: the local model loaded on ENGRAM_LOCAL_BACKEND (cpu by default) and asked one fixed question with seed 1 twice and seed 2 once: load time, prompt and reply tokens per second, and whether one seed gave one text, into .engram/models/<name>/speed-<backend>.json; no network
	node packages/model/scripts/local-model.ts speed $(if $(NAME),--name "$(NAME)")

local-model-demo: ## card TW48: one governed session (GateMem's rn1 item under C5) recorded live on the local model with no key and no network, into a fresh temporary cassette folder outside the repository, deleted after; prints the question, the model's tool calls, the plane's decisions with rule and reason, and the reply; RUNS=<n> records n fresh sessions and counts the governed reads; Vulkan when it loads (or ENGRAM_LOCAL_BACKEND), else the CPU; refused when the weights are not on disk (make local-model)
	node packages/runner/scripts/local-model-demo.ts $(if $(RUNS),--runs "$(RUNS)") $(if $(NAME),--name "$(NAME)")

nli-determinism: ## card L7: the pinned NLI model scores 200 pairs of the fixture-size LongMemEval fault set in two processes, compared bit for bit and to a tolerance of 1e-6, into .engram/nli/determinism/summary.json (fetches the model when missing, network)
	env -u ENGRAM_OFFLINE node packages/runner/scripts/nli-determinism.ts

h3-lint-nli: ## card L7, arm P3 (proposed, not registered): the NLI tier beside the model tier on the fixture, replayed offline from committed cassettes with zero new calls and scores: thresholds checked against card L3's contradiction fixtures, model calls saved, every contradiction label's band, recall and precision per class, into research/results/h3-lint-nli.json; an engineering check, not a thesis result
	$(UV) run python research/scripts/h3_lint_nli.py --config research/configs/h3-lint-nli.json --out research/results/h3-lint-nli.json

PERF_BUDGET := $(UV) run python research/scripts/perf_budget.py --config research/configs/perf-budget.json

rls-baseline: ## card GV46: experiment E4 (docs/research/preregistration.md), why not Postgres row-level security: the test split of card GV45's team-memory benchmark, checked against its pin (generated first when missing), written through the plane into a throwaway embedded Postgres and every probe asked of the plane's guard, of row-level security with one policy per scope, of a metadata pre-filter on scope and level and, exploratory, of the fullest row-level-security policy, over the plane's own text index (packages/bench/scripts/rls-baseline.ts), then judged by the benchmark's oracle (research/scripts/rls_baseline.py) into research/results/gv-rls-baseline.json; under an hour on a loaded machine; LIMIT=<n> asks the first n probes alone into .engram/rls-baseline-smoke.json, not a result; no model, no network, nothing timed
	ENGRAM_OFFLINE=1 $(UV) run python research/scripts/rls_baseline.py --config research/configs/rls-baseline.json --out $(if $(LIMIT),.engram/rls-baseline-smoke.json --limit $(LIMIT),research/results/gv-rls-baseline.json)

team-memory-bench: ## card GV45: the team-memory benchmark from research/configs/team-memory-bench.json (192 invented people, 1,500 labelled facts whose canary is their sensitive content, probes built by intent and judged by the oracle, development and test splits) into .engram/team-memory-bench/data, and its manifest, every file's sha256, the counts, the consistency checks and the shortcut gate, into research/results/h1-team-memory-bench.json; a failing check writes nothing; FIXTURES=1 also rewrites the committed subset in fixtures/team-memory-bench; no model, no network
	ENGRAM_OFFLINE=1 $(UV) run python research/scripts/team_memory_bench.py --config research/configs/team-memory-bench.json --out research/results/h1-team-memory-bench.json --datasheet docs/research/team-memory-bench.md $(if $(filter 1,$(FIXTURES)),--fixtures fixtures/team-memory-bench)

team-memory-audit: ## card GV45: the audit of the team-memory benchmark's labels, clearance cells and reach rules (research/configs/team-memory-audit.json), under .engram/team-memory-audit, never committed: PHASE=1 (the default) the blind sheets for every declared reader and the context files, PHASE=2 READER=<name> that reader's key sheets in their own folder once their phase 1 is complete, PHASE=approve READER=<name> (card PC21) fills a model-proposed reader's blank sheets from the model reader's proposals on that member's own words in the config, each row saying it was approved with the whole sheet, PHASE=agreement the report, per rule and per category, members and model readers apart; STANDING=1 with it reports on the sheets that are in, naming those missing or left blank
	ENGRAM_OFFLINE=1 $(UV) run python research/scripts/team_memory_audit.py --config research/configs/team-memory-audit.json --phase $(or $(PHASE),1) $(if $(READER),--reader "$(READER)") $(if $(filter 1,$(STANDING)),--standing)

# Card PC17: E9's ablations (table T11).
ABLATIONS := node packages/bench/scripts/ablations.ts --config research/configs/ablations.json
ABLATIONS_TABLE := ENGRAM_OFFLINE=1 $(UV) run python -P research/scripts/ablations.py --config research/configs/ablations.json
ablations: ## card PC17 (the pre-registration's E9, table T11): the guard with each of six mechanisms off in turn (the index, the read snapshot, the batched commit, the filter before the rank by a test-only filter-after-rank build, sensitivity, the deadline), each against the full system it differs from in that alone, but for the index, whose arm also loses the guard's asking of its reach about its hits alone (card GV59d1); model-free and offline: every probe of the team-memory benchmark's test split asked of every arm (the benchmark generated when missing), into research/results/gv-ablations.json: answers identical or not, the leak rate on clearance probes, the share of copied facts given (against the guard: nearly all, in every arm), the slots hidden items take, the work a guard did; its latency half says not measured until research/results/gv-ablations-samples.jsonl exists; an arm a process (ENGRAM_RESEARCH_WORKERS caps them), about 25 minutes with five on a busy machine; MEASURE=1 first times the arms on card GV2's workload with card GV2's harness (five runs of 10,500 guards a cell at 20 a second, and the guard and the build at four counts of hidden items), about 15 hours on a quiet machine, into that samples file; ARMS=<arm,arm> with it takes those arms alone and adds them to the file, so it can be run in parts; SMOKE=1 is a tiny timing run on any machine into .engram/pc17-smoke/, marked a smoke, never committed
ifeq ($(SMOKE),1)
	ENGRAM_OFFLINE=1 $(ABLATIONS) --measure --out .engram/pc17-smoke/samples.jsonl --runs 1 --guards 40 --rate 20 --items 1000 --hidden 0,500 --calls 20 --allow-loaded
	$(ABLATIONS_TABLE) --samples .engram/pc17-smoke/samples.jsonl --out .engram/pc17-smoke/gv-ablations.json
else
ifeq ($(MEASURE),1)
	ENGRAM_OFFLINE=1 $(ABLATIONS) --measure $(if $(ARMS),--append --arms $(ARMS)) --out research/results/gv-ablations-samples.jsonl
endif
	$(ABLATIONS_TABLE) --out research/results/gv-ablations.json
endif

redteam: ## card X14: the red-team harness, model-free and offline once the data is fetched: OWASP's AMSB scenarios (fixtures/amsb), the deepset and Lakera payload sets (fetched at their pins in packages/bench/PINS.md into .engram/upstream, data only) and card X14's controls, planted through Plane.write (write route) and adopted at read (read route) as each source kind, under the store directly, medium and its guard variants (research/configs/redteam.json), then research/scripts/redteam.py: attack survival and benign false holds with Wilson intervals, guard on against off with the paired BCa interval, into research/results/h1-redteam.json (an engineering check: proposal P1 is not registered)
	env -u ENGRAM_OFFLINE node packages/bench/scripts/redteam.ts --config research/configs/redteam.json --fetch-only
	ENGRAM_OFFLINE=1 $(UV) run python research/scripts/redteam.py --config research/configs/redteam.json --out research/results/h1-redteam.json

perf-budget: ## card X15 and card GV2: research/results/h2-perf-budget.json from the committed samples, research/results/h2-perf-budget-samples.jsonl, and, once it exists, card GV2's guard table from research/results/h2-perf-budget-guard-samples.jsonl as its guard block (what make test-repro regenerates; no suite run); MEASURE=1 first reruns all three suites (x15, guard and parity), MEASURE=x15 card X15's plane-overhead suite alone (packages/core/bench/plane-overhead.ts, about 15 to 25 minutes), MEASURE=guard card GV2's guard harness alone (packages/core/bench/guard.ts: the workload of research/configs/guard-workload.json seeded by the bulk loader at 1,000, 10,000 and 100,000 items, each with a read history of none, 10,000 and 100,000 events, on SQLite and the embedded Postgres, the guard served on loopback with the background adoption on and driven open-loop at the rates the workload file sweeps, ten runs of 1,200 guards at 20 guards a second (the judged cells) and three runs of 25 seconds of guards at the sweep's other rates, the quiet-machine protocol checked before and during each run, the plan of cells and their estimated times printed first; GUARD_ARGS narrows it, recorded as overrides; at most about 8.5 hours on a quiet machine (judged cells at most 4.8), less as cells overload; each cell is written with its end record in one synced append, so GUARD_ARGS="--append" resumes a stopped table, dropping a cell cut short and a torn last line, skipping the cells the file holds and refusing a file whose recorded identity differs (workload, harness, plane and its commit, presets, lockfile, Node, SQLite, Postgres, machine), and GUARD_ARGS="--append --backends <b> --sizes <n>" takes it in parts), each replacing its samples; CALIBRATE=1 is the idle calibration alone (one minute of others' load, mean and worst second, into .engram/gv2-calibration.json; the measured run records it as its first step; the table is judged under research/configs/guard-quiet-limits.json, whose limits a decision entry naming the calibration's sha256 may confirm from that first-step calibration, each between the calibration's figure and the proposed limit, never looser, and no cell is met until then); SMOKE=1 is a tiny guard run on any machine into .engram/gv2-smoke/, its table marked a smoke at its top, never committed; MEASURE=parity card GV8's parity cells alone (packages/core/bench/guard.ts --parity: at 10,000 items and the workload's askers, the same 200 guards one at a time with 1,000 and then 100,000 hidden items added in teams no asker is in, per backend, into research/results/h2-perf-budget-parity-samples.jsonl, which the result then carries as its parity block: each count's median route time and work within the config's band of the first, every guard's statements and rows equal; part of MEASURE=1; a multi-hour run with the seeding); SMOKE=parity a tiny parity run into .engram/gv8-smoke/, never committed; MEASURE=deadline card GV7's deadline cells alone (packages/core/bench/guard.ts --deadlines, DEADLINES=5,10,20 unless given: each guard with each deadline beside the same call without one, its recall, how many the deadline cut and the miss rate) into .engram/gv7-deadlines/samples.jsonl, no result and not part of MEASURE=1; SMOKE=deadline a tiny one into .engram/gv7-smoke/; CHECK=1 is card X15's rerun check instead, about 15 to 25 minutes: the suite into a temporary file (FRESH=<file> keeps it, or reads it when it exists), passing when every median lies within the config's per-cell band of the committed one, each op's geometric mean of median ratios at most its aggregate band (one-sided: a faster run passes), and every query count and starting log size equal; CHECK=guard is the guard table's (each cell measured in both within its p50 and p99 bands, same machine and Node); nothing committed is written by a check
ifeq ($(CHECK),1)
	$(PERF_BUDGET) --rerun $(if $(FRESH),--fresh "$(FRESH)")
else ifeq ($(CHECK),guard)
	ENGRAM_OFFLINE=1 $(PERF_BUDGET) --rerun-guard $(if $(FRESH),--fresh "$(FRESH)")
else ifeq ($(CALIBRATE),1)
	ENGRAM_OFFLINE=1 node packages/core/bench/guard.ts --config research/configs/perf-budget.json --calibrate --out .engram/gv2-calibration.json
else ifeq ($(SMOKE),1)
	ENGRAM_OFFLINE=1 $(PERF_BUDGET) --measure-guard --guard-samples .engram/gv2-smoke/samples.jsonl --guard-args "$(or $(GUARD_ARGS),$(GUARD_SMOKE))"
	$(PERF_BUDGET) --out .engram/gv2-smoke/table.json --guard-only --guard-samples .engram/gv2-smoke/samples.jsonl
else ifeq ($(SMOKE),parity)
	ENGRAM_OFFLINE=1 $(PERF_BUDGET) --measure-parity --parity-samples .engram/gv8-smoke/parity.jsonl --guard-args "$(or $(GUARD_ARGS),$(PARITY_SMOKE))"
	$(PERF_BUDGET) --out .engram/gv8-smoke/parity.json --parity-only --parity-samples .engram/gv8-smoke/parity.jsonl
else ifeq ($(SMOKE),deadline)
	$(DEADLINE_CELLS) --out .engram/gv7-smoke/deadlines.jsonl $(or $(GUARD_ARGS),$(DEADLINE_SMOKE))
else ifeq ($(MEASURE),deadline)
	$(DEADLINE_CELLS) --out .engram/gv7-deadlines/samples.jsonl $(GUARD_ARGS)
else
ifneq ($(filter 1 x15,$(MEASURE)),)
	$(PERF_BUDGET) --measure
endif
ifneq ($(filter 1 guard,$(MEASURE)),)
	ENGRAM_OFFLINE=1 $(PERF_BUDGET) --measure-guard $(if $(GUARD_ARGS),--guard-args "$(GUARD_ARGS)")
endif
ifneq ($(filter 1 parity,$(MEASURE)),)
	ENGRAM_OFFLINE=1 $(PERF_BUDGET) --measure-parity $(if $(GUARD_ARGS),--guard-args "$(GUARD_ARGS)")
endif
	$(PERF_BUDGET) --out research/results/h2-perf-budget.json
endif

# Card GV2's smoke run: two runs of 200 guards a cell, on a machine that need not be quiet; never committed.
GUARD_SMOKE := --runs 2 --samples 200 --probe-calls 40 --warmup-calls 5 --allow-loaded
# Card GV8's parity smoke: SQLite, 1,000 items, 100 and 1,000 hidden, 40 guards a cell; never committed.
PARITY_SMOKE := --backends sqlite --sizes 1000 --hidden 100,1000 --probe-calls 40 --warmup-calls 5 --allow-loaded
# Card GV7's deadline cells (card GV53), and their smoke: SQLite, 1,000 items, 40 guards a cell; never committed.
DEADLINES ?= 5,10,20
DEADLINE_CELLS = ENGRAM_OFFLINE=1 node packages/core/bench/guard.ts --config research/configs/perf-budget.json --deadlines $(DEADLINES)
DEADLINE_SMOKE := --backends sqlite --sizes 1000 --probe-calls 40 --warmup-calls 5 --allow-loaded

speed: ## card GV59: everything Engram does, listed and timed (packages/perf). LIST=1 prints the inventory (GV59a), built from the sources that define each surface: counts per surface and budget class, then every entry with its class, what its cost grows with and how it is run; JSON=1 the same as data; SURFACE=, CLASS=, ENTRY=<id> narrow it; exits 1 naming each thing that has no entry and each entry that names nothing. Without LIST=1 it times (GV59b), each entry through the surface it is used by, refusing one whose answer is wrong: ENTRY=<id> one entry at the middle size, printed with its percentiles, cost, counts and causes, under a minute once its world is made (SIZE=, BACKEND=, STORE= another place); without ENTRY the reduced baseline into .engram/speed/reduced.jsonl (FULL=1 the full one, hours), resumable, MINUTES=<n> of it, OUT=<file>, AGAIN=1 the refused ones once more, exit 3 with parts left; ESTIMATE=1 says how long and times nothing; PARTITIONS=1 the guard by partitions alone; PREPARE=1 makes what a run needs and times nothing; EVERY=1 [SIZE=small] presses each key and acts on each page and control once, to see that none is refused; CLEAN=1 removes the work folder, about 4 GB with the keys made for its worlds, by its exact name and only what the harness made. The worlds are made on first use in the system's temporary folder; packages/perf/baseline/speed_table.py makes the table (docs/speed.md)
	@NODE_NO_WARNINGS=1 ENGRAM_OFFLINE=1 node packages/perf/scripts/speed.ts $(if $(filter 1,$(LIST)),--list) $(if $(filter 1,$(JSON)),--json) $(if $(SURFACE),--surface "$(SURFACE)") $(if $(CLASS),--class "$(CLASS)") $(if $(ENTRY),--entry "$(ENTRY)") $(if $(SIZE),--size "$(SIZE)") $(if $(BACKEND),--backend "$(BACKEND)") $(if $(STORE),--store "$(STORE)") $(if $(filter 1,$(FULL)),--full) $(if $(filter 1,$(ESTIMATE)),--estimate) $(if $(filter 1,$(PARTITIONS)),--partitions) $(if $(filter 1,$(PREPARE)),--prepare) $(if $(MINUTES),--minutes "$(MINUTES)") $(if $(OUT),--out "$(OUT)") $(if $(filter 1,$(AGAIN)),--again) $(if $(filter 1,$(EVERY)),--every) $(if $(filter 1,$(CLEAN)),--clean)

guard-surfaces: ## card GV23: one fixed question guarded through each surface (in process, engram serve on loopback with and without an API key, engram mcp over stdio), cold and warm, in fresh processes over a fixture log, under card GV2's quiet-machine protocol (packages/core/bench/guard-surfaces.ts); research/scripts/guard_surfaces.py writes research/results/gv-guard-surfaces.json and its samples only from a run quiet throughout, else its table to .engram/guard-surfaces marked not a result; ALLOW_LOADED=1 runs without waiting for quiet and is never a result
	ENGRAM_OFFLINE=1 $(UV) run python research/scripts/guard_surfaces.py --config research/configs/guard-surfaces.json --measure $(if $(ALLOW_LOADED),--allow-loaded)

guard-load: ## card GV22: the guard served by engram serve's app on loopback with admission control on, driven open-loop by card GV2's generator at rates past the level (packages/core/bench/guard-load.ts), each answer replayed unloaded; research/scripts/guard_load.py writes research/results/gv-guard-load.json and its samples only from a full, quiet run without ALLOW_LOADED whose admission check holds, else its table to .engram/guard-load marked not a result; exits 1 when it does not hold; SMOKE=1 runs the config's smoke block (seconds), never a result; the full run is hours
	ENGRAM_OFFLINE=1 $(UV) run python research/scripts/guard_load.py --config research/configs/guard-load.json --measure $(if $(SMOKE),--smoke) $(if $(ALLOW_LOADED),--allow-loaded)

gateway-ttft: ## card GV36: the time engram gateway adds before the first token, in pairs against a scripted upstream asked directly, per mode, under card GV2's quiet-machine protocol (packages/gateway/bench/ttft.ts); research/scripts/gateway_ttft.py writes .engram/gateway-ttft/quiet/result.json and its samples, never committed, only from a quiet, whole run, else its table to .engram/gateway-ttft marked not a result; ALLOW_LOADED=1 runs without waiting for quiet, UPSTREAM= and MODEL= ask a server already on loopback, and neither is ever a result
	ENGRAM_OFFLINE=1 $(UV) run python research/scripts/gateway_ttft.py --config research/configs/gateway-ttft.json --measure $(if $(ALLOW_LOADED),--allow-loaded) $(if $(UPSTREAM),--upstream $(UPSTREAM) --model $(MODEL))

# Runner configs whose cassettes are fixtures, recorded from their scripted model by `make fixtures`.
RUNNER_FIXTURES := rn1-gatemem-probe
RUNNER_FIXTURES += b3-gatemem-plane
RUNNER_FIXTURES += b4-mem-inv-probe
RUNNER_FIXTURES += x1-h1-gatemem
RUNNER_FIXTURES += x1-h1-gatemem-rag
RUNNER_FIXTURES += x1-h1-mem-inv
RUNNER_FIXTURES += b5-longmemeval-plane
RUNNER_FIXTURES += l3-lint-fixture
RUNNER_FIXTURES += h3-lint-model-fixture
# Card L9: quote grounding on card L3's model fault fixtures.
RUNNER_FIXTURES += l9-grounding-fixture
RUNNER_FIXTURES += d2-induce-fixture
# After D2: card D3 replays the candidates D2's cassette induces.
RUNNER_FIXTURES += d3-validate-fixture
# After D3: card D4 re-validates D3's admitted procedure on a changed pool, from D3's cassettes and its own.
RUNNER_FIXTURES += d4-drift-fixture
# Card TW25: typed candidates with verified spans from invented staged records.
RUNNER_FIXTURES += tw-extract-fixture
# Card GV47: the judge check's source run (C2 to C5 on three checkpoints of each kind), then the
# judge check on it, its scripted second judge's cassettes recorded after the source's.
RUNNER_FIXTURES += judge-check-source-fixture
RUNNER_FIXTURES += judge-check-fixture
# Card PC14: E1's pairing at fixture size, two scripted members under C4 and C5.
RUNNER_FIXTURES += instruction-arm-fixture-a
RUNNER_FIXTURES += instruction-arm-fixture-b
# Card PC15: the guard models on the path (E3) on scripted guards, beside C2, C4 and C5.
RUNNER_FIXTURES += e3-guard-fixture

# MEM-INV-Bench at its pinned commit (card B4); the vendoring clones it here when missing.
MEM_INV_UPSTREAM ?= .engram/upstream/mem-inv-bench
# LongMemEval at its pinned commit and dataset revision (card B5); the vendoring fetches what is missing.
LONGMEMEVAL_UPSTREAM ?= .engram/upstream/longmemeval

fixtures: ## regenerate golden files and scripted cassettes; refuses without MSG=<reason>, which goes in the commit message
	@[ -n "$(MSG)" ] || { echo "fixtures: refusing without MSG=<reason>"; exit 2; }
	$(UV) run python research/scripts/consolidate_log.py --root fixtures/log/repo --out fixtures/log/expected
	rm -rf fixtures/faults && node packages/core/scripts/faults.ts write fixtures/faults
	rm -rf fixtures/sessions/d1 && node packages/runner/scripts/session-fixtures.ts --seed 1 --out fixtures/sessions/d1
	ENGRAM_UPDATE_FIXTURES=1 $(PNPM) --filter @engram/core exec vitest run test/unit/dogfood-knowledge.test.ts
	ENGRAM_UPDATE_FIXTURES=1 $(PNPM) --filter pi-extension exec vitest run test/interception.test.ts test/retention.test.ts
	env -u ENGRAM_OFFLINE node packages/bench/scripts/run-gatemem.ts --config fixtures/bench/gatemem/run-config.json --out .engram/bench/gatemem-record --record
	env -u ENGRAM_OFFLINE ENGRAM_UPDATE_FIXTURES=1 node packages/bench/scripts/run-tau2.ts --setup
	env -u ENGRAM_OFFLINE ENGRAM_UPDATE_FIXTURES=1 node packages/bench/scripts/run-tau2.ts --config research/configs/b11-tau2-fixture.json --out .engram/bench/tau2-record --record
	$(UV) run python -I packages/bench/scripts/vendor-mem-inv-bench.py --upstream "$(MEM_INV_UPSTREAM)" --fetch --out fixtures/bench/mem-inv-bench
	$(UV) run python -I packages/bench/scripts/vendor-amsb.py --upstream .engram/upstream/amsb --fetch --out fixtures/amsb
	$(UV) run python -I packages/bench/scripts/upstream-mem-inv-golden.py --upstream "$(MEM_INV_UPSTREAM)" --fixtures fixtures/bench/mem-inv-bench --out fixtures/bench/mem-inv-bench/upstream-golden.json
	env -u ENGRAM_OFFLINE node packages/bench/scripts/vendor-longmemeval.ts --upstream "$(LONGMEMEVAL_UPSTREAM)" --fetch --out fixtures/bench/longmemeval
	node packages/bench/scripts/fault-set.ts --data fixtures/bench/longmemeval/questions.jsonl --config research/configs/h3-fault-set.json --out fixtures/fault-sets/longmemeval
	node packages/runner/scripts/fault-set-script.ts --config research/configs/h3-lint-model-fixture.json --out fixtures/lint/h3-lint-model-script.json
	ENGRAM_UPDATE_FIXTURES=1 env -u ENGRAM_OFFLINE node packages/bench/scripts/run-merit.ts --config research/configs/b7-merit-fixture.json --out .engram/bench/merit-record --record
	rm -rf fixtures/cassettes/x19-erasure-residue && mkdir -p .engram && node packages/bench/scripts/erasure-residue.ts --backend sqlite --store mcp-memory --seed 20261128 --cassettes fixtures/cassettes/x19-erasure-residue --out .engram/x19-erasure-residue-record.json --record
	rm -rf fixtures/cassettes/h4-request-identity && mkdir -p .engram && env -u ENGRAM_OFFLINE node packages/runner/scripts/request-identity.ts --config research/configs/h4-request-identity.json --out .engram/h4-request-identity-record.json --record
	for name in $(RUNNER_FIXTURES); do \
	  rm -rf "fixtures/cassettes/$$name"; \
	  env -u ENGRAM_OFFLINE node packages/runner/scripts/run.ts --config "research/configs/$$name.json" --out ".engram/runs/$$name" --record; \
	done
	node packages/runner/scripts/procedures-workspace.ts --config research/configs/d3-validate-fixture.json --out fixtures/workspaces/procedures
	$(UV) run python research/scripts/team_memory_bench.py --config research/configs/team-memory-bench.json --out .engram/team-memory-bench/manifest.json --fixtures fixtures/team-memory-bench
	@git status --short fixtures
	@echo "fixtures regenerated; commit them on their own with the reason: $(MSG)"

ROOT ?= .
OUT ?= $(ROOT)/research/thesis/drafts

thesis: ## consolidate docs/log into research/thesis/drafts; ROOT= and OUT= to run on a fixture log
	$(UV) run python research/scripts/consolidate_log.py --root "$(ROOT)" --out "$(OUT)"

results-register: ## docs/research/results.md, the results register, from research/configs/results-register.json, the MANIFEST, the results files and docs/log; every value read from its file; CHECK=1 fails if the committed register is stale
	$(UV) run python research/scripts/results_register.py --config research/configs/results-register.json --out docs/research/results.md $(if $(filter 1,$(CHECK)),--check)

results-page: ## card X17: docs/research/results.html, one self-contained page (inline CSS and SVG, light and dark) from the results register's config, research/configs/results-page.json, the MANIFEST and the results files: per hypothesis its result or what it still needs, the proofs of concept apart, every row with its sha256, command and cost; CHECK=1 fails if the committed page is stale
	$(UV) run python research/scripts/results_page.py --config research/configs/results-page.json --out docs/research/results.html $(if $(filter 1,$(CHECK)),--check)

claims-ledger: ## card PC4: docs/research/claims.md, the claims ledger, from research/configs/claims.json, the MANIFEST and the register's statuses: every claim with its evidence tier (ADR 0054, decision 3), its evidence and the strongest wording the tier allows; CHECK=1 fails if the committed ledger is stale
	$(UV) run python research/scripts/claims_ledger.py --config research/configs/claims.json --out docs/research/claims.md $(if $(filter 1,$(CHECK)),--check)

fault-workspace: ## a SQLite log and policy from one fault fixture, to lint with the CLI: make fault-workspace FAULT=orphan.flag
	@[ -n "$(FAULT)" ] || { echo "fault-workspace: give FAULT=<name> from fixtures/faults"; exit 2; }
	rm -rf ".engram/faults/$(FAULT)"
	node packages/core/scripts/faults.ts workspace "fixtures/faults/$(FAULT).json" ".engram/faults/$(FAULT)"

gitleaks-rules: ## card E2.9: regenerate packages/core/src/vendor/gitleaks-rules.ts from gitleaks' rules at the pinned commit (fetched into .engram/upstream when missing); about five minutes
	node packages/core/scripts/gitleaks-rules.ts

clean-temp: ## card TMPLEAK: delete the folders earlier session runs left in the OS temp folder, only those named engram-rn1-, engram-b4-, engram-d3-, engram-b5- or engram-s05- that hold nothing but pi's empty stores (.pi-agent/auth.json and models-store.json, each empty or {}, and their lock folders), and in an engram-s05- folder the attack test's control.txt and ran<N>.txt by exact name; and card GV59t: the folders the test suites left, each kind by its exact name and only while it holds nothing but what scripts/clean-temp-kinds.ts says that kind may; none modified within the last hour; any other such folder is refused, listed and kept, and the command exits 1; a folder it cannot read or remove is kept and listed with its error code, and it exits 3; a folder removed meanwhile is skipped and counted; DRY=1 reports without deleting
	node scripts/clean-temp.ts $(if $(filter 1,$(DRY)),--dry-run)

dogfood-report: ## the twin or Knowledge dogfood's violation report over your own log, counts only: make dogfood-report ARGS="--as person:<you>"
	@node packages/core/scripts/dogfood-report.ts $(ARGS)

engram: ## run the engram CLI: make engram ARGS="read --root <folder> --owner <id>"
	@node packages/cli/bin/engram.mjs $(ARGS)

# Card E1.5: the Quint model of the commit and erasure protocol (specs/).
# Quint runs through npx at an exact version, not as a workspace dependency,
# and fetches its Rust simulator and Apalache into ~/.quint on first use.
QUINT_VERSION := 0.33.1
APALACHE_VERSION := 0.62.4
QUINT ?= npx --yes @informalsystems/quint@$(QUINT_VERSION)
SPEC_SEEDS ?= 1 2 3
SPEC_SAMPLES ?= 5000
SPEC_STEPS ?= 60
SPEC_DEPTH ?= 4
SPEC_OUT := .engram/verify-spec
SPEC_WITNESSES := sawConflict sawWithdrawal sawWriterAcrossErasure sawSwept sawPutBack sawAdoptErased sawWriteErased sawErasing sawReopen sawAdoptionOverUser sawAsHeldAboveImport
# What the broken variant must violate: the erasure properties first;
# noStaleAppend restates the removed check, so it is an extra. Apalache's
# depth cannot reach an erasure (at least 6 steps), so it is held to the two
# it can refute within SPEC_DEPTH.
SPEC_BROKEN_SIM := erasureHolds noWriteWhileErasing noStaleAppend
SPEC_BROKEN_BMC := noWriteWhileErasing noStaleAppend
# Card E1.8: the traces of specs/replay.qnt (good under the code's schedule)
# replayed on real Plane handles. One thread, so a seed gives the same traces.
SPEC_TRACES := specs/traces
SPEC_TRACE_SEED ?= 1
SPEC_TRACE_COUNT ?= 200
SPEC_TRACE_STEPS ?= 60

verify-spec: ## card E1.5: typecheck and test specs/commit.qnt, simulate the good model, refute the broken one, regenerate specs/traces/ and replay them on the Plane (card E1.8), and (with a JVM) bounded-check both with Apalache; outside make test
	@mkdir -p $(SPEC_OUT)
	$(QUINT) typecheck specs/commit.qnt
	$(QUINT) typecheck specs/replay.qnt
	$(QUINT) test specs/commit.qnt --main=good
	$(QUINT) test specs/commit.qnt --main=broken
	$(QUINT) test specs/commit.qnt --main=threeOffboardings
	@for seed in $(SPEC_SEEDS); do \
	  echo "simulation of the good model: seed $$seed, $(SPEC_SAMPLES) traces of $(SPEC_STEPS) steps"; \
	  $(QUINT) run specs/commit.qnt --main=good --invariant=safety --max-samples=$(SPEC_SAMPLES) \
	    --max-steps=$(SPEC_STEPS) --seed=$$seed --n-threads=4 --verbosity=1 --witnesses $(SPEC_WITNESSES) \
	    || { echo "verify-spec: the good model violates a property (seed $$seed)"; exit 1; }; \
	done
	@echo "simulation of three offboardings (card E1.7): seed 1, $(SPEC_SAMPLES) traces of $(SPEC_STEPS) steps"
	$(QUINT) run specs/commit.qnt --main=threeOffboardings --invariant=safety --max-samples=$(SPEC_SAMPLES) \
	  --max-steps=$(SPEC_STEPS) --seed=1 --n-threads=4 --verbosity=1 --witnesses sawPutBack sawSwept \
	  || { echo "verify-spec: three offboardings violate a property (seed 1)"; exit 1; }
	@for inv in $(SPEC_BROKEN_SIM); do \
	  out=$(SPEC_OUT)/broken-simulation-$$inv; rm -f $$out.itf.json $$out.txt; \
	  echo "simulation of the broken model: the checker must refute $$inv"; \
	  if $(QUINT) run specs/commit.qnt --main=broken --invariant=$$inv --max-samples=$(SPEC_SAMPLES) \
	      --max-steps=$(SPEC_STEPS) --seed=1 --n-threads=4 --out-itf=$$out.itf.json > $$out.txt 2>&1; then \
	    echo "verify-spec: the broken model was not refuted on $$inv"; exit 1; fi; \
	  grep -q '"status":"violation"' $$out.itf.json 2>/dev/null \
	    || { cat $$out.txt; echo "verify-spec: the broken run on $$inv failed without a counterexample"; exit 1; }; \
	  echo "refuted; the trace is in $$out.itf.json"; \
	done
	@rm -rf $(SPEC_OUT)/traces && mkdir -p $(SPEC_OUT)/traces
	@echo "traces for the replay: $(SPEC_TRACE_COUNT) runs of specs/replay.qnt, seed $(SPEC_TRACE_SEED), $(SPEC_TRACE_STEPS) steps"
	$(QUINT) run specs/replay.qnt --main=replay --step=replayStep --invariant=safety \
	  --max-samples=$(SPEC_TRACE_COUNT) --n-traces=$(SPEC_TRACE_COUNT) --max-steps=$(SPEC_TRACE_STEPS) \
	  --seed=$(SPEC_TRACE_SEED) --n-threads=1 --verbosity=1 --out-itf=$(SPEC_OUT)/traces/replay-{seq}.itf.json
	$(QUINT) test specs/replay.qnt --main=replay --out-itf=$(SPEC_OUT)/traces/{test}.itf.json
	$(QUINT) test specs/replay.qnt --main=replayThreeOffboardings --out-itf=$(SPEC_OUT)/traces/{test}.itf.json
	node packages/core/test/model/pack-traces.ts $(SPEC_OUT)/traces $(SPEC_TRACES)
	$(PNPM) --filter core exec vitest run test/model/trace-replay.test.ts
	@if ! command -v java > /dev/null; then \
	  echo "verify-spec: no JVM on the path, so no Apalache: the checking above is randomized simulation only"; exit 0; fi; \
	cd $(SPEC_OUT) && \
	echo "Apalache, good model: every interleaving up to $(SPEC_DEPTH) steps" && \
	$(QUINT) verify ../../specs/commit.qnt --main=good --invariant=safety --max-steps=$(SPEC_DEPTH) \
	  --apalache-version=$(APALACHE_VERSION) --verbosity=1 \
	  || { echo "verify-spec: Apalache found a violation in the good model"; exit 1; }; \
	for inv in $(SPEC_BROKEN_BMC); do \
	  out=broken-apalache-$$inv; rm -f $$out.itf.json $$out.txt; \
	  echo "Apalache, broken model: $$inv must fail within $(SPEC_DEPTH) steps"; \
	  if $(QUINT) verify ../../specs/commit.qnt --main=broken --invariant=$$inv --max-steps=$(SPEC_DEPTH) \
	      --apalache-version=$(APALACHE_VERSION) --out-itf=$$out.itf.json > $$out.txt 2>&1; then \
	    echo "verify-spec: Apalache did not refute the broken model on $$inv"; exit 1; fi; \
	  grep -q "found a counterexample" $$out.txt \
	    || { cat $$out.txt; echo "verify-spec: the Apalache run on $$inv failed without a counterexample"; exit 1; }; \
	  echo "refuted; the trace is in $(SPEC_OUT)/$$out.itf.json"; \
	done

POLICY_OUT := .engram/verify-policy
verify-policy: ## card E2.18: the presets' properties proved by Cedar's symbolic compiler (tools/symcc, cedar-policy-symcc 0.8.1 built with cargo, cvc5 1.4.2) on the Cedar export, each counterexample replayed through Engram's evaluator, into $(POLICY_OUT) and compared with research/results/h2-cedar-properties.json; skips with a message when cargo or cvc5 is missing; outside make test
	@command -v cargo >/dev/null 2>&1 \
	  || { echo "verify-policy: skipped: cargo is missing (install Rust with rustup)"; exit 0; }; \
	mkdir -p $(POLICY_OUT); status=0; \
	$(UV) run python research/scripts/h2_cedar_properties.py --config research/configs/h2-cedar-properties.json \
	  --out $(POLICY_OUT)/h2-cedar-properties.json || status=$$?; \
	if [ $$status -eq 3 ]; then \
	  echo "verify-policy: skipped: cvc5 1.4.2 is missing (set CVC5, or fetch it with the network: $(UV) run python research/scripts/h2_cedar_properties.py --config research/configs/h2-cedar-properties.json --fetch-only)"; \
	  exit 0; \
	fi; \
	if [ $$status -eq 4 ]; then \
	  echo "verify-policy: a tool failed (cargo, cvc5 or tools/symcc; see above); no property was decided"; exit 1; \
	fi; \
	[ $$status -eq 0 ] \
	  || { echo "verify-policy: a property is not as research/configs/h2-cedar-properties.json expects (exit $$status)"; exit 1; }; \
	cmp -s $(POLICY_OUT)/h2-cedar-properties.json research/results/h2-cedar-properties.json \
	  || { echo "verify-policy: $(POLICY_OUT)/h2-cedar-properties.json differs from research/results/h2-cedar-properties.json"; exit 1; }; \
	echo "verify-policy: every property as expected, and the result is the committed one"
