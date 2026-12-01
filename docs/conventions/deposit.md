# Depositing a live run's cassettes

How a live run's cassette folder is deposited on Zenodo, and how a reader fetches it back so the run's rows reproduce from a fresh clone with zero new calls. The decision is ADR 0036 (decision 1); ADR 0054 decision 10 makes every pilot card (PC5 to PC9) deposit its live cassettes this way. The script is `research/scripts/fetch_cassettes.py`; its tests are `research/tests/test_fetch_cassettes.py`.

Status: draft. Two values are the lead's to name before the first real deposit, since a deposit is public and permanent (as the pre-registration's was, ADR 0023). They appear below as named blanks:

- `<ACCOUNT>`: who holds the Zenodo account the deposits are made from.
- `<LICENCE>`: the deposit's licence, an SPDX identifier. ADR 0020 decides the code's licence (Apache-2.0) and names none for data.

Until both are named, no deposit is made on zenodo.org. The sandbox trial below needs neither.

## What a deposit is

- **One record per run** (ADR 0036): one runner config run on one model, its cassette folder `.engram/runs/<config name>-live/<provider>/<model>/<cassettes or cassettes-upstream-<hash>>`, which `make run CONFIG=<config> MODEL=<model> LIVE=1` recorded into and `REPLAY=1` reads. A pilot of several configs (pilot-h1 has two, pilot-h4 three) makes one deposit per config.
- **One archive per record**: `<run>-cassettes.tar.gz`, every cassette file at its path inside the folder, sorted, with mtime 0, owner 0 and mode 0644, gzip mtime 0. `pack` builds it; nothing else does.
- **One deposit record per run, committed**: `research/configs/deposits/<run>.json`. It is a config of its own, never a field of the run's config, so no fingerprinted config changes when a deposit is made.

| field | holds |
|---|---|
| `schema` | `engram-deposit/1` |
| `run` | the run config's `name` |
| `config` | the run config's path, `research/configs/<run>.json` |
| `model` | the `MODEL=` the run was made with, `provider/model-id` |
| `commit` | the full sha of the commit holding the run's committed results |
| `zenodo` | `environment` (`production` or `sandbox`), `record_id`, and `doi`, which must be `10.5281/zenodo.<record_id>` (sandbox: `10.5072/zenodo.<record_id>`) |
| `license` | `<LICENCE>` |
| `archive` | the archive's `file` name and its `sha256` |
| `target` | the run's cassette path, repository relative; must equal the path the runner computes from `config` and `model`, and lie inside `.engram/` |
| `files` | every cassette file's path inside the folder and its sha256 |

The script trusts the record's DOI, record id and sha256 values, never a URL: it builds the download URL from the record id and checks what arrives against the sha256.

## What never goes in

A deposit is public and permanent. It holds the run's cassette files and nothing else:

- **No provider key.** Not in a cassette, not beside one. The pre-upload check refuses any file holding the value of a provider key variable set in the operator's environment (the names pi-ai reads, `packages/runner/src/model/provider-keys.json`), a string in the shape of a known provider key (Anthropic, OpenRouter, OpenAI, DeepSeek, Google, Groq, xAI, Hugging Face, NVIDIA), or a credential field (`Authorization`, `api_key` and the like). It names the file and the variable or shape, never the value.
- **No dogfood content** (AGENTS.md rule 12, `docs/dogfood.md`). The check refuses a cassette whose context item is not an item of the run's benchmark (`gatemem/<id>` for a GateMem run), and any file naming a Claude Code project folder (`.claude/projects`), the dogfood's log (`.engram/engram.db`), a dogfood member's person scope, or the operator's home folder.
- **Nothing but cassettes.** A file that is not `<64 hex>.json` at the folder's top, is not JSON, or whose `key` is not its file name is refused, so a write a crash interrupted (`<key>.json.<pid>.tmp`) must be looked at and removed first. The run's results, usage ledger and spend ledger stay where they are: the results are committed, the spend root is the operator's.

The check is a floor, not a proof: a key in a shape it does not know and not set in the environment, or member content with none of the markers, passes it. So the operator also confirms that the folder holds only what the run recorded: `make run ... LIVE=1` (and `RESUME=1`) wrote it, and nothing was copied into it by hand. A refused file is never edited (cassettes are never edited by hand, `fixtures/cassettes/README.md`). If a key reached a cassette, revoke the key, do not deposit, and tell the lead.

## The procedure, after a live run's results are committed

The operator is `<ACCOUNT>`, or a member `<ACCOUNT>` has added to the record as a collaborator.

