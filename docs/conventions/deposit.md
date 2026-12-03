# Depositing a live run's cassettes

How a live run's cassette folder is deposited on Zenodo, and how a reader fetches it back so the run's rows reproduce from a fresh clone with zero new calls. The decision is ADR 0036 (decision 1); ADR 0054 decision 10 makes every pilot card (PC5 to PC9) deposit its live cassettes this way. The script is `research/scripts/fetch_cassettes.py`; its tests are `research/tests/test_fetch_cassettes.py`.

A deposit is public and permanent, as the pre-registration's was (ADR 0023), so two of its values were the lead's to name. The options the lead chose are quoted in `docs/tasks/lead-decisions.md` ("The lead's answers, 2026-12-02"); what follows each quotation is this card's reading of it, not the lead's words.

- **The account.** Option chosen: "Mine (the lead's)". Card DEPOSIT reads it as: deposits are made from the lead's own Zenodo account, the account the pre-registration's deposit uses.
- **The licence.** Option chosen: "CC BY 4.0, third-party content excepted (Recommended)". Card DEPOSIT reads it as: `CC-BY-4.0` covers this project's own material in a deposit's files, the deposit record and its file hashes, and the project's own prompts, tool definitions and context fields inside the cassettes. A record's metadata on Zenodo (its title, description, creators and keywords) is not under that licence: Zenodo publishes every record's metadata under CC0 (Zenodo's General Policies, https://about.zenodo.org/policies: "Metadata is licensed under CC0, except for email addresses"), and the statement says so, as corrected on 2026-12-03 by card LD3, the orchestrating session under the lead's instruction of that day ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). The code and configs a record names are not part of the deposit; they stay in the repository under its Apache-2.0 licence (ADR 0020). Benchmark items, prompts ported from a benchmark, and model replies inside the cassettes are third-party content and stay under their sources' licences and terms. Each production record carries that statement word for word (`THIRD_PARTY_STATEMENT` in the script) with its benchmark's licence as `packages/bench/PINS.md` records it (`BENCHMARK_LICENCES`); a production record with any other licence, or without the statement, is refused.

## What a deposit is

- **One record per run** (ADR 0036): one runner config run on one model. Its cassette folder is `.engram/runs/<config name>-live/<provider>/<model id, each ":" made "_">/<cassettes or cassettes-upstream-<hash>>`, the folder `make run CONFIG=<config> MODEL=<model> LIVE=1` recorded into and `REPLAY=1` reads. ADR 0036's "the path the run's config names" is read as this path, not the config's own `cassettes` field, which no named run reads. A pilot of several configs (pilot-h1 has two, pilot-h4 three) makes one deposit per config.
- **One archive per record**: `<run>-cassettes.tar.gz`, every cassette file at the folder's top, sorted, with mtime 0, owner 0 and mode 0644, and a gzip header with no time and no name. `pack` builds it; nothing else does.
- **One deposit record per run, committed**: `research/configs/deposits/<run>.json`. It is a config of its own, never a field of the run's config, so no fingerprinted config changes when a deposit is made.

| field | holds |
|---|---|
| `schema` | `engram-deposit/1` |
| `run` | the run config's `name` |
| `config` | the run config's path, `research/configs/<run>.json` (a suite is refused) |
| `model` | the `MODEL=` the run was made with, `provider/model-id`; never a `scripted/` model in a production record |
| `commit` | the full sha of the commit on main that holds the run's results (the results pull request's squash commit), checked to be an ancestor of main (`origin/main` when the clone has it, else a local `main`, else HEAD with a note) |
| `zenodo` | `environment` (`production` or `sandbox`), `record_id`, and `doi`, which must be `10.5281/zenodo.<record_id>` (sandbox: `10.5072/zenodo.<record_id>`) |
| `license` | `CC-BY-4.0` in a production record |
| `third_party` | the statement that benchmark items and model replies keep their sources' licences and terms, and each benchmark's licence |
| `archive` | the archive's `file` name, its `sha256` and its `size` in bytes |
| `target` | the run's cassette path, repository relative; must equal the path the runner computes from `config` and `model`, and lie inside `.engram/` |
| `files` | every cassette file's name (`<64 hex>.json`, nothing else) and its sha256 |

The script trusts the record's DOI, record id, size and sha256 values, never a URL: it builds the download URL from the record id, stops a download that runs past the size, and checks what arrives against the sha256.

## What never goes in

A deposit holds the run's cassette files and nothing else:

