# ADR 0023: Pre-registration lives in the repo, tagged, and is mirrored externally

Status: accepted with amendments, 2026-11-02
Deciders: Omar (lead)
Supersedes: the proposal of the same number in `docs/decisions/README.md`

## Context

Nosek; the roadmap's Gate A requirement that v0 is committed and dated.

## Decision

`docs/research/preregistration.md` versioned and dated; each version is a git tag `prereg-vN`; the version that precedes the first real run is also deposited externally (OSF or Zenodo, whichever the supervisor prefers) so the date is independently attested. Changes after that are amendments with reasons, never edits.

Amendments made when deciding:

- Version v0 is tagged `prereg-v0` (2026-10-22); `prereg-v1` is the externally deposited version.

## Alternatives considered

No alternatives were recorded beyond the recommendation.

## Consequences

Unblocks R1, Gate A. Changing this decision needs a new ADR that supersedes this one and a `decision` log entry.

## Sources

- `docs/decisions/README.md` (the proposal)

Amendment of 2026-11-21, recording answers given on 2026-11-20 under the lead's delegation (`docs/tasks/lead-decisions.md`), carried by the answers card; the lead may overturn any:

- Item 18: the label audit runs from 23 to 28 November, and the lead tags `prereg-v1` and deposits it on Zenodo by 30 November; H1 runs from 1 to 8 December, on 4 shards.
- Item 27: the live cassettes are deposited on Zenodo too, with a fetch script checked by sha256 (ADR 0036).

Amendment of 2026-11-29 (ADR 0054): item 18's dates no longer hold. The first live run is on 15 December 2026, not as shards; whether `prereg-v1` is tagged and deposited once card PC1 has rewritten the text is open for the lead (`docs/tasks/poc-plan.md`, section 6).

Amendment of 2026-12-01: the lead answered (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-01", answer 2, accepting the recommendation): `prereg-v1` is tagged and deposited on Zenodo once card PC1 has rewritten the text, before 15 December 2026, so the pilot design is dated before its first call. Written into the pre-registration's pre-tag condition 8 by card PC1.

Amendment of 2026-12-03 (card LD3), under the lead's instruction of that day, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me": the orchestrating session makes the tag `prereg-v1` on the commit holding card PC1's text and card LD3, once pre-tag condition 1 (the label audit) is recorded; the deposit is made from the lead's own Zenodo account (the lead's answer of 2026-12-02, "Mine (the lead's)"). Card H5P's values were approved the same day and stay in the pre-registration's H5P subsection, fixed and approved, not registered (`docs/tasks/lead-decisions.md`, "Closed by the orchestrating session under the lead's instruction of 2026-12-03", rows 1 and 12).
