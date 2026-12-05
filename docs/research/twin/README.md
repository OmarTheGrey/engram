# The twin research, 2026-12-05

The research behind `docs/tasks/twin-plan.md` and `docs/decisions/0063-the-employee-twin.md`: what Twin has today, what the literature, open-source projects, products and law say about an employee digital twin, and how a twin is fed and reached. It was done on 2026-12-05 at the lead's request, by six research agents, one per report.

These files are research notes, kept as written. They are evidence for the plan, not commitments. The commitments are the cards the plan names.

## How to read it

1. **`../../tasks/twin-plan.md`** (outside this folder): the cards the project commits to for the twin, each with why and how.
2. **`../../decisions/0063-the-employee-twin.md`**: the decision the plan rests on, with its alternatives; and **`../../decisions/0065-the-employee-twin-reopened.md`**, which supersedes it in part after report 07 and adds the plan's wave 6.
3. **The seven reports**:

| file | what it answers |
|---|---|
| `01-current-state.md` | What Twin has today, end to end, read from main at `88269a5f`, and the gaps against an employee twin |
| `02-litreview.md` | What the existing literature review already says about building, answering for, revealing, controlling, handing over and evaluating a twin |
| `03-open-source.md` | Which open-source twin, profile and capture projects exist, and which parts Engram should wrap, port or build |
| `04-products-and-governance.md` | What commercial employee twins do, and what law, regulators, works councils and ethics writing require of one |
| `05-papers.md` | What the 2024 to 2026 papers on twins of individual people show about fidelity, acting on someone's behalf, privacy and evaluation |
| `06-ingestion-and-interop.md` | How a twin gets its material from a person's work, and how colleagues and agents ask it things |
| `07-integration-reopened.md` | The build-or-integrate decision re-examined on 2026-12-05 after the lead removed the licence constraint and the code freeze: what each project set aside can now give, which showpieces and evaluations that opens, and cards TW44 to TW60 (taken into the plan the same day as wave 6, by ADR 0065) |

## How they were made

- **Reports 03 to 06** each end with a Verification section that names what was read and how (GitHub, npm and Hugging Face APIs, WebFetch of primary pages, files of this repository) and what was not checked, and an Unverified section where a claim rests on a search summary.
- **Reports 01 and 02** state their basis in their opening paragraph: 01 was read from the code at `88269a5f` with no test run; 02 read only the notes in `docs/readings/litreview/` and earlier research, no web source.
- **Reading notes.** Reports 03 to 06 wrote 43 new notes into `docs/readings/litreview/`, listed in its README under "New, December 2026 sweep: Twin". Two pairs written by different agents on the same sources were merged the same day, into `repo-ms-digitalme-agent365.md` and `eu-ai-act-twin-transparency.md`; the merged notes say what each source added. The index rows proposed at the end of reports 03 and 05 were superseded by rows taken from each note's own frontmatter.

## What to keep in mind

- **Dates.** Stars, versions, prices and activity are as of 2026-12-05. A card re-checks the licence at the commit it takes from (`docs/conventions/absorption.md`).
- **Not legal advice.** Report 04 and the law notes say what a text says; none says that Engram or a deployment complies.
- **Vendor claims** in reports 03, 04 and 06 are the vendor's own figures unless marked otherwise.
- **The literature notes** these reports draw on are in `docs/readings/litreview/`, which stays the source of truth for papers, products and law.