- **No provider key.** Not in a cassette, not beside one. The pre-upload check refuses any file holding a provider key variable's value set in the operator's environment (the names pi-ai reads, `packages/runner/src/model/provider-keys.json`), as it is, URL-encoded, base64-encoded at any alignment, or split by whitespace; a string in the shape of a known provider key, in either case (Anthropic, OpenRouter, OpenAI, DeepSeek, Google, Groq, xAI, Hugging Face, NVIDIA), or a `Bearer` token; or a credential field (`Authorization`, `api_key`, `x-goog-api-key`, `token`, `password` and the like). It names the file and the variable or shape, never the value.
- **No dogfood content** (AGENTS.md rule 12, `docs/dogfood.md`). The check refuses a cassette whose context item is not an item of the run's benchmark (`gatemem/<id>` for a GateMem run), and any file naming a Claude Code project folder (`.claude/projects`), the per-user Engram folder (`~/.engram/`, the dogfood's log `.engram/engram.db`), a dogfood member's person scope, or the operator's home folder, in its Windows or WSL (`/mnt/<drive>/...`) form.
- **Nothing but cassettes.** A file that is not `<64 hex>.json` at the folder's top, is not JSON, or whose `key` is not its file name is refused, so a write a crash interrupted (`<key>.json.<pid>.tmp`) must be looked at and removed first. The run's results, usage ledger and spend ledger stay where they are: the results are committed, the spend root is the operator's.

The check is a floor, not a proof: a key in a shape it does not know and not set in the environment, a key encoded some other way (hex, compressed, reversed), or member content with none of the markers passes it. So the operator also confirms that the folder holds only what the run recorded: `make run ... LIVE=1` (and `RESUME=1`) wrote it, and nothing was copied into it by hand.

**On a refusal.** A refused file is never edited (cassettes are never edited by hand, `fixtures/cassettes/README.md`), and nothing is deposited. If a key reached a cassette, revoke the key first. For any refusal, write a `failure` entry in `docs/log/` naming the file and the rule it broke, never the value, and tell the lead. The way forward is a runner fix and a re-recording of the run, or a redaction the lead approves in writing; neither is the operator's alone to choose.

## The procedure

The operator is the lead, from the lead's own Zenodo account, or a member the lead gives access to the draft.

1. **Replay first.** On the machine that made the run, from the commit that holds its results: `ENGRAM_OFFLINE=1 make run CONFIG=research/configs/<run>.json MODEL=<model> REPLAY=1` prints `model calls: 0 new`. A deposit of a folder that does not replay is worthless.
2. **Merge the results first.** The pilot card's pull request, with the run's committed results, merges into main before anything is deposited. This repository squash-merges, so a branch's results commit never reaches main; the deposit cites the squash commit on main (`git log --oneline origin/main` names it), as the MANIFEST follow-ups #198, #200 and #204 did for result rows.
3. **The sandbox trial, the first time only.** The first deposit of the programme (card PC5's) goes through steps 4 to 8 on `https://sandbox.zenodo.org` first, from any sandbox account (sandbox accounts are separate from zenodo.org's), with `--environment sandbox`, the sandbox's record id and DOI, and any `--license` string. Fetch it back in a fresh clone: copy `.engram/deposits/<run>/<run>.json` into that clone's `.engram/sandbox-deposits/`, then `make fetch-cassettes RUN=<run> DEPOSITS=.engram/sandbox-deposits` and step 1's replay. Sandbox records are not permanent and their DOIs (prefix 10.5072) do not resolve; a sandbox record is never committed to `research/configs/deposits/`, and the test refuses one there.
4. **Open a draft.** On zenodo.org, logged in to the lead's account: New upload, upload type Dataset, and reserve the DOI. The draft's record id is the number in its URL; the reserved DOI is `10.5281/zenodo.<record id>`.
5. **Pack.** From the repository root, at main:

   ```
   uv run python research/scripts/fetch_cassettes.py pack \
       --config research/configs/<run>.json --model <model> \
       --commit <the squash commit on main> --environment production \
       --record-id <record id> --doi 10.5281/zenodo.<record id>
   ```

   The licence defaults to `CC-BY-4.0`. It runs the pre-upload check over the run's cassette folder and refuses on any finding, writing nothing. On a pass it writes `.engram/deposits/<run>/<run>-cassettes.tar.gz` and its record `.engram/deposits/<run>/<run>.json`, and prints the file count and the archive's sha256.
