# SoK: Who Decides What an Agent Remembers?

A systematisation of knowledge on governing the long-term memory of LLM agents, in IEEE compsoc format (the IEEE S&P SoK shape: US letter, 13 pages of body, then ethics, open science, references and appendices). It is the first of the two papers the project plans; the second is the product paper. The plane this repository builds is not a subject of this paper and is not named in it.

## Build

```
make sok            validate the corpus, regenerate numbers, tables and refs.bib, then build main.pdf
make sok CHECK=1    validate only (no LaTeX needed)
```

`build.py` needs only the Python standard library. The PDF needs a LaTeX distribution with IEEEtran, TikZ, pgfplots, tcolorbox and booktabs (MiKTeX or TeX Live).

`main.tex` has one switch near the top: `\anonymoustrue` for a double-blind submission, `\anonymousfalse` for a preprint with names. Red bracketed notes in the PDF (`\authornote`) are things only the authors can supply.

## What is where

| Path | What it holds |
|---|---|
| `main.tex`, `sec/`, `figures/` | the paper; figures are TikZ and pgfplots, compiled with it |
| `corpus/CODEBOOK.md` | the coding scheme: every field and its allowed values |
| `corpus/coded/`, `corpus/topup/` | coded candidate papers: the reading corpus (`docs/readings/litreview`) and the top-up search of 8 December 2026, with a search log per topic |
| `corpus/selection.tsv` | the sources the paper analyses and cites, by group |
| `corpus/not-selected.tsv`, `corpus/not-selected-summary.md` | one recorded reason for every in-scope paper that is not analysed, and which of them bear on a finding |
| `corpus/evidence/` | full-text verification records: each number with its location and a verbatim quotation |
| `tables/controls.json`, `tables/row-audit.json` | the rows of the controls table and the audit of each row (who set the labels, the level measured, whether a zero follows from the rule, the baseline, evaluations of the same control elsewhere) |
| `tables/cross.json` | the rows of the table of evaluations made outside a control's own headline setting |
| `tables/told.json`, `tables/told-audit.json` | the told-and-enforced table: which arms it compares, and for each study every arm and every model-level result with its quotation |
| `tables/benchmarks.json` | the benchmarks tabulated |
| `corpus/topup/products.json` | documented memory controls of deployed systems, each with its source page and quotation |
| `corpus/topup/surveys-comparison.md` | what each prior survey and SoK covers, checked in the full text |
| `corpus/arxiv-meta.json`, `corpus/venues.json`, `corpus/title-fixes.json`, `corpus/extra-refs.bib` | bibliography inputs: arXiv API records, stated venues, title corrections, the non-arXiv references |
| `corpus/screening.json` | counts of the screening flow, with where each comes from |
| `build.py` | validates every record against the codebook; refuses a tabulated pair that does not occur together in one entry or one quotation of its paper's record; computes each control's group from its coded fields; checks that every selected source is cited, every cited source selected, and every in-scope paper left out has a reason; writes `corpus/corpus.json`, `corpus/corpus.csv`, `refs.bib` and `generated/` |
| `fetch_meta.py` | fetches arXiv API records for new ids (the only network use; ids only) |
| `generated/` | numbers (`counts.tex`), table bodies, plot data and plot commands; never edited by hand |
| `review/` | the internal review of the first draft (`pc-review.md`) and the two sentence-by-sentence checks of the prose against the sources |
| `VENUES.md` | where and when it can be submitted |

## Rules for changing it

1. No number is typed into the prose from memory. Corpus-derived counts are macros from `generated/counts.tex`; table numbers come from `tables/*.json` and must occur together in the verification record of the paper they are attributed to, or the build fails.
2. A new source enters through the codebook: code it, add it to `corpus/selection.tsv`, cite it, and remove its row from `corpus/not-selected.tsv`. The lead's limit is 80 to 90 sources, so a source that comes in usually sends one out, which then needs a reason in `corpus/not-selected.tsv`. A paper whose result contradicts a finding is never left out.
3. A number about a paper is taken from the paper's latest arXiv version, with its table or section. The reading notes were written earlier and some hold numbers of earlier versions.
4. A control's group in the controls table is computed, never assigned: change the row's audit fields, with their support in `tables/row-audit.json` or the record, and the row moves.
5. British spelling, no em dashes, as in the rest of the repository.
