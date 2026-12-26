// The pages this build of the console has: Engram Govern's, and in the build
// the frozen products' own tests run on, theirs (frozen/types.ts).

import {
  breadcrumbs,
  CONSOLE_PAGES,
  CONSOLE_SECTIONS,
  type ConsolePage,
  type Crumb,
  consolePage,
  pageTitle,
  paletteMatches,
} from "@engram/view";
import { FROZEN } from "#frozen";

export const PAGES: readonly ConsolePage[] =
  FROZEN === null ? CONSOLE_PAGES : [...CONSOLE_PAGES, ...FROZEN.pages];

/** The sections that hold a page, in sidebar order. */
export const SECTIONS: readonly string[] = [
  ...new Set([...CONSOLE_SECTIONS, ...PAGES.map((p) => p.section)]),
];

export const pageOfHash = (hash: string): ConsolePage | null => consolePage(hash, PAGES);
export const titleOf = (hash: string): string => pageTitle(hash, PAGES);
export const crumbsOf = (hash: string): Crumb[] => breadcrumbs(hash, PAGES);
export const matchesOf = (query: string): ConsolePage[] => paletteMatches(query, PAGES);
