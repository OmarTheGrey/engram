// How many rows a scan of the log reads at a time (card GV68's fix pass). A
// page was a number of rows alone, so five hundred entries of a megabyte each
// were half a gigabyte in memory at once: a page now ends at a number of
// characters too. The sizes are asked first, with octet_length, which both
// backends answer without reading the text.

/** The rows a page holds at most. */
export const PAGE_ROWS = 500;
/** The characters a page holds at most, unless its first row alone holds more. */
export const PAGE_CHARS = 2 ** 22;

/** How many of the rows of these sizes, in order, make one page: at least one of any. */
export function pageOf(sizes: readonly number[], chars: number = PAGE_CHARS): number {
  let sum = 0;
  for (const [i, n] of sizes.entries()) {
    sum += n;
    if (i > 0 && sum > chars) return i;
  }
  return sizes.length;
}