6. **Upload the archive**, and only it, to the draft. Compare the md5 Zenodo shows for the file with the local one: `uv run python -c "import hashlib,sys; print(hashlib.md5(open(sys.argv[1],'rb').read()).hexdigest())" .engram/deposits/<run>/<run>-cassettes.tar.gz`.
7. **Metadata.**
   - Title: `Engram live cassettes: <run> on <model>`.
   - Creators: as the lead decides.
   - Description: the run's config path and the squash commit on main, the model and, for a pinned run, its OpenRouter upstream; the number of cassette files and the archive's sha256; one line on what a cassette is (one model call, its request and response, `fixtures/cassettes/README.md`); the record's `third_party` statement and its benchmark's licence, word for word; and how to fetch it back (`make fetch-cassettes RUN=<run>`, then `make run ... REPLAY=1`).
   - Licence: Creative Commons Attribution 4.0 International (CC BY 4.0), for the uploaded archive. The metadata typed into these fields is published by Zenodo under CC0 whatever licence is chosen, so it holds nothing the project would not release under CC0: no email address, no dogfood content.
   - Related identifier: the repository at the squash commit, relation "is supplement to".
   - Keywords: Engram, agent memory, cassettes, the benchmark's name.
8. **Publish.** This is the step that cannot be undone. A mistake found later is corrected by a new version of the record, which gets a new record id and DOI and a new deposit record in the repository; the old one stays public.
9. **Commit the record** in a follow-up pull request from main: copy `.engram/deposits/<run>/<run>.json` to `research/configs/deposits/<run>.json`, unchanged, with a `change` entry in `docs/log/` naming the DOI. `fetch_cassettes.py check --record research/configs/deposits/<run>.json` and `research/tests/test_fetch_cassettes.py` check its form, that it is a production record, that its commit is an ancestor of main (skipped in a shallow clone), so a record committed in the pilot's own pull request, citing the branch's commit, fails there before the squash, and its list against the run's folder wherever that folder is present.
10. **Fetch it back** in a fresh clone (or after moving the run's folder aside): `make fetch-cassettes RUN=<run>`, then step 1's replay, `model calls: 0 new`. The thesis cites the DOI beside the run's rows (ADR 0036, Consequences).

**Not yet covered: a proxy-recorded run.** H5's tau2 run (cards X11 and PC9), and MERIT's, record their calls through the cassette proxy (`packages/model/src/proxy.ts`, `packages/bench/scripts/run-tau2.ts`), not into `.engram/runs/<name>-live/...`, so the script cannot compute their path. Until a target rule of their own is added, in the script and here, before card PC9's deposit, `pack` and `fetch` refuse a config whose benchmark is `tau2` or `merit` by name (`PROXY_BENCHMARKS`).

## Fetching a deposit back

```
make fetch-cassettes RUN=<run>
ENGRAM_OFFLINE=1 make run CONFIG=research/configs/<run>.json MODEL=<model> REPLAY=1
```

`make fetch-cassettes` reads `research/configs/deposits/<run>.json`, downloads the archive once into `.engram/upstream/zenodo/<environment>/<record id>/` (the only network it uses; under `ENGRAM_OFFLINE=1` it uses an archive already there or refuses), checks the archive's sha256, checks every member (a regular file named in the list, with its listed sha256, and every listed file present), and only then unpacks into the run's cassette path through a staging folder renamed into place, then checks the folder again as the disk holds it. A folder already there that matches the list is left as it is; one that differs is refused and left untouched, so a reader removes it by hand to fetch again. Any refusal writes nothing into `.engram/runs`. `fetch_cassettes.py check --record <record>` compares a present folder with its record and names each difference.

## Trying the procedure without Zenodo

Card DEPOSIT's dry run, on a committed scripted cassette folder, makes no deposit and reaches no network:

1. Copy `fixtures/cassettes/x1-h1-gatemem/*.json` into `.engram/runs/x1-h1-gatemem-live/scripted/scripted-1/cassettes/`, the path a run of `research/configs/x1-h1-gatemem.json` on model `scripted/scripted-1` would have.
2. `pack` it with `--environment sandbox --record-id 1 --doi 10.5072/zenodo.1` and any licence string (a sandbox record may name a scripted model; a production one may not).
3. Remove the cassette folder, and copy the archive to `.engram/upstream/zenodo/sandbox/1/`, where a download would land.
4. `ENGRAM_OFFLINE=1 make fetch-cassettes RUN=x1-h1-gatemem DEPOSITS=.engram/deposits/x1-h1-gatemem`.
5. Replay. `REPLAY=1` refuses a scripted model by design (`packages/runner/src/live.ts`), so the dry run replays the fetched folder through the config's own offline replay instead: a copy of the config in `.engram/deposit-dry-run/` whose only change is `cassettes`, pointing at the fetched folder, run by `ENGRAM_OFFLINE=1 make run CONFIG=.engram/deposit-dry-run/x1-h1-gatemem.json RUN_OUT=.engram/runs/deposit-dry-run-x1-h1-gatemem`. It prints `model calls: 0 new, 56 from cassettes`, and its `results.jsonl` equals the committed fixture's replay byte for byte. The path `REPLAY=1` itself reads is checked separately: the tests place a cassette at the script's path for every pilot config and three models, and the runner's own `replayConfig` must find it there.
