# ADRC The decision records agree with each other and with the code

Status: done, merged in #205 (`855d86a1`, 2026-12-01); built on branch a3-adrc. Paths: `docs/decisions/consistency.md`, `docs/decisions/README.md`, amendment sections in ADRs 0007, 0010, 0019, 0022, 0034, 0035, 0038, 0041, 0049, 0050, 0053 and 0054, `docs/tasks/backlog.md` (section "Follow-ups from card ADRC (2026-12-01)"), `docs/log/2026-12-01-adrc-*.md`. The lead answered its four questions on 2026-12-01 (`docs/tasks/lead-decisions.md`): the twenty-five pending amendments accepted; ADRs 0047, 0042 and 0005 amended; the audit precondition in the pre-registration, cards PC7 and PC9 and the roadmap; cards KITSRC, E9.9b and DEPOSIT written; `packages/kit/README.md` corrected.

From the closing round of 2026-12-01 (the orchestrating session's card list; no plan file). Lane: docs. Week: W9 (30 November to 6 December). Effort: M. Read AGENTS.md, `docs/decisions/README.md` and every ADR 0001 to 0054 with all their amendments, `docs/architecture.md`, `docs/conventions/*.md` and `docs/tasks/lead-decisions.md` before starting.

Goal: Every pair of decision records that speak to the same subject is shown to agree, to refine one another with the relation stated, or to contradict; every contradiction between documents is resolved by a dated amendment in the later record naming the earlier one and saying which holds, or put to the lead; every ADR's decisive line is checked against the code; and the index agrees with each file's Status line.

Why: The lead's instruction of 2026-11-28 allowed new ADRs as needed, "none contradicting another" (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-11-28"). Since then the second absorb plan merged ADRs 0050 to 0053 and many amendments under the lead's delegation, ADR 0054 turned the thesis into a systems thesis with pilots, and cards RD2, PC1, PC4 and X23 amended ADRs on 2026-12-01. Nobody has read the set as a whole since 2026-11-21. A contradiction between two accepted records leaves a later card to choose which one to follow, which is the choice the records exist to settle.

Sources: `docs/decisions/` (0001 to 0054, README.md); `docs/tasks/lead-decisions.md`; `docs/architecture.md`; AGENTS.md; `docs/research/preregistration.md` and `docs/tasks/poc-plan.md` for ADR 0054; the code each ADR decides.

Steps:

1. Build a matrix of every pair of ADRs (and amendments) that speak to the same subject: grants, erasure and offboarding, provenance and trust, retention, promotion and review, approvals, the log and its chain, attestation and identity, policy options, the Cedar export, lints, Distill and drift, surfaces and MCP sources, experiments and statistics, pre-registration and pilots. Each pair gets a verdict: agree, refine (one narrows the other, both stated), or contradict.
2. For each ADR, check that the code still does what it decides: the decisive line with a file path. Tests may be run read-only. A mismatch is a finding.
3. Resolve every contradiction between documents by a dated amendment section in the later ADR that names the earlier one and states which holds. Never edit an accepted decision's text. A resolution that changes the meaning of a decision the lead made goes in a question list instead. Check that each ADR's index row matches its file's Status line.
4. Write `docs/decisions/consistency.md`: the matrix, each verdict with its sources, the amendments made, the open questions.
5. Log entries: a `decision` per amendment; a `finding` per code mismatch, each with a row in `docs/tasks/backlog.md` naming the card that should fix it; a `milestone` for the audit.

Files: docs/tasks/ADRC.md (new), docs/decisions/consistency.md (new), docs/decisions/README.md (index rows and prose only), docs/decisions/00NN-*.md (dated amendment sections only), docs/tasks/backlog.md (rows only), docs/log/2026-12-01-adrc-*.md (new). Widened on 2026-12-01 by the lead's answers to the card's four questions (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-01") and the orchestrating session's requests of that day: acceptance lines in the ADRs of question 1 and in ADR 0051 (the orchestrating session's acceptance); docs/tasks/lead-decisions.md (one table); docs/research/preregistration.md (the H2 and H5 pilot paragraphs and one Versions row); docs/tasks/PC5.md, PC7.md and PC9.md; docs/roadmap.md (rows of the table of what is left and the task-card table); docs/tasks/KITSRC.md, E9.9b.md and DEPOSIT.md (new); packages/kit/README.md (one statement); research/thesis/drafts/ (rebuilt by make thesis).

Depends on: Nothing unmerged. It reads main after #202.

Decision: Which record holds in each contradiction, where an accepted decision already settled it and only the pointer is missing; what counts as needing the lead (a resolution that would change what a decision the lead made means, with no recorded answer or delegated item that already settled it).

Acceptance: `make lint-docs`, `ENGRAM_OFFLINE=1 pnpm exec vitest run --project scripts` (the ADR index tests in `scripts/test/tasks-and-decisions.test.ts`), and `make thesis` run twice with byte-identical drafts.

Risks: An amendment that reads as a new decision rather than a record of one already made. Each amendment cites the answer, delegated item or merged card that decided the matter, and anything without one goes to the lead.

Must not move: no code, no registered config, no preset, no fixture, no cassette, no MANIFEST row, no registered section of the pre-registration. Widened on 2026-12-01 by the lead's answers to the card's four questions (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-01") and the orchestrating session's requests of that day: the registered H2 and H5 pilot paragraphs gain the audit precondition the lead answered, with a Versions row; nothing else registered moves. A contradiction with code becomes a finding and a backlog row, never a code change in this card.

Out of scope: fixing the code mismatches found (each has its backlog row); rewriting `docs/architecture.md` (its stale lines are listed in a backlog row); accepting amendments that await the lead, until the lead's answer "Accept them all" of 2026-12-01 brought the twenty-five into scope; building the three cards its findings became (KITSRC, E9.9b, DEPOSIT).
