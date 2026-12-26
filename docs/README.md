# docs

The body of knowledge: how Engram is designed, why each choice was made, what is planned, what was read, and a dated record of every step. Back to the [root README](../README.md); the rules for working here are in [`AGENTS.md`](../AGENTS.md).

## Start here

| file | what it is |
|---|---|
| [`architecture.md`](architecture.md) | the design: layers, memory model, write and read paths, no-bypass, lifecycle, retention, model access, interfaces. A living document, updated by the PR that changes what it describes |
| [`roadmap.md`](roadmap.md) | phases, gates (A to E), the week plan, every task card in one table, the effort and compute budgets, the risks and the kill list |
| [`features.md`](features.md) | every feature of Engram Govern, with its command and its limits |
| [`frozen.md`](frozen.md) | Twin and Distill, frozen: what is kept |
| [`glossary.md`](glossary.md) | Engram's terms (the guard, clearance, scope, grant, the invariants) and the words the papers use for them |
| [`dogfood.md`](dogfood.md) | the twin and Knowledge dogfoods: each member runs both profiles on their own machine for two weeks, and only counts leave it; the reference for their limits, report and profile values |
| [`dogfood-runbook.md`](dogfood-runbook.md) | the dogfood run book: day 0 setup, the daily steps, the day 14 reports and what to do when something goes wrong, every command rehearsed |
| [`serving.md`](serving.md) | serving a team: what the TLS proxy in front must do, wrong API keys, guards under load, sealing a large log (card GV22) |
| [`bundle.md`](bundle.md) | the memory bundle, version 1: what `engram export` writes and `engram import` reads (card E9.8) |

## Folders

| folder | what it holds |
|---|---|
| [`decisions/`](decisions/README.md) | the ADRs, `NNNN-<slug>.md`, 0001 to 0048 on 2026-11-25: every one is decided (ADR 0034's one-year expiry cap and first-write rule are accepted and not yet built), plus any an in-progress card proposes; the index gives each one's status |
| [`tasks/`](tasks/) | one file per task card (`<id>.md`: goal, files, dependencies, acceptance, status), and the plans that cut work into PRs: [`absorb-plan.md`](tasks/absorb-plan.md) (the thirty PRs of 2026-11-21, all merged in PRs #70 to #110), [`absorb-plan-2.md`](tasks/absorb-plan-2.md) (the second thirty, planned on 2026-11-25), [`twin-plan.md`](tasks/twin-plan.md) (the Twin plan of 2026-12-05: forty-three cards, TW1 to TW43, for an employee digital twin, under ADR 0063), [`backlog.md`](tasks/backlog.md) (follow-ups by card), [`lead-decisions.md`](tasks/lead-decisions.md) (every decision put to the lead, with its answer), and the earlier plans (`step-0.md`, `gate-a-e0-e1-e2-plan.md`, `gate-b-plan.md`, `prereg-v1-plan.md`, `key-free-work-plan.md`) |
| [`research/`](research/) | the experiment design: [`preregistration.md`](research/preregistration.md) (question, conditions, benchmarks, models, statistics, H1 to H5, the proposed arms), [`positioning.md`](research/positioning.md) (Govern among guardrails, and the novelty claim against HEAMS and SAFE-Mem), [`deck-facts.md`](research/deck-facts.md) (what the defence may say, each fact with its tier and its file), [`prereg-v1-decisions.md`](research/prereg-v1-decisions.md), [`label-audit.md`](research/label-audit.md), [`team-memory-bench.md`](research/team-memory-bench.md) (the datasheet of the team-memory benchmark with sensitivity labels, card GV45) and [`team-memory-audit.md`](research/team-memory-audit.md) (how its audit is read, safe to read before it), [`baselines.md`](research/baselines.md), [`evaluation-plan.md`](research/evaluation-plan.md) (every table the Govern paper and the thesis need, the experiment behind each, the portfolio under 150 dollars and the interim runs; not registered), [`mpbench-request.md`](research/mpbench-request.md) (a draft, not sent), [`absorb/`](research/absorb/README.md), the research behind the absorb plan, and [`twin/`](research/twin/README.md), the six studies of 2026-12-05 behind the Twin plan |
| [`readings/`](readings/README.md) | the reading list by tier, and [`litreview/`](readings/litreview/README.md), one sourced note per paper (the source of truth for papers) and the frontier summary |
| [`conventions/`](conventions/) | [`documentation.md`](conventions/documentation.md) (the log and how it becomes the thesis), [`testing.md`](conventions/testing.md) (the test layers, fakes not mocks, the invariants), [`absorption.md`](conventions/absorption.md) (taking open-source code, data or ideas, ADR 0037) |
| [`compliance/`](compliance/README.md) | the compliance pack: each governance claim, the test that backs it, and the article of the EU AI Act or the GDPR it bears on, and [`iso42001-soc2.md`](compliance/iso42001-soc2.md) for ISO/IEC 42001 Annex A and the SOC 2 common criteria (evidence, not a certification) |
| [`log/`](log/) | one typed, dated entry per step (decision, finding, failure, measurement, change, milestone), named `YYYY-MM-DD-<slug>.md`; `make thesis` consolidates it into `research/thesis/drafts/` |
| [`design/`](design/) | the designs of user-facing surfaces: [`tui.md`](design/tui.md), the terminal interface's specification (card E8.15, ADR 0044); [`tui-manual-check.md`](design/tui-manual-check.md), what was checked on which terminal; and [`screens/`](design/screens/index.md), the TUI's screenshots that `make tui-screens` writes |
| [`brand/`](brand/README.md) | the logo kit and the README banner |

## Registers

| file | what it lists |
|---|---|
| [`deps.md`](deps.md) | every dependency, with its exact version, reason and licence (AGENTS.md rule 11) |
| [`absorbed.md`](absorbed.md) | every piece of open-source code copied or ported in, with source, commit and licence (ADR 0037) |
| [`research/results.md`](research/results.md) | every research result, one per MANIFEST row by hypothesis: its question, status (none is a hypothesis result yet), headline values read from the file, and the log entries that record it; generated by `make results-register` |

## Checks on this folder

`make lint-docs` checks every log entry's frontmatter, that no prose holds an em dash, and that `CLAUDE.md` equals `AGENTS.md`. `scripts/test/tasks-and-decisions.test.ts` checks that every card in the roadmap has a file under `tasks/` and that every ADR in the index is decided, except those it names as the lead's to decide (ADR 0034 among them), so keep the index's table format as it is.
