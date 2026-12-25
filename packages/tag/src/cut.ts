// A guard cut short, in words (card GV7; shared since card GV35's first
// review): what the MCP memory_guard tool, @engram/ai-sdk's recall tool and
// the pi extension's notice say when a guard's deadline or fetch limit cut it
// at the fetch or the rank. A cut at the lock decided nothing, which each
// surface says in its own words. Apart from tag.ts and tools.ts, whose bytes
// are conditions C5's and C7's.

/** Where a guard was cut and how far it got: POST /guard's `cut`, Plane.guard's GuardCut. */
export interface CutShort {
  rule: string;
  stage: string;
  fetched: number;
  ranked: number;
}

/** A cut at the fetch or the rank, as one clause: its stage, its rule and the counts it got to. */
export function cutShortText(cut: CutShort): string {
  return cut.stage === "fetch"
    ? `cut short at the fetch (${cut.rule}): ${cut.fetched} candidates fetched, so admitted items past them were not offered; every fetched candidate was checked`
    : `cut short at the rank (${cut.rule}): ${cut.ranked} admitted items ranked of ${cut.fetched} candidates fetched; every fetched candidate was checked`;
}
