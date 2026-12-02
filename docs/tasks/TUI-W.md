# TUI-W The terminal interface's final wiring: every command reachable, Home settled

Status: in progress on branch a3-tui-w.

From the closing round (addendum of 2026-12-01: RD2, ERASE-RES and TUI-W have no card file; this is TUI-W's). Lane: product. Effort: M. Read AGENTS.md, ADR 0044, `docs/design/tui.md` (sections 7, 8.1, 8.27, 9.5 and 13), `packages/cli/src/registry.ts`, `packages/cli/src/tui/asks.ts`, `packages/cli/src/tui/screens/home.ts` and the frame goldens in `packages/cli/test/tui/__frames__/` before starting.

Goal: Every command of the registry is reachable in `engram tui` from the palette and, when Home leaves it out, from at least one relevant screen; Home at 120x40 holds a final set chosen by how often a member, an owner and an operator use each command; every destructive command asks in its own words and takes the word to type from the named field of the command line being run.

Why: Absorb plan 2 and the closing round added commands with `home: false` because Home at 120x40 was full (ap2-addendum, "A new CLI command"; E8.17's registry field), each wired to a screen by its own card and listed by hand in `keys.test.ts`. Nothing fails when a later command is reachable only by typing its name. Card E9.14's review (E9.14-3) found erase's confirmation in key revoke's words with the word to type taken from a position on the command line; the same pattern remains for key revoke, and review reject's confirmation says the retention sweep's words. Home still marks merged cards as in flight.

Steps:

1. This card file (first commit).
2. Inventory: every registry command, how it is reached (Home row, a screen's button or key, the palette, a generated form), and whether its form, confirmation and output view are right. A parity test (`packages/cli/test/tui/reach.test.ts`) drives the palette to every offered command and, for each command Home leaves out, the path from a screen to it; it fails when a command is reachable only by typing its name, and when a `home: false` command has no driven path.
3. Home's final set: a `decision` entry with the reasoning by frequency for a member, an owner and an operator; the rest grouped into screens. The accessibility flags (no-color, high-contrast, ascii, reduced-motion, no-mouse) keep working on every view touched (frames at both sizes and four themes).
4. Destructive confirmations: erase (verified, card E9.14), key revoke (the id by its positional, parsed as run parses it), grants with `--remove` (its own words, the holder typed from `--remove`), review reject and approve (their own words, not the retention sweep's), and a written file named from `--out` by name. The operator key's rotate is designed here and verified after card OKP merges (step 7).
5. Frame goldens updated only where intended, each diff read first; `keys.test.ts`, the help and leak parity lists checked; `make tui-screens` refreshes `docs/design/screens/` where the Home change shows.
6. `docs/design/tui.md`: the final map (section 7 and 8.1). AGENTS.md only if a command line changes.
7. After card OKP merges (branch a3-okp; not copied here): `engram operator-key create` and `operator-key rotate` are reached from the doctor screen's two buttons and the palette. Verify then that `reach.test.ts` runs their two rows (they are skipped while the registry has no such entry), that rotate's confirmation is the one `asks.ts` writes for it (its own words, the new key file typed from `--out` or `--to`), that create's file confirmation names the new key file, and add their frames if the doctor screen's change was not already committed by OKP.

Files: docs/tasks/TUI-W.md (new), packages/cli/src/registry.ts (Home's set, titles, the `card` field of merged commands), packages/cli/src/tui/asks.ts (confirmations), packages/cli/src/tui/screens/home.ts (letters), packages/cli/src/tui/screens/data.ts (log verify's checkpoint button), packages/cli/src/tui/screens/review.ts (its confirmation words moved to asks.ts), packages/cli/test/tui/reach.test.ts (new), packages/cli/test/tui/keys.test.ts, packages/cli/test/tui/asks-erase.test.ts, packages/cli/test/tui/__frames__/ (on purpose), docs/design/tui.md, docs/design/screens/ (by `make tui-screens`), docs/log/.

Depends on: E8.15a to E8.15e, E8.17, E8.8, E2.17, E2.20, E9.14, E9.15, E9.16, E9.10 merged (all on main at #211). Card OKP is not required: step 7 waits for it.

Decision: Home's final set and its letters; which commands leave Home and the screen each moves to; the word to type for a grant's removal; what a merged card's `card` marker becomes.

Acceptance: `ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/cli` (with `packages/cli/test/tui/reach.test.ts`), `make lint`, `make lint-docs`, and `ENGRAM_OFFLINE=1 pnpm exec vitest run test/e2e/tui.e2e.test.ts` where a pseudoconsole can be had.

Must not move: no MANIFEST row, fixture or cassette; no registered preset or config; the plain CLI's output (`packages/cli/test/help-main.txt`); no policy logic in the TUI (`no-policy.test.ts` passes unchanged).

Out of scope: a new CLI command (`make spend` has no CLI entry, so nothing to wire); the inspector (`packages/ui`); the flags' own `card` hints in generated forms (a finding if stale); line mode's menu, which already lists every offered command by number.