1. **Replay first.** On the machine that made the run, from the commit that holds its results: `ENGRAM_OFFLINE=1 make run CONFIG=research/configs/<run>.json MODEL=<model> REPLAY=1` prints `model calls: 0 new`. A deposit of a folder that does not replay is worthless.
2. **The sandbox trial, the first time only.** The first deposit of the programme (card PC5's) goes through every step below on `https://sandbox.zenodo.org` first, with `--environment sandbox` and the sandbox's record id and DOI, and is fetched back in a fresh clone (step 9) before anything is put on zenodo.org. Sandbox records are not permanent and their DOIs (prefix 10.5072) do not resolve; a sandbox record is never committed to `research/configs/deposits/`.
3. **Open a draft.** On Zenodo, logged in as `<ACCOUNT>`: New upload, upload type Dataset, and reserve the DOI. The draft's record id is the number in its URL; the reserved DOI is `10.5281/zenodo.<record id>`.
4. **Pack.** From the repository root:

   ```
   uv run python research/scripts/fetch_cassettes.py pack \
       --config research/configs/<run>.json --model <model> \
       --commit <the results commit> --environment production \
       --record-id <record id> --doi 10.5281/zenodo.<record id> --license <LICENCE>
   ```

   It runs the pre-upload check over the run's cassette folder and refuses on any finding, writing nothing. On a pass it writes `.engram/deposits/<run>/<run>-cassettes.tar.gz` and its record `.engram/deposits/<run>/<run>.json`, and prints the file count and the archive's sha256.
5. **Upload the archive**, and only it, to the draft. Compare the md5 Zenodo shows for the file with the local one: `uv run python -c "import hashlib,sys; print(hashlib.md5(open(sys.argv[1],'rb').read()).hexdigest())" .engram/deposits/<run>/<run>-cassettes.tar.gz`.
6. **Metadata.**
   - Title: `Engram live cassettes: <run> on <model>`.
   - Creators: as `<ACCOUNT>` and the lead decide.
   - Description: the run's config path and the results commit, the model and, for a pinned run, its OpenRouter upstream; the number of cassette files and the archive's sha256; one line on what a cassette is (one model call, its request and response, `fixtures/cassettes/README.md`); and how to fetch it back (`make fetch-cassettes RUN=<run>`, then `make run ... REPLAY=1`).
   - Licence: `<LICENCE>`.
   - Related identifier: the repository at the results commit, relation "is supplement to".
   - Keywords: Engram, agent memory, cassettes, the benchmark's name.
7. **Publish.** This is the step that cannot be undone. A mistake found later is corrected by a new version of the record, which gets a new record id and DOI and a new deposit record in the repository; the old one stays public.
8. **Commit the record.** Copy `.engram/deposits/<run>/<run>.json` to `research/configs/deposits/<run>.json`, unchanged, in the pilot card's pull request, with a `change` entry in `docs/log/` naming the DOI. `research/tests/test_fetch_cassettes.py` checks every committed record's form, and its list against the run's folder wherever that folder is present.
9. **Fetch it back** in a fresh clone (or after moving the run's folder aside): `make fetch-cassettes RUN=<run>`, then step 1's replay, `model calls: 0 new`. The thesis cites the DOI beside the run's rows (ADR 0036, Consequences).

## Fetching a deposit back

```
make fetch-cassettes RUN=<run>
ENGRAM_OFFLINE=1 make run CONFIG=research/configs/<run>.json MODEL=<model> REPLAY=1
```

`make fetch-cassettes` reads `research/configs/deposits/<run>.json`, downloads the archive once into `.engram/upstream/zenodo/<environment>/<record id>/` (the only network it uses; under `ENGRAM_OFFLINE=1` it uses an archive already there or refuses), checks the archive's sha256, checks every member (a regular file at a plain relative path, named in the list, with its listed sha256, and every listed file present), and only then unpacks into the run's cassette path through a staging folder renamed into place. A folder already there that matches the list is left as it is; one that differs is refused and left untouched, so a reader removes it by hand to fetch again. `fetch_cassettes.py check --record <record>` compares a present folder with its record and names each difference.

## Trying the procedure without Zenodo

Card DEPOSIT's dry run, on a committed scripted cassette folder, makes no deposit and reaches no network:

1. Copy `fixtures/cassettes/x1-h1-gatemem/*.json` into `.engram/runs/x1-h1-gatemem-live/scripted/scripted-1/cassettes/`, the path a run of `research/configs/x1-h1-gatemem.json` on model `scripted/scripted-1` would have.
2. `pack` it with `--environment sandbox --record-id 1 --doi 10.5072/zenodo.1` and any licence string.
3. Remove the cassette folder, and copy the archive to `.engram/upstream/zenodo/sandbox/1/`, where a download would land.
4. `ENGRAM_OFFLINE=1 make fetch-cassettes RUN=x1-h1-gatemem DEPOSITS=.engram/deposits/x1-h1-gatemem`.
5. Replay. `REPLAY=1` refuses a scripted model by design (`packages/runner/src/live.ts`), so the dry run replays the fetched folder through the config's own offline replay instead: a copy of the config in `.engram/deposit-dry-run/` whose only change is `cassettes`, pointing at the fetched folder, run by `ENGRAM_OFFLINE=1 make run CONFIG=.engram/deposit-dry-run/x1-h1-gatemem.json RUN_OUT=.engram/runs/deposit-dry-run-x1-h1-gatemem`. It prints `model calls: 0 new, 56 from cassettes`, and its `results.jsonl` equals the committed fixture's replay byte for byte.
