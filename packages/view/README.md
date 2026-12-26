# @engram/view

The pure view logic the inspector (`packages/ui`) and the terminal interface (`packages/cli/src/tui`) both show: from what the API returned to the viewer, to what each view draws (card E8.15c, `docs/design/tui.md` 6.3). Back to the [root README](../../README.md).

## Rules

- **No policy is decided here** (AGENTS.md rule 1). The lanes are what `Plane.read` returned, the timeline is what `visibleEvents` gave, the explain view's counts are core's, a grant change is the plane's decision. These functions group, filter what is already visible, read a form and label.
- **Only the generated client's types.** The one import is `import type` from `@engram/sdk`, so a package that depends on this one gains no React, xyflow, dagre or tanstack. `packages/cli/test/view-deps.test.ts` holds the CLI to that.
- **The leak rule lives here once.** An id a lineage names becomes a node only when the server gave the viewer something of that item itself; otherwise it leaves no node, no edge and no count (`provenance.ts`, card E8.11).

## Main modules

| module | what it holds |
|---|---|
| `src/govern.ts` | card GV24: the console's pages, addresses, breadcrumbs and palette, and each dashboard's figures from a route's answer or the viewer's own events (grouping by rule is `packages/ui/src/rules.ts`, since this package reads no policy id but to draw it) |
| `src/frozen-pages.ts` | the frozen products' pages, in no console that ships ([docs/design/frozen-products.md](../../docs/design/frozen-products.md)) |
| `src/tokens.ts` | card GV24: the design tokens (typefaces, scales, both themes' colours) and the contrast pairs a test holds to WCAG 2.2 AA |
| `src/interview.ts` | card TW9: the twin interview's words (how to answer, what is held, the progress, the answers by facet and the summary), as `engram twin interview`, the TUI's interview screen and the inspector's interview panel show them; the finish line is the state's |
| `src/profile.ts` | card TW6: `profileView` and `profileLines`, the twin profile as `engram twin profile`, the TUI's profile screen and the inspector's profile panel show it; card TW7: `proposalText`, what a waiting candidate would do to its slot |
| `src/twin-ask.ts` | card TW43: `twinAskView`, a twin's answer as the inspector's `#/ask` page and the TUI's Ask a twin screen draw it for the colleague who asked: card TW15's label first (from `TwinLabelling`, @engram/tag's functions the surface injects, or the label the route carries once card TW17 adds it), each cited item with its trust, validity, admitting membership or grant and rule, the one refusal laid out alike for every reason with the offer to ask the person, the stamp in one line, and prose only through `twinProseOf`, card TW17's seam, never without its label; `ASK_HASH`, `askHref`, `parseAskRoute` |
| `src/twin.ts` | card TW10: `twinScreen`, the twin profile screen the inspector's `#/twin` page and the TUI's profile screen draw: each line's standing, source, readers (from the plane's who-can-read answer) and withholds, the acts it offers, the audience; the acts' request bodies (`correctionOf`, `retiredVersion`), their questions and their outcomes as the plane gave them; `parseTwinRoute` |
| `src/view.ts` | the viewer picker, scope lanes and their groups, the grants editor's draft and labels, the timeline's filters and event detail, the explain view, the who-can-read rows |
| `src/provenance.ts` | the item page: the items the viewer may see, the provenance graph, the versions to diff, the events naming an item |

`packages/ui/src/view.ts` and `provenance.ts` are one-line re-exports of this package, kept because immutable log entries cite them; the functions' tests stay in `packages/ui/test/` for the same reason.

```
pnpm exec vitest run packages/view packages/ui
```
