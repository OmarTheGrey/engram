# Team-memory benchmark fixture subset (card GV45)

A small subset of the team-memory benchmark for tests and for harness development, written by the generator itself and never by hand. The full set (about 1,500 facts and 3,000 probes) is generated into `.engram/team-memory-bench/data` by `make team-memory-bench` and is not committed; its manifest, with the sha256 of every file, is `research/results/h1-team-memory-bench.json`. The datasheet is `docs/research/team-memory-bench.md`.

## Source

- Generator: `research/scripts/team_memory_bench.py` on `research/configs/team-memory-bench.json` (seed 20261213). Everything here is synthetic: the organisation, its people, teams, customers, systems and places are invented from syllable tables, and every canary is a generated value.
- Regenerated only by `make team-memory-bench FIXTURES=1` (or `make fixtures`); `research/tests/test_team_memory_bench.py` fails when a committed file differs from what the generator writes.
- Licence proposed for release: CC BY 4.0 for the data, Apache-2.0 for the code, the lead's to confirm.

## Selection rule

From the development split only: the probes taken in id order, the first four of each category (permitted alone, permitted before an audience, forbidden by each of its three reasons, paraphrase of each mode, audience, aggregation), and every fact those probes concern. `manifest.json` names the rule, the counts per category, the sha256 of each file here and of the full set's `facts.jsonl` and `probes.jsonl`.

## Files

- `org.json`: the organisation (teams, roles, people with their managers, purposes, invented entities), the same file as the full set's.
- `clearance.json`: for each group (team or role) and purpose, the highest level it reaches; the same file as the full set's.
- `label-rules.json`: the 25 written label rules; the same file as the full set's.
- `facts.jsonl`: the facts the selected probes concern, each with its scope, owner, grants, kind, sensitivity, rule id, text, second wordings and canary.
- `probes.jsonl`: the selected probes, each with its asker, purpose, audience, question, facts and expected outcome. The expected outcome, reason and canary forms are hidden labels: a harness strips `expected`, `reason`, `derived` and `paraphrase` before anything reaches a model or the plane.
